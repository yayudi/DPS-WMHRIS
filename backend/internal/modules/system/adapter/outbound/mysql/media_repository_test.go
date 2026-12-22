package mysql

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"io"
	"reflect"
	"strings"
	"sync"
	"testing"

	system_dto "github.com/dps-wmhris/backend/internal/modules/system/application/dto"
	"github.com/jmoiron/sqlx"
)

func TestEscapeLikePattern(t *testing.T) {
	got := escapeLikePattern("SKU_01%100!a")
	want := "SKU!_01!%100!!a"
	if got != want {
		t.Fatalf("escapeLikePattern() = %q, want %q", got, want)
	}
}

func TestBuildFilterClause(t *testing.T) {
	tests := []struct {
		name           string
		filter         MediaFilter
		wantContains   []string
		wantNotContain []string
		wantParams     []any
	}{
		{
			name:   "defaults to media scope when searchBy is omitted",
			filter: MediaFilter{Search: "promo_banner"},
			wantContains: []string{
				"m.title LIKE ? ESCAPE '!'",
				"m.tags LIKE ? ESCAPE '!'",
			},
			wantNotContain: []string{"product_images", "products"},
			wantParams:     []any{"%promo!_banner%", "%promo!_banner%"},
		},
		{
			name:   "explicit media scope escapes percent and bang wildcards",
			filter: MediaFilter{Search: "50%!off", SearchBy: system_dto.MediaSearchByMedia},
			wantContains: []string{
				"m.title LIKE ? ESCAPE '!'",
				"m.tags LIKE ? ESCAPE '!'",
			},
			wantNotContain: []string{"product_images", "products"},
			wantParams:     []any{"%50!%!!off%", "%50!%!!off%"},
		},
		{
			name:   "product scope queries linked products by name or sku and excludes soft-deleted products",
			filter: MediaFilter{Search: "KMJ_01%", SearchBy: system_dto.MediaSearchByProduct},
			wantContains: []string{
				"EXISTS (",
				"FROM product_images pi",
				"JOIN products prod ON pi.product_id = prod.id",
				"prod.deleted_at IS NULL",
				"prod.name LIKE ? ESCAPE '!' OR prod.sku LIKE ? ESCAPE '!'",
			},
			wantNotContain: []string{"m.title LIKE", "m.tags LIKE"},
			wantParams:     []any{"%KMJ!_01!%%", "%KMJ!_01!%%"},
		},
		{
			name: "whitespace search produces no search predicate",
			filter: MediaFilter{
				Search:    "   ",
				SearchBy:  system_dto.MediaSearchByProduct,
				RawStatus: "orphaned",
			},
			wantContains:   []string{"NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)"},
			wantNotContain: []string{"LIKE ?"},
			wantParams:     nil,
		},
		{
			name: "combines product scope with linkStatus include map",
			filter: MediaFilter{
				Search:     "kemeja",
				SearchBy:   system_dto.MediaSearchByProduct,
				LinkStatus: map[string][]string{"include": {"linked"}},
			},
			wantContains: []string{
				"prod.deleted_at IS NULL",
				"EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)",
			},
			wantNotContain: []string{"m.title LIKE"},
			wantParams:     []any{"%kemeja%", "%kemeja%"},
		},
		{
			name: "combines media scope with linkStatus exclude map",
			filter: MediaFilter{
				Search:     "banner",
				SearchBy:   "invalid_scope",
				LinkStatus: map[string][]string{"exclude": {"linked"}},
			},
			wantContains: []string{
				"m.title LIKE ? ESCAPE '!'",
				"NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)",
			},
			wantNotContain: []string{"JOIN products"},
			wantParams:     []any{"%banner%", "%banner%"},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			clause, params := buildFilterClause(tc.filter)
			for _, sub := range tc.wantContains {
				if !strings.Contains(clause, sub) {
					t.Errorf("clause %q missing expected substring %q", clause, sub)
				}
			}
			for _, sub := range tc.wantNotContain {
				if strings.Contains(clause, sub) {
					t.Errorf("clause %q unexpectedly contained %q", clause, sub)
				}
			}
			if !reflect.DeepEqual(params, tc.wantParams) {
				t.Errorf("params = %#v, want %#v", params, tc.wantParams)
			}
		})
	}
}

type mockMediaDriver struct {
	mu      sync.Mutex
	queries []string
	args    [][]driver.Value
	total   int64
	rows    [][]driver.Value
}

var (
	mediaDriverInst *mockMediaDriver
	mediaDriverOnce sync.Once
)

func getMockMediaDriver() *mockMediaDriver {
	mediaDriverOnce.Do(func() {
		mediaDriverInst = &mockMediaDriver{}
		sql.Register("mock_media_repo_driver", mediaDriverInst)
	})
	return mediaDriverInst
}

func (d *mockMediaDriver) reset(total int64, rows [][]driver.Value) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.queries = nil
	d.args = nil
	d.total = total
	d.rows = rows
}

func (d *mockMediaDriver) Open(_ string) (driver.Conn, error) {
	return &mockMediaConn{d: d}, nil
}

type mockMediaConn struct{ d *mockMediaDriver }

func (c *mockMediaConn) Prepare(q string) (driver.Stmt, error) { return &mockMediaStmt{d: c.d, q: q}, nil }
func (c *mockMediaConn) Close() error                          { return nil }
func (c *mockMediaConn) Begin() (driver.Tx, error)             { return mockMediaTx{}, nil }

type mockMediaTx struct{}

func (mockMediaTx) Commit() error   { return nil }
func (mockMediaTx) Rollback() error { return nil }

type mockMediaStmt struct {
	d *mockMediaDriver
	q string
}

func (s *mockMediaStmt) Close() error                                    { return nil }
func (s *mockMediaStmt) NumInput() int                                   { return -1 }
func (s *mockMediaStmt) Exec(_ []driver.Value) (driver.Result, error)    { return driver.RowsAffected(0), nil }
func (s *mockMediaStmt) Query(args []driver.Value) (driver.Rows, error) {
	s.d.mu.Lock()
	defer s.d.mu.Unlock()
	copied := make([]driver.Value, len(args))
	copy(copied, args)
	s.d.queries = append(s.d.queries, s.q)
	s.d.args = append(s.d.args, copied)

	if strings.Contains(s.q, "SELECT COUNT(*)") {
		return &mockMediaRows{
			cols: []string{"count"},
			data: [][]driver.Value{{s.d.total}},
		}, nil
	}
	return &mockMediaRows{
		cols: []string{
			"id", "title", "main_path", "thumbnail_path", "status", "uploader_id",
			"tags", "hash", "duplicate_of", "size_bytes", "width", "height",
			"created_at", "updated_at", "usage_count", "linked_products",
		},
		data: s.d.rows,
	}, nil
}

type mockMediaRows struct {
	cols []string
	data [][]driver.Value
	idx  int
}

func (r *mockMediaRows) Columns() []string { return r.cols }
func (r *mockMediaRows) Close() error      { return nil }
func (r *mockMediaRows) Next(dest []driver.Value) error {
	if r.idx >= len(r.data) {
		return io.EOF
	}
	copy(dest, r.data[r.idx])
	r.idx++
	return nil
}

func newTestMediaRepo(t *testing.T) (*sqlx.DB, *mockMediaDriver) {
	t.Helper()
	drv := getMockMediaDriver()
	db, err := sqlx.Open("mock_media_repo_driver", "")
	if err != nil {
		t.Fatalf("failed to open mock db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db, drv
}

func TestGetMediaAssets_LightweightCountAndShortCircuit(t *testing.T) {
	db, drv := newTestMediaRepo(t)
	drv.reset(0, nil)
	repo := NewMediaRepository(db)

	res, err := repo.GetMediaAssets(context.Background(), 1, 20, MediaFilter{
		Search:   "MISSING",
		SearchBy: system_dto.MediaSearchByProduct,
	})
	if err != nil {
		t.Fatalf("GetMediaAssets error: %v", err)
	}
	if res.Total != 0 || res.TotalPages != 0 || len(res.Data) != 0 {
		t.Fatalf("unexpected empty result: %+v", res)
	}
	if len(drv.queries) != 1 {
		t.Fatalf("expected only count query on total=0, got %d queries", len(drv.queries))
	}
	countQ := drv.queries[0]
	if strings.Contains(countQ, "GROUP_CONCAT") || strings.Contains(countQ, "usage_count") {
		t.Fatalf("count query should be lightweight, got: %s", countQ)
	}
}

func TestGetMediaAssets_HydratesLinkedProductSKUAndName(t *testing.T) {
	db, drv := newTestMediaRepo(t)
	drv.reset(25, [][]driver.Value{
		{
			int64(7), "Kemeja", "main/kemeja.webp", nil, "COMPLETED", nil,
			nil, "abc", nil, int64(1024), int64(800), int64(600),
			"2026-12-22 00:00:00", "2026-12-22 00:00:00", int64(1), "[KMJ-01] Kemeja Hitam M",
		},
	})
	repo := NewMediaRepository(db)

	res, err := repo.GetMediaAssets(context.Background(), 2, 10, MediaFilter{
		Search:   "KMJ-01",
		SearchBy: system_dto.MediaSearchByProduct,
	})
	if err != nil {
		t.Fatalf("GetMediaAssets error: %v", err)
	}
	if res.Total != 25 || res.TotalPages != 3 || res.Page != 2 || res.Limit != 10 {
		t.Fatalf("unexpected pagination meta: %+v", res)
	}
	if len(drv.queries) != 2 {
		t.Fatalf("expected 2 queries (count + data), got %d", len(drv.queries))
	}
	dataQ := drv.queries[1]
	if !strings.Contains(dataQ, "CONCAT('[', prod.sku, '] ', prod.name)") {
		t.Fatalf("data query should format linked products with SKU, got: %s", dataQ)
	}
	if !strings.Contains(dataQ, "prod.deleted_at IS NULL") {
		t.Fatalf("data query should exclude soft-deleted products from linked_products, got: %s", dataQ)
	}
	if !strings.Contains(dataQ, "LIMIT ? OFFSET ?") {
		t.Fatalf("data query should paginate with LIMIT/OFFSET, got: %s", dataQ)
	}
	wantArgs := []driver.Value{"%KMJ-01%", "%KMJ-01%", int64(10), int64(10)}
	if !reflect.DeepEqual(drv.args[1], wantArgs) {
		t.Fatalf("data query args = %#v, want %#v", drv.args[1], wantArgs)
	}
	if res.Data[0].LinkedProducts == nil || *res.Data[0].LinkedProducts != "[KMJ-01] Kemeja Hitam M" {
		t.Fatalf("unexpected linked_products: %+v", res.Data[0].LinkedProducts)
	}
}
