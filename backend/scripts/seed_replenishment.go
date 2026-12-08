//go:build ignore

// Package main seeds realistic, idempotent test data for the WMS Manual Replenishment
// queue (/wms/replenishment) using existing catalog SKUs and warehouse locations.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	catalog_mysql "github.com/dps-wmhris/backend/internal/modules/catalog/adapter/outbound/mysql"
	inventory_mysql "github.com/dps-wmhris/backend/internal/modules/inventory/adapter/outbound/mysql"
	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	inventory_usecase "github.com/dps-wmhris/backend/internal/modules/inventory/application/usecase"
	"github.com/dps-wmhris/backend/internal/shared/database"
	_ "github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
	"github.com/joho/godotenv"
)

const seedPrefix = "TRX-SEED-REPL-"

type seedOrderItemSpec struct {
	SKU string
	Qty int
}

type seedOrderSpec struct {
	Code             string
	ReferenceType    string
	ReferenceID      string
	AssignedBuilding string
	Status           string
	AgeHours         float64
	Items            []seedOrderItemSpec
}

type seedSlotSpec struct {
	SKU      string
	LocCode  string
	Room     string
	Rack     string
	Tier     string
	Primary  bool
}

type seedDeficitNote struct {
	ProductID                int    `json:"product_id"`
	SKU                      string `json:"sku"`
	ProductName              string `json:"product_name"`
	TargetQuantity           int    `json:"target_quantity"`
	DisplayAvailableQuantity int    `json:"display_available_quantity"`
	DeficitQuantity          int    `json:"deficit_quantity"`
}

type productLookup struct {
	ID   int    `db:"id"`
	SKU  string `db:"sku"`
	Name string `db:"name"`
}

type locationLookup struct {
	ID   int    `db:"id"`
	Code string `db:"code"`
}

func main() {
	dryRun := flag.Bool("dry-run", false, "Preview planned replenishment seed rows without committing to MySQL")
	reset := flag.Bool("reset", false, "Delete previously seeded TRX-SEED-REPL-* orders and seeded slots before inserting")
	verify := flag.Bool("verify", false, "Print live ReplenishmentService.GetQueue classification summary")
	flag.Parse()

	log.Println("=====================================================")
	log.Println("  DPS-WMHRIS: Replenishment Queue Seeder")
	log.Println("=====================================================")
	if *dryRun {
		log.Println("[MODE] DRY RUN ACTIVE - Changes will be rolled back.")
	}

	loadEnv()
	dsn := strings.ReplaceAll(os.Getenv("DB_DSN"), "host.docker.internal", "127.0.0.1")
	if dsn == "" {
		log.Fatalln("[FATAL] DB_DSN environment variable is not set.")
	}
	if !strings.Contains(dsn, "parseTime=") {
		sep := "?"
		if strings.Contains(dsn, "?") {
			sep = "&"
		}
		dsn += sep + "parseTime=true"
	}

	db, err := sqlx.Connect("mysql", dsn)
	if err != nil {
		log.Fatalf("[FATAL] Database connection failed: %v\n", err)
	}
	defer db.Close()

	if err := db.Ping(); err != nil {
		log.Fatalf("[FATAL] Database ping failed: %v\n", err)
	}

	orders, slots := buildSeedSpecs()

	prodBySKU, err := loadProductsBySKU(db, collectSKUs(orders, slots))
	if err != nil {
		log.Fatalf("[FATAL] Product lookup failed: %v\n", err)
	}
	locByCode, err := loadLocationsByCode(db, collectLocCodes(slots))
	if err != nil {
		log.Fatalf("[FATAL] Location lookup failed: %v\n", err)
	}
	adminUserID, err := loadDefaultUserID(db)
	if err != nil {
		log.Fatalf("[FATAL] User lookup failed: %v\n", err)
	}

	tx, err := db.Beginx()
	if err != nil {
		log.Fatalf("[FATAL] Failed to begin transaction: %v\n", err)
	}
	defer func() {
		if tx != nil {
			_ = tx.Rollback()
		}
	}()

	if *reset {
		deletedTrx, deletedSlots, err := cleanupExistingSeed(tx, prodBySKU, locByCode, slots)
		if err != nil {
			log.Fatalf("[FATAL] Reset cleanup failed: %v\n", err)
		}
		log.Printf("[RESET] Removed %d seeded transactions and %d seeded slots.\n", deletedTrx, deletedSlots)
	}

	now := time.Now()
	insertedOrders := 0
	skippedOrders := 0
	insertedMovements := 0

	for _, spec := range orders {
		var exists int
		if err := tx.Get(&exists, `SELECT COUNT(*) FROM inv_transactions WHERE transaction_number = ?`, spec.Code); err != nil {
			log.Fatalf("[FATAL] Existence check failed for %s: %v\n", spec.Code, err)
		}
		if exists > 0 {
			skippedOrders++
			continue
		}

		notesJSON, err := buildDeficitNotesJSON(tx, spec, prodBySKU)
		if err != nil {
			log.Fatalf("[FATAL] Failed to build deficit notes for %s: %v\n", spec.Code, err)
		}

		createdAt := now.Add(-time.Duration(spec.AgeHours * float64(time.Hour)))
		res, err := tx.Exec(`
			INSERT INTO inv_transactions (
				transaction_number, reference_type, reference_id, assigned_building,
				status, notes, created_by, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			spec.Code, spec.ReferenceType, spec.ReferenceID, spec.AssignedBuilding,
			spec.Status, notesJSON, adminUserID, createdAt, createdAt,
		)
		if err != nil {
			log.Fatalf("[FATAL] Failed to insert transaction %s: %v\n", spec.Code, err)
		}

		trxID, err := res.LastInsertId()
		if err != nil {
			log.Fatalf("[FATAL] Failed to get transaction ID for %s: %v\n", spec.Code, err)
		}

		for _, item := range spec.Items {
			prod := prodBySKU[item.SKU]
			if _, err := tx.Exec(`
				INSERT INTO inv_movements (transaction_id, product_id, target_quantity, status, created_at)
				VALUES (?, ?, ?, 'PENDING', ?)`,
				trxID, prod.ID, item.Qty, createdAt,
			); err != nil {
				log.Fatalf("[FATAL] Failed to insert movement for %s (%s): %v\n", spec.Code, item.SKU, err)
			}
			insertedMovements++
		}
		insertedOrders++
	}

	insertedSlots := 0
	for _, sl := range slots {
		prod := prodBySKU[sl.SKU]
		loc := locByCode[sl.LocCode]
		coord := fmt.Sprintf("%s - %s - %s", sl.Room, sl.Rack, sl.Tier)

		var existingSlotCount int
		if err := tx.Get(&existingSlotCount, `SELECT COUNT(*) FROM product_location_slots WHERE product_id = ? AND location_id = ?`, prod.ID, loc.ID); err != nil {
			log.Fatalf("[FATAL] Slot lookup failed for %s at %s: %v\n", sl.SKU, sl.LocCode, err)
		}
		if existingSlotCount > 0 {
			continue
		}

		if _, err := tx.Exec(`
			INSERT INTO product_location_slots (
				product_id, location_id, room, rack, tier, formatted_coordinate, is_primary, updated_by
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			prod.ID, loc.ID, sl.Room, sl.Rack, sl.Tier, coord, sl.Primary, adminUserID,
		); err != nil {
			log.Fatalf("[FATAL] Failed to insert slot for %s at %s: %v\n", sl.SKU, sl.LocCode, err)
		}
		insertedSlots++
	}

	if *dryRun {
		if err := tx.Rollback(); err != nil {
			log.Fatalf("[FATAL] Dry-run rollback failed: %v\n", err)
		}
		tx = nil
		log.Printf("[DRY-RUN] Would insert %d orders (%d movements, %d slots); %d already present.\n",
			insertedOrders, insertedMovements, insertedSlots, skippedOrders)
		return
	}

	if err := tx.Commit(); err != nil {
		log.Fatalf("[FATAL] Transaction commit failed: %v\n", err)
	}
	tx = nil

	log.Printf("[DONE] Inserted %d orders (%d movements), %d slotting coordinates; skipped %d existing.\n",
		insertedOrders, insertedMovements, insertedSlots, skippedOrders)

	if *verify {
		printQueueVerification(db)
	}
}

func printQueueVerification(db *sqlx.DB) {
	txMgr := database.NewTransactionManager(db)
	trxRepo := inventory_mysql.NewStockTransactionRepository(db)
	locRepo := inventory_mysql.NewLocationRepository(db)
	stockRepo := inventory_mysql.NewStockRepository(db)
	slotRepo := inventory_mysql.NewSlotRepository(db)
	prodRepo := catalog_mysql.NewProductRepository(db)

	svc := inventory_usecase.NewReplenishmentService(txMgr, trxRepo, locRepo, stockRepo, slotRepo, prodRepo, nil, nil)
	res, err := svc.GetQueue(context.Background(), inventory_dto.ReplenishmentQueueFilter{Tab: "all"})
	if err != nil {
		log.Fatalf("[FATAL] Verification GetQueue failed: %v\n", err)
	}

	log.Printf("[VERIFY] Counts => ready=%d shortage=%d anomaly=%d blocked=%d actionable_skus=%d actionable_orders=%d | buildings=%v\n",
		res.Counts.Ready, res.Counts.Shortage, res.Counts.Anomaly, res.Counts.Blocked,
		res.Counts.ActionableSKUs, res.Counts.ActionableOrders, res.TargetBuildings)
	for _, it := range res.Items {
		if strings.HasPrefix(it.SKU, "LNT") || strings.HasPrefix(it.SKU, "LPT") {
			continue
		}
		coord := "-"
		if len(it.StorageSources) > 0 && it.StorageSources[0].PrimaryCoordinate != "" {
			coord = it.StorageSources[0].PrimaryCoordinate
		}
		log.Printf("  [%s] SKU=%-10s Wh=%-6s Held=%-2d Disp=%-3d Deficit=%-2d Stor=%-5d Orders=%d Releasable=%d Blocked=%d Blockers=%v Coord=%q",
			it.Status, it.SKU, it.TargetWarehouse, it.TotalHeldQty, it.DisplayAvailableQty,
			it.DeficitQty, it.TotalStorageQty, it.AffectedOrderCount, it.ReleasableOrderCount,
			it.BlockedOrderCount, it.BlockingSKUs, coord)
	}
}

func buildSeedSpecs() ([]seedOrderSpec, []seedSlotSpec) {
	// Orders are ordered chronologically across SLA urgency bands (<0h overdue, <2h critical, <=6h warning, >6h normal)
	// and span ready, shortage (partial + stockout), anomaly (pure + mixed), and blocked tabs.
	orders := []seedOrderSpec{
		{
			Code: "TRX-SEED-REPL-001", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-001",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 25.0,
			Items: []seedOrderItemSpec{{SKU: "PP0000228", Qty: 10}},
		},
		{
			Code: "TRX-SEED-REPL-002", ReferenceType: "API_SHOPEE", ReferenceID: "SEED-REPL-002",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 23.0,
			Items: []seedOrderItemSpec{{SKU: "PP0000228", Qty: 8}},
		},
		{
			Code: "TRX-SEED-REPL-003", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-003",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 22.75,
			Items: []seedOrderItemSpec{{SKU: "PP0002734", Qty: 12}},
		},
		{
			Code: "TRX-SEED-REPL-004", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-004",
			AssignedBuilding: "A12", Status: "OUT_OF_STOCK", AgeHours: 21.0,
			Items: []seedOrderItemSpec{{SKU: "PP0001370", Qty: 18}},
		},
		{
			Code: "TRX-SEED-REPL-005", ReferenceType: "API_TOKOPEDIA", ReferenceID: "SEED-REPL-005",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 20.0,
			Items: []seedOrderItemSpec{{SKU: "PP0000226", Qty: 10}},
		},
		{
			Code: "TRX-SEED-REPL-006", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-006",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 19.5,
			Items: []seedOrderItemSpec{{SKU: "PP0005362", Qty: 5}},
		},
		{
			Code: "TRX-SEED-REPL-007", ReferenceType: "API_SHOPEE", ReferenceID: "SEED-REPL-007",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 19.0,
			Items: []seedOrderItemSpec{{SKU: "PP0003017", Qty: 4}},
		},
		{
			Code: "TRX-SEED-REPL-008", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-008",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 17.0,
			Items: []seedOrderItemSpec{
				{SKU: "PP0001924", Qty: 6},
				{SKU: "PP0005362", Qty: 3},
			},
		},
		{
			Code: "TRX-SEED-REPL-009", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-009",
			AssignedBuilding: "A12", Status: "OUT_OF_STOCK", AgeHours: 16.0,
			Items: []seedOrderItemSpec{
				{SKU: "PP0005660", Qty: 2},
				{SKU: "PP0000174", Qty: 5},
			},
		},
		{
			Code: "TRX-SEED-REPL-010", ReferenceType: "API_OFFLINE", ReferenceID: "SEED-REPL-010",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 15.0,
			Items: []seedOrderItemSpec{
				{SKU: "PP0005660", Qty: 2},
				{SKU: "PP0000228", Qty: 7},
			},
		},
		{
			Code: "TRX-SEED-REPL-011", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-011",
			AssignedBuilding: "A12", Status: "OUT_OF_STOCK", AgeHours: 12.0,
			Items: []seedOrderItemSpec{{SKU: "PP0003861", Qty: 20}},
		},
		{
			Code: "TRX-SEED-REPL-012", ReferenceType: "API_SHOPEE", ReferenceID: "SEED-REPL-012",
			AssignedBuilding: "A12", Status: "OUT_OF_STOCK", AgeHours: 11.0,
			Items: []seedOrderItemSpec{{SKU: "PP0001370", Qty: 12}},
		},
		{
			Code: "TRX-SEED-REPL-013", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-013",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 10.0,
			Items: []seedOrderItemSpec{{SKU: "PP0000226", Qty: 12}},
		},
		{
			Code: "TRX-SEED-REPL-014", ReferenceType: "API_TOKOPEDIA", ReferenceID: "SEED-REPL-014",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 9.0,
			Items: []seedOrderItemSpec{{SKU: "PP0002734", Qty: 6}},
		},
		{
			Code: "TRX-SEED-REPL-015", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-015",
			AssignedBuilding: "", Status: "HOLD_REPLENISHMENT", AgeHours: 8.0,
			Items: []seedOrderItemSpec{{SKU: "PP0003549", Qty: 14}},
		},
		{
			Code: "TRX-SEED-REPL-016", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-016",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 7.0,
			Items: []seedOrderItemSpec{{SKU: "PP0003017", Qty: 6}},
		},
		{
			Code: "TRX-SEED-REPL-017", ReferenceType: "API_SHOPEE", ReferenceID: "SEED-REPL-017",
			AssignedBuilding: "A12", Status: "HOLD_REPLENISHMENT", AgeHours: 6.0,
			Items: []seedOrderItemSpec{{SKU: "PP0001924", Qty: 4}},
		},
		{
			Code: "TRX-SEED-REPL-018", ReferenceType: "KELJA_FULFILLMENT", ReferenceID: "SEED-REPL-018",
			AssignedBuilding: "A12", Status: "OUT_OF_STOCK", AgeHours: 5.0,
			Items: []seedOrderItemSpec{{SKU: "PP0000174", Qty: 7}},
		},
	}

	slots := []seedSlotSpec{
		{SKU: "PP0000228", LocCode: "B16 - 4", Room: "R.UTAMA", Rack: "B-04", Tier: "T2", Primary: true},
		{SKU: "PP0002734", LocCode: "DUTA - 4", Room: "R.VALVE", Rack: "D-01", Tier: "T1", Primary: true},
		{SKU: "PP0002734", LocCode: "A19 - 3", Room: "R.CADANGAN", Rack: "A-03", Tier: "T2", Primary: true},
		{SKU: "PP0000226", LocCode: "B16 - 4", Room: "R.PNEUMATIK", Rack: "B-01", Tier: "T3", Primary: true},
		{SKU: "PP0000226", LocCode: "OASIS - 2", Room: "R.OASIS", Rack: "O-02", Tier: "T1", Primary: true},
		{SKU: "PP0003549", LocCode: "A19 - 3", Room: "R.STAINLESS", Rack: "S-02", Tier: "T2", Primary: true},
		{SKU: "PP0003549", LocCode: "DUTA - 4", Room: "R.VALVE", Rack: "D-04", Tier: "T3", Primary: true},
		{SKU: "PP0001924", LocCode: "DUTA - 1", Room: "R.AKTUATOR", Rack: "K-01", Tier: "T1", Primary: true},
		{SKU: "PP0001924", LocCode: "DUTA - 3", Room: "R.AKTUATOR", Rack: "K-03", Tier: "T2", Primary: true},
		{SKU: "PP0001370", LocCode: "B16 - 2", Room: "R.SILINDER", Rack: "C-02", Tier: "T1", Primary: true},
		{SKU: "PP0003861", LocCode: "DUTA - 3", Room: "R.AKTUATOR", Rack: "K-05", Tier: "T2", Primary: true},
		{SKU: "PP0003017", LocCode: "A12 - 4", Room: "R.DISPLAY", Rack: "F-02", Tier: "T1", Primary: true},
		{SKU: "PP0005362", LocCode: "A12 - 3", Room: "R.DISPLAY", Rack: "F-01", Tier: "T2", Primary: true},
	}

	return orders, slots
}

func collectSKUs(orders []seedOrderSpec, slots []seedSlotSpec) []string {
	seen := make(map[string]bool)
	var out []string
	for _, o := range orders {
		for _, it := range o.Items {
			if !seen[it.SKU] {
				seen[it.SKU] = true
				out = append(out, it.SKU)
			}
		}
	}
	for _, s := range slots {
		if !seen[s.SKU] {
			seen[s.SKU] = true
			out = append(out, s.SKU)
		}
	}
	return out
}

func collectLocCodes(slots []seedSlotSpec) []string {
	seen := make(map[string]bool)
	var out []string
	for _, s := range slots {
		if !seen[s.LocCode] {
			seen[s.LocCode] = true
			out = append(out, s.LocCode)
		}
	}
	return out
}

func loadProductsBySKU(db *sqlx.DB, skus []string) (map[string]productLookup, error) {
	q, args, err := sqlx.In(`SELECT id, sku, name FROM products WHERE sku IN (?) AND deleted_at IS NULL`, skus)
	if err != nil {
		return nil, err
	}
	var rows []productLookup
	if err := db.Select(&rows, db.Rebind(q), args...); err != nil {
		return nil, err
	}
	bySKU := make(map[string]productLookup, len(rows))
	for _, r := range rows {
		bySKU[r.SKU] = r
	}
	for _, sku := range skus {
		if _, ok := bySKU[sku]; !ok {
			return nil, fmt.Errorf("required product SKU %q not found", sku)
		}
	}
	return bySKU, nil
}

func loadLocationsByCode(db *sqlx.DB, codes []string) (map[string]locationLookup, error) {
	q, args, err := sqlx.In(`SELECT id, code FROM locations WHERE code IN (?) AND deleted_at IS NULL`, codes)
	if err != nil {
		return nil, err
	}
	var rows []locationLookup
	if err := db.Select(&rows, db.Rebind(q), args...); err != nil {
		return nil, err
	}
	byCode := make(map[string]locationLookup, len(rows))
	for _, r := range rows {
		byCode[r.Code] = r
	}
	for _, code := range codes {
		if _, ok := byCode[code]; !ok {
			return nil, fmt.Errorf("required location code %q not found", code)
		}
	}
	return byCode, nil
}

func loadDefaultUserID(db *sqlx.DB) (uint, error) {
	var uid uint
	err := db.Get(&uid, `SELECT id FROM users WHERE is_active = 1 ORDER BY role_id ASC, id ASC LIMIT 1`)
	return uid, err
}

func buildDeficitNotesJSON(tx *sqlx.Tx, spec seedOrderSpec, prodBySKU map[string]productLookup) (string, error) {
	deficits := make([]seedDeficitNote, 0, len(spec.Items))
	for _, item := range spec.Items {
		prod := prodBySKU[item.SKU]
		var dispAvail int
		err := tx.Get(&dispAvail, `
			SELECT COALESCE(SUM(GREATEST(sl.quantity - sl.reserved_quantity, 0)), 0)
			FROM stock_locations sl
			JOIN locations l ON l.id = sl.location_id
			WHERE sl.product_id = ? AND l.is_fulfillment_source = 1 AND l.is_active = 1 AND l.deleted_at IS NULL`,
			prod.ID,
		)
		if err != nil {
			return "", err
		}
		deficit := item.Qty - dispAvail
		if deficit < 0 {
			deficit = 0
		}
		deficits = append(deficits, seedDeficitNote{
			ProductID:                prod.ID,
			SKU:                      prod.SKU,
			ProductName:              prod.Name,
			TargetQuantity:           item.Qty,
			DisplayAvailableQuantity: dispAvail,
			DeficitQuantity:          deficit,
		})
	}
	raw, err := json.Marshal(deficits)
	if err != nil {
		return "", err
	}
	return string(raw), nil
}

func cleanupExistingSeed(
	tx *sqlx.Tx,
	prodBySKU map[string]productLookup,
	locByCode map[string]locationLookup,
	slots []seedSlotSpec,
) (int64, int64, error) {
	if _, err := tx.Exec(`
		DELETE ml FROM inv_movement_lines ml
		JOIN inv_movements m ON m.id = ml.movement_id
		JOIN inv_transactions t ON t.id = m.transaction_id
		WHERE t.transaction_number LIKE ?`, seedPrefix+"%"); err != nil {
		return 0, 0, err
	}
	if _, err := tx.Exec(`
		DELETE m FROM inv_movements m
		JOIN inv_transactions t ON t.id = m.transaction_id
		WHERE t.transaction_number LIKE ?`, seedPrefix+"%"); err != nil {
		return 0, 0, err
	}
	res, err := tx.Exec(`DELETE FROM inv_transactions WHERE transaction_number LIKE ?`, seedPrefix+"%")
	if err != nil {
		return 0, 0, err
	}
	deletedTrx, _ := res.RowsAffected()

	var deletedSlots int64
	for _, sl := range slots {
		prod := prodBySKU[sl.SKU]
		loc := locByCode[sl.LocCode]
		coord := fmt.Sprintf("%s - %s - %s", sl.Room, sl.Rack, sl.Tier)
		sRes, err := tx.Exec(`
			DELETE FROM product_location_slots
			WHERE product_id = ? AND location_id = ? AND formatted_coordinate = ?`,
			prod.ID, loc.ID, coord,
		)
		if err != nil {
			return deletedTrx, deletedSlots, err
		}
		aff, _ := sRes.RowsAffected()
		deletedSlots += aff
	}
	return deletedTrx, deletedSlots, nil
}

func loadEnv() {
	for _, p := range []string{".env", "../.env", "../../.env"} {
		if _, err := os.Stat(p); err == nil {
			if err := godotenv.Load(p); err == nil {
				return
			}
		}
	}
}
