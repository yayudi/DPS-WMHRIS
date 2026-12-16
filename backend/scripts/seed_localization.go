//go:build ignore

package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	_ "github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
	"github.com/joho/godotenv"
)

type SeedEntry struct {
	Module       string            `json:"module"`
	Key          string            `json:"key"`
	Translations map[string]string `json:"translations"`
}

func main() {
	checkOnly := flag.Bool("check", false, "Audit parity and scan codebase for missing translation keys without modifying database")
	auditDry := flag.Bool("audit-dry", false, "Audit unused/orphan keys and duplicate translation pairs across modules")
	failOnOrphans := flag.Bool("fail-on-orphans", false, "Fail audit with non-zero exit code when unreferenced/orphan keys exist in seed JSON")
	purgeOrphans := flag.Bool("purge-orphans", false, "Purge unreferenced orphan keys from seed JSON and frontend dictionaries")
	syncFe := flag.Bool("sync-fe", false, "Deterministically sort seed JSON and auto-generate frontend defaultDictionaries.ts")
	pruneDB := flag.Bool("prune", false, "Delete obsolete keys from database that are no longer present in seed JSON")
	dryRun := flag.Bool("dry-run", false, "Simulate execution without modifying the database")
	targetLocale := flag.String("locale", "", "Sync only specific locale (e.g. id-ID or en-US)")
	seedFile := flag.String("file", "", "Custom path to translations JSON seed file")
	adminRoleID := flag.Int("admin-role-id", 1, "Role ID to receive system.localization.manage permission")
	flag.Parse()

	log.Println("=====================================================")
	log.Println("  DPS-WMHRIS: Localization Seeder & Synchronizer (DX)")
	log.Println("=====================================================")
	if *dryRun {
		log.Println("[MODE] DRY RUN ACTIVE - No database changes will be applied.")
	}

	// 1. Resolve JSON Seed File Path
	resolvedSeedPath := resolveSeedPath(*seedFile)
	log.Printf("[INFO] Loading seed data from: %s\n", resolvedSeedPath)

	seedDataRaw, err := os.ReadFile(resolvedSeedPath)
	if err != nil {
		log.Fatalf("[FATAL] Failed to read seed file: %v\n", err)
	}

	var entries []SeedEntry
	if err := json.Unmarshal(seedDataRaw, &entries); err != nil {
		log.Fatalf("[FATAL] Failed to parse seed JSON: %v\n", err)
	}
	log.Printf("[INFO] Loaded %d definition items from master JSON.\n", len(entries))

	// Execute deterministic SSoT sort and frontend dictionary codegen if requested
	if *syncFe && !*purgeOrphans {
		if err := syncFrontendDictionaries(resolvedSeedPath, entries); err != nil {
			log.Fatalf("[FATAL] Failed to sync frontend dictionaries: %v\n", err)
		}
	}

	// Purge unreferenced orphan keys if requested
	if *purgeOrphans {
		report := runParityAndCodeAudit(entries, true, false)
		orphans := report.orphanKeys
		if len(orphans) > 0 {
			orphanMap := make(map[string]bool, len(orphans))
			for _, k := range orphans {
				orphanMap[k] = true
			}
			var cleaned []SeedEntry
			for _, e := range entries {
				fk := fmt.Sprintf("%s.%s", strings.TrimSpace(e.Module), strings.TrimSpace(e.Key))
				if !orphanMap[fk] {
					cleaned = append(cleaned, e)
				}
			}
			log.Printf("[PURGE] Removing %d unreferenced orphan keys (%d -> %d entries)...\n", len(orphans), len(entries), len(cleaned))
			if err := syncFrontendDictionaries(resolvedSeedPath, cleaned); err != nil {
				log.Fatalf("[FATAL] Failed to update seed and frontend dictionaries: %v\n", err)
			}
			entries = cleaned
			log.Printf("[PURGE] Successfully purged %d orphan keys from seed JSON and frontend dictionary!\n", len(orphans))
		} else {
			log.Println("[PURGE] Zero orphan keys found. Nothing to purge.")
		}
		if *checkOnly || *auditDry || *failOnOrphans {
			log.Println("\n=====================================================")
			log.Println("  POST-PURGE VERIFICATION AUDIT")
			log.Println("=====================================================")
			postReport := runParityAndCodeAudit(entries, *auditDry || *failOnOrphans, *failOnOrphans)
			if postReport.hasFailure {
				os.Exit(1)
			}
			return
		}
		if !*pruneDB && *targetLocale == "" && !*dryRun {
			return
		}
	}

	// If audit mode requested, run parity, codebase, and optional DRY scan then exit non-zero on P0 failure
	if *checkOnly || *auditDry || *failOnOrphans {
		report := runParityAndCodeAudit(entries, *auditDry || *failOnOrphans, *failOnOrphans)
		if report.hasFailure {
			os.Exit(1)
		}
		return
	}

	// If only -sync-fe was requested without DB flags, exit cleanly
	if *syncFe && !*pruneDB && *targetLocale == "" && !*dryRun {
		return
	}

	// 2. Resolve Environment Path (.env)
	loadEnv()

	dsn := os.Getenv("DB_DSN")
	if dsn == "" {
		log.Fatalln("[ERROR] DB_DSN environment variable is not set. Please verify .env file.")
	}
	dsn = strings.ReplaceAll(dsn, "host.docker.internal", "127.0.0.1")

	// 3. Connect to Database
	db, err := sqlx.Connect("mysql", dsn)
	if err != nil {
		log.Fatalf("[FATAL] Database connection failed: %v\n", err)
	}
	defer db.Close()

	if err := db.Ping(); err != nil {
		log.Fatalf("[FATAL] Database ping failed: %v\n", err)
	}
	log.Println("[INFO] Successfully connected to MySQL.")

	var tx *sqlx.Tx
	fatalTx := func(format string, args ...any) {
		if tx != nil {
			_ = tx.Rollback()
		}
		log.Fatalf(format, args...)
	}
	if !*dryRun {
		tx, err = db.Beginx()
		if err != nil {
			log.Fatalf("[FATAL] Failed to start database transaction: %v\n", err)
		}
	}

	// 4. Ensure RBAC Permission for system.localization.manage
	if !*dryRun {
		permQuery := `
			INSERT INTO permissions (name, description, ` + "`group`" + `)
			SELECT 'system.localization.manage', 'Mengelola kamus bahasa dan terjemahan sistem', 'System'
			FROM DUAL
			WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE name = 'system.localization.manage');
		`
		if _, err := tx.Exec(permQuery); err != nil {
			fatalTx("[FATAL] Failed to seed permission: %v\n", err)
		}
		log.Println("[INFO] Permission 'system.localization.manage' ensured in database.")

		rolePermQuery := `
			INSERT IGNORE INTO role_permission (role_id, permission_id)
			SELECT ?, id FROM permissions WHERE name = 'system.localization.manage';
		`
		if _, err := tx.Exec(rolePermQuery, *adminRoleID); err != nil {
			fatalTx("[FATAL] Failed to assign permission to role %d: %v\n", *adminRoleID, err)
		}
		log.Printf("[INFO] Permission assigned to role_id = %d.\n", *adminRoleID)
	}

	// 5. Validate and Execute Seed Upsert
	localeCounts := make(map[string]int)
	validationErrors := 0

	for idx, entry := range entries {
		mod := strings.TrimSpace(entry.Module)
		key := strings.TrimSpace(entry.Key)

		if mod == "" || key == "" {
			log.Printf("[WARN] Entry #%d missing module or key (module: '%s', key: '%s')\n", idx, mod, key)
			validationErrors++
			continue
		}

		for loc, val := range entry.Translations {
			locCode := strings.TrimSpace(loc)
			if *targetLocale != "" && locCode != *targetLocale {
				continue
			}

			valTrimmed := strings.TrimSpace(val)
			if valTrimmed == "" {
				log.Printf("[WARN] Missing translation for key '%s.%s' in locale '%s'\n", mod, key, locCode)
				continue
			}

			localeCounts[locCode]++

			if !*dryRun {
				query := `
					INSERT INTO localization_translations (locale_code, module, translation_key, translation_value)
					VALUES (?, ?, ?, ?)
					ON DUPLICATE KEY UPDATE
						translation_value = VALUES(translation_value),
						updated_at = CURRENT_TIMESTAMP
				`
				if _, err := tx.Exec(query, locCode, mod, key, valTrimmed); err != nil {
					fatalTx("[FATAL] Failed to upsert translation for '%s.%s' (%s): %v\n", mod, key, locCode, err)
				}
			}
		}
	}

	if validationErrors > 0 {
		log.Printf("[WARN] Completed with %d validation warnings.\n", validationErrors)
	}

	// 4b. Prune obsolete database keys if -prune is enabled
	if *pruneDB {
		masterSet := make(map[string]bool, len(entries))
		for _, e := range entries {
			masterSet[strings.TrimSpace(e.Module)+"."+strings.TrimSpace(e.Key)] = true
		}
		type dbKeyRow struct {
			ID     int64  `db:"id"`
			Module string `db:"module"`
			Key    string `db:"translation_key"`
		}
		var rows []dbKeyRow
		var selectErr error
		if !*dryRun {
			selectErr = tx.Select(&rows, `SELECT id, module, translation_key FROM localization_translations`)
		} else {
			selectErr = db.Select(&rows, `SELECT id, module, translation_key FROM localization_translations`)
		}
		if selectErr != nil {
			fatalTx("[FATAL] Failed to query keys for pruning: %v\n", selectErr)
		}
		prunedCount := 0
		for _, r := range rows {
			full := strings.TrimSpace(r.Module) + "." + strings.TrimSpace(r.Key)
			if !masterSet[full] {
				prunedCount++
				if !*dryRun {
					if _, err := tx.Exec(`DELETE FROM localization_translations WHERE id = ?`, r.ID); err != nil {
						fatalTx("[FATAL] Failed to prune translation id=%d (%s): %v\n", r.ID, full, err)
					}
				}
			}
		}
		log.Printf("[INFO] Pruned %d obsolete translation row(s) not present in seed SSoT.\n", prunedCount)
	}

	// 5. Bump Locale Versions for Cache Invalidation if not dry-run
	if !*dryRun {
		for locCode := range localeCounts {
			updateVerQuery := `UPDATE localization_locales SET version = version + 1 WHERE code = ?`
			if _, err := tx.Exec(updateVerQuery, locCode); err != nil {
				fatalTx("[FATAL] Failed to increment version for locale '%s': %v\n", locCode, err)
			}
			log.Printf("[INFO] Incremented cache version for locale: %s\n", locCode)
		}

		if err := tx.Commit(); err != nil {
			fatalTx("[FATAL] Failed to commit localization sync transaction: %v\n", err)
		}
		tx = nil
	}

	// 6. Print Summary Report
	log.Println("-----------------------------------------------------")
	log.Println("  SYNC SUMMARY REPORT")
	log.Println("-----------------------------------------------------")
	for loc, count := range localeCounts {
		log.Printf("  • Locale %-7s: %d keys processed\n", loc, count)
	}
	if *dryRun {
		log.Println("[STATUS] DRY RUN COMPLETE - Everything verified successfully.")
	} else {
		log.Println("[STATUS] SUCCESS - All localization keys synced idempotently.")
	}
	log.Println("=====================================================")
}

func loadEnv() {
	// Try loading from current directory, parent directory, and grandparent directory
	paths := []string{".env", "../.env", "../../.env"}
	for _, p := range paths {
		if _, err := os.Stat(p); err == nil {
			if err := godotenv.Load(p); err == nil {
				log.Printf("[INFO] Loaded environment configuration from: %s\n", p)
				return
			}
		}
	}
	log.Println("[WARN] No .env file found in standard search paths; relying on system environment.")
}

func resolveSeedPath(customPath string) string {
	if customPath != "" {
		absPath, err := filepath.Abs(customPath)
		if err == nil {
			return absPath
		}
		return customPath
	}

	// Default candidates
	candidates := []string{
		"backend/scripts/data/translations_seed.json",
		"scripts/data/translations_seed.json",
		"data/translations_seed.json",
		"../scripts/data/translations_seed.json",
	}

	for _, c := range candidates {
		abs, err := filepath.Abs(c)
		if err == nil {
			if _, err := os.Stat(abs); err == nil {
				return abs
			}
		}
	}

	// Fallback to first candidate relative path
	return filepath.Join("backend", "scripts", "data", "translations_seed.json")
}

func encodeJSONUnescaped(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func resolveFrontendDictPath() string {
	candidates := []string{
		"frontend/src/core/domain/defaultDictionaries.ts",
		"../frontend/src/core/domain/defaultDictionaries.ts",
		"../../frontend/src/core/domain/defaultDictionaries.ts",
	}
	for _, c := range candidates {
		if abs, err := filepath.Abs(c); err == nil {
			if _, err := os.Stat(filepath.Dir(abs)); err == nil {
				return abs
			}
		}
	}
	return filepath.Join("frontend", "src", "core", "domain", "defaultDictionaries.ts")
}

type auditReport struct {
	hasFailure bool
	orphanKeys []string
}

var (
	placeholderRegex = regexp.MustCompile(`\{([a-zA-Z0-9_]+)\}`)
	nonI18nExts      = []string{
		".xlsx", ".xls", ".csv", ".json", ".png", ".jpg", ".jpeg", ".webp",
		".pdf", ".zip", ".go", ".ts", ".vue", ".svg", ".html", ".css", ".env", ".sql", ".log", ".txt",
	}
)

func extractSortedPlaceholders(val string) []string {
	matches := placeholderRegex.FindAllStringSubmatch(val, -1)
	if len(matches) == 0 {
		return nil
	}
	seen := make(map[string]bool, len(matches))
	out := make([]string, 0, len(matches))
	for _, m := range matches {
		if len(m) > 1 && !seen[m[1]] {
			seen[m[1]] = true
			out = append(out, m[1])
		}
	}
	sort.Strings(out)
	return out
}

func stringSlicesEqual(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func isNonI18nDotLiteral(candidate string) bool {
	lower := strings.ToLower(strings.TrimSpace(candidate))
	if lower == "" || strings.HasSuffix(lower, ".") || strings.Contains(lower, "://") {
		return true
	}
	for _, ext := range nonI18nExts {
		if strings.HasSuffix(lower, ext) {
			return true
		}
	}
	return false
}

func renderFrontendDictionaries(entries []SeedEntry) (string, error) {
	idDict := make(map[string]string, len(entries))
	enDict := make(map[string]string, len(entries))
	for _, item := range entries {
		fullKey := strings.TrimSpace(item.Module) + "." + strings.TrimSpace(item.Key)
		if _, exists := idDict[fullKey]; exists {
			return "", fmt.Errorf("duplicate (module, key) entry detected in seed JSON: %s", fullKey)
		}
		idDict[fullKey] = item.Translations["id-ID"]
		enDict[fullKey] = item.Translations["en-US"]
	}

	idBytes, err := encodeJSONUnescaped(idDict)
	if err != nil {
		return "", fmt.Errorf("encode id-ID dict: %w", err)
	}
	enBytes, err := encodeJSONUnescaped(enDict)
	if err != nil {
		return "", fmt.Errorf("encode en-US dict: %w", err)
	}

	content := fmt.Sprintf(`/**
 * Baseline Default Dictionaries for DPS-WMHRIS (id-ID and en-US).
 * Generated automatically from backend/scripts/data/translations_seed.json.
 * Total bilingual keys: %d
 */

export const DEFAULT_ID_DICTIONARY: Record<string, string> = %s

export const DEFAULT_EN_DICTIONARY: Record<string, string> = %s

export const BASELINE_ID_ID = DEFAULT_ID_DICTIONARY
export const BASELINE_EN_US = DEFAULT_EN_DICTIONARY

export function getBaselineDictionary(locale: string): Record<string, string> {
  if (locale === 'en-US') {
    return { ...DEFAULT_ID_DICTIONARY, ...DEFAULT_EN_DICTIONARY }
  }
  return { ...DEFAULT_ID_DICTIONARY }
}
`,
		len(idDict),
		strings.TrimSpace(string(idBytes)),
		strings.TrimSpace(string(enBytes)),
	)
	return content, nil
}

func syncFrontendDictionaries(seedPath string, entries []SeedEntry) error {
	content, err := renderFrontendDictionaries(entries)
	if err != nil {
		return err
	}

	sort.Slice(entries, func(i, j int) bool {
		if entries[i].Module != entries[j].Module {
			return entries[i].Module < entries[j].Module
		}
		return entries[i].Key < entries[j].Key
	})

	seedBytes, err := encodeJSONUnescaped(entries)
	if err != nil {
		return fmt.Errorf("encode seed JSON: %w", err)
	}
	if err := os.WriteFile(seedPath, seedBytes, 0644); err != nil {
		return fmt.Errorf("write seed JSON: %w", err)
	}
	log.Printf("[SYNC-FE] Sorted and formatted master SSoT: %s (%d entries)\n", seedPath, len(entries))

	dictPath := resolveFrontendDictPath()
	if err := os.WriteFile(dictPath, []byte(content), 0644); err != nil {
		return fmt.Errorf("write frontend defaultDictionaries.ts: %w", err)
	}
	log.Printf("[SYNC-FE] Auto-generated frontend dictionary: %s (%d bilingual keys)\n", dictPath, len(entries))
	return nil
}

func runParityAndCodeAudit(entries []SeedEntry, includeDryAudit bool, failOnOrphans bool) auditReport {
	log.Println("-----------------------------------------------------")
	log.Println("  AUDIT 1: Parity & Integrity Check in Seed JSON (id-ID vs en-US)")
	log.Println("-----------------------------------------------------")

	masterKeys := make(map[string]bool, len(entries))
	seenCounts := make(map[string]int, len(entries))
	duplicateKeys := 0
	missingInEn := 0
	missingInId := 0
	paramMismatch := 0

	for _, e := range entries {
		fullKey := fmt.Sprintf("%s.%s", strings.TrimSpace(e.Module), strings.TrimSpace(e.Key))
		seenCounts[fullKey]++
		if seenCounts[fullKey] == 2 {
			log.Printf("  [DUPLICATE KEY] Key: %s\n", fullKey)
			duplicateKeys++
		}
		masterKeys[fullKey] = true

		idVal := strings.TrimSpace(e.Translations["id-ID"])
		enVal := strings.TrimSpace(e.Translations["en-US"])

		if idVal == "" {
			log.Printf("  [MISSING id-ID] Key: %s\n", fullKey)
			missingInId++
		}
		if enVal == "" {
			log.Printf("  [MISSING en-US] Key: %s\n", fullKey)
			missingInEn++
		}
		if idVal != "" && enVal != "" {
			idParams := extractSortedPlaceholders(idVal)
			enParams := extractSortedPlaceholders(enVal)
			if !stringSlicesEqual(idParams, enParams) {
				log.Printf("  [PARAM MISMATCH] Key: %s (id-ID=%v, en-US=%v)\n", fullKey, idParams, enParams)
				paramMismatch++
			}
		}
	}

	log.Printf("  Total Seed Entries     : %d (unique: %d)\n", len(entries), len(masterKeys))
	log.Printf("  Duplicate Keys         : %d\n", duplicateKeys)
	log.Printf("  Missing in id-ID       : %d\n", missingInId)
	log.Printf("  Missing in en-US       : %d\n", missingInEn)
	log.Printf("  Placeholder Mismatches : %d\n", paramMismatch)

	log.Println("-----------------------------------------------------")
	log.Println("  AUDIT 2: Codebase Translation Key & Raw Leak Scan")
	log.Println("-----------------------------------------------------")

	frontendRegex := regexp.MustCompile(`(?:(?:\$t|\btp|\bt|getTranslation)\(\s*|\btitleKey:\s*)['"]([a-z_][a-z_0-9]*\.[a-zA-Z0-9_.-]+)['"]`)
	backendRegex := regexp.MustCompile(`(?:i18n\.T(?:Fallback|Plural|PluralFallback)?|Translate(?:Plural)?ByLocale|LocalizedError|LocalizedSuccess|localizedValidationError|ErrorResponse|SuccessResponse|JobCreatedResponse|apperror\.(?:New|NotFound|Conflict|Validation|Forbidden|Unauthorized|Internal|Wrap))\([^)]*?["']([a-z_][a-z_0-9]*\.[a-zA-Z0-9_.-]+)["']`)
	rawMessageKeyRegex := regexp.MustCompile(`"message"\s*:\s*"([a-z_][a-z_0-9]*\.[a-zA-Z0-9_.-]+)"`)
	literalKeyRegex := regexp.MustCompile(`['"]([a-z_]+\.[a-zA-Z0-9_.-]+)['"]`)
	hardcodedResponseRegex := regexp.MustCompile(`(?:SuccessResponse|JobCreatedResponse)\([^,]+,\s*[^,]+,\s*"([^"]+)"`)
	setLocalizedHeadersRegex := regexp.MustCompile(`SetLocalizedHeaders\([^)]*?\[\]string\s*\{([^}]*)\}`)
	sliceStringLiteralRegex := regexp.MustCompile(`["']([a-z_0-9]+\.[a-zA-Z0-9_.-]+)["']`)
	upperErrorCodeRegex := regexp.MustCompile(`"([A-Z][A-Z0-9_]{2,})"`)
	feTemplatePrefixRegex := regexp.MustCompile("(?:\\$t|\\btp|\\bt|getTranslation)\\(\\s*\\x60([a-z_0-9]+\\.[a-zA-Z0-9_.-]+?)\\$\\{")

	foundKeys := make(map[string][]string) // key -> []fileNames
	allReferencedLiterals := make(map[string]bool)
	dynamicPrefixMap := map[string]bool{
		"analytics.reports.job_": true,
		"common.day.":            true,
	}
	var hardcodedResponses []string
	rawMessageLeaks := 0

	scanDirs := []struct {
		path  string
		regex *regexp.Regexp
		exts  []string
	}{
		{path: "frontend/src", regex: frontendRegex, exts: []string{".vue", ".ts"}},
		{path: "backend/internal", regex: backendRegex, exts: []string{".go"}},
		{path: "backend/cmd", regex: backendRegex, exts: []string{".go"}},
	}

	for _, sd := range scanDirs {
		candidates := []string{sd.path, filepath.Join("..", sd.path), filepath.Join("../..", sd.path)}
		var targetDir string
		for _, cand := range candidates {
			if abs, err := filepath.Abs(cand); err == nil {
				if info, err := os.Stat(abs); err == nil && info.IsDir() {
					targetDir = abs
					break
				}
			}
		}

		if targetDir == "" {
			continue
		}

		_ = filepath.Walk(targetDir, func(path string, info os.FileInfo, err error) error {
			if err != nil || info == nil || info.IsDir() {
				return nil
			}
			lower := strings.ToLower(path)
			if strings.Contains(lower, "node_modules") || strings.Contains(lower, ".git") || strings.Contains(lower, "defaultdictionaries.ts") ||
				strings.HasSuffix(lower, "_test.go") || strings.HasSuffix(lower, ".test.ts") || strings.HasSuffix(lower, ".spec.ts") ||
				strings.Contains(lower, "testdata") {
				return nil
			}

			matchedExt := false
			for _, ext := range sd.exts {
				if strings.HasSuffix(info.Name(), ext) {
					matchedExt = true
					break
				}
			}
			if !matchedExt {
				return nil
			}

			content, readErr := os.ReadFile(path)
			if readErr != nil {
				return nil
			}
			text := string(content)

			matches := sd.regex.FindAllStringSubmatch(text, -1)
			for _, m := range matches {
				if len(m) > 1 {
					k := m[1]
					if isNonI18nDotLiteral(k) {
						continue
					}
					foundKeys[k] = append(foundKeys[k], filepath.Base(path))
					allReferencedLiterals[k] = true
				}
			}

			if strings.HasSuffix(info.Name(), ".go") {
				// Detect raw dot-key literals written directly into c.JSON / RawResponse "message" fields
				for _, rm := range rawMessageKeyRegex.FindAllStringSubmatch(text, -1) {
					if len(rm) > 1 && !isNonI18nDotLiteral(rm[1]) {
						rawMessageLeaks++
						log.Printf("  [RAW JSON KEY LEAK] '%s' in %s (wrap with i18n.T)\n", rm[1], filepath.Base(path))
					}
				}

				// Map uppercase error code literals to errors.<lowercase> keys resolved dynamically by i18n.TranslateErrorCode
				for _, cm := range upperErrorCodeRegex.FindAllStringSubmatch(text, -1) {
					if len(cm) > 1 {
						codeKey := strings.ToLower(cm[1])
						if codeKey == "invalid_request" {
							codeKey = "bad_request"
						}
						errKey := "errors." + codeKey
						if masterKeys[errKey] {
							allReferencedLiterals[errKey] = true
						}
					}
				}
			} else {
				// Collect FE template-literal key prefixes (e.g. wms.stock_requests.filter_${...})
				for _, pm := range feTemplatePrefixRegex.FindAllStringSubmatch(text, -1) {
					if len(pm) > 1 {
						dynamicPrefixMap[pm[1]] = true
					}
				}
			}

			if strings.HasSuffix(path, ".go") {
				for _, shm := range setLocalizedHeadersRegex.FindAllStringSubmatch(text, -1) {
					if len(shm) > 1 {
						for _, skm := range sliceStringLiteralRegex.FindAllStringSubmatch(shm[1], -1) {
							if len(skm) > 1 {
								k := skm[1]
								foundKeys[k] = append(foundKeys[k], filepath.Base(path))
								allReferencedLiterals[k] = true
							}
						}
					}
				}
			}

			if includeDryAudit {
				litMatches := literalKeyRegex.FindAllStringSubmatch(text, -1)
				for _, lm := range litMatches {
					if len(lm) > 1 && masterKeys[lm[1]] {
						allReferencedLiterals[lm[1]] = true
					}
				}
				if strings.HasSuffix(path, ".go") {
					respMatches := hardcodedResponseRegex.FindAllStringSubmatch(text, -1)
					for _, rm := range respMatches {
						if len(rm) > 1 {
							msg := strings.TrimSpace(rm[1])
							if strings.Contains(msg, " ") && !strings.Contains(msg, ".") {
								hardcodedResponses = append(hardcodedResponses, fmt.Sprintf("%s: %s", filepath.Base(path), msg))
							}
						}
					}
				}
			}
			return nil
		})
	}

	missingFromSeed := 0
	for k, files := range foundKeys {
		if !masterKeys[k] {
			missingFromSeed++
			limit := len(files)
			if limit > 2 {
				limit = 2
			}
			log.Printf("  [UNREGISTERED KEY] '%s' used in: %v\n", k, files[:limit])
		}
	}

	log.Printf("  Total Unique Keys in Codebase : %d\n", len(foundKeys))
	log.Printf("  Keys Missing from Seed JSON   : %d\n", missingFromSeed)
	log.Printf("  Raw JSON Message Key Leaks    : %d\n", rawMessageLeaks)

	// AUDIT 2B: Frontend Baseline Dictionary Sync Drift Check
	log.Println("-----------------------------------------------------")
	log.Println("  AUDIT 2B: Frontend defaultDictionaries.ts Drift Check")
	log.Println("-----------------------------------------------------")
	feDictDrift := false
	dictPath := resolveFrontendDictPath()
	if diskBytes, readErr := os.ReadFile(dictPath); readErr != nil {
		log.Printf("  [FE DICT DRIFT] Failed to read %s: %v\n", dictPath, readErr)
		feDictDrift = true
	} else if duplicateKeys == 0 {
		expectedContent, renderErr := renderFrontendDictionaries(entries)
		if renderErr != nil {
			log.Printf("  [FE DICT DRIFT] Failed to render expected dictionary: %v\n", renderErr)
			feDictDrift = true
		} else {
			normDisk := strings.ReplaceAll(string(diskBytes), "\r\n", "\n")
			normExpected := strings.ReplaceAll(expectedContent, "\r\n", "\n")
			if normDisk != normExpected {
				log.Printf("  [FE DICT DRIFT] %s is out of sync with translations_seed.json.\n", dictPath)
				log.Println("  [HINT] Run: cd backend; go run scripts/seed_localization.go -sync-fe")
				feDictDrift = true
			} else {
				log.Printf("  Frontend dictionary is 100%% synchronized (%s).\n", filepath.Base(dictPath))
			}
		}
	} else {
		log.Println("  [FE DICT DRIFT] Skipped rendering due to duplicate keys in seed JSON (fix duplicates first).")
		feDictDrift = true
	}

	var orphanKeys []string
	if includeDryAudit {
		log.Println("-----------------------------------------------------")
		log.Println("  AUDIT 3: Orphan / Unused Keys Scan (DRY)")
		log.Println("-----------------------------------------------------")
		for _, e := range entries {
			fullKey := fmt.Sprintf("%s.%s", strings.TrimSpace(e.Module), strings.TrimSpace(e.Key))
			if allReferencedLiterals[fullKey] {
				continue
			}
			whitelisted := false
			for pfx := range dynamicPrefixMap {
				if strings.HasPrefix(fullKey, pfx) {
					whitelisted = true
					break
				}
			}
			if !whitelisted {
				orphanKeys = append(orphanKeys, fullKey)
			}
		}
		log.Printf("  Referenced Keys (Direct + Map Literals): %d\n", len(allReferencedLiterals))
		log.Printf("  Unreferenced / Orphan Keys in Seed     : %d\n", len(orphanKeys))

		log.Println("-----------------------------------------------------")
		log.Println("  AUDIT 4: Duplicate Translation Pairs Scan (DRY)")
		log.Println("-----------------------------------------------------")
		pairMap := make(map[string][]string)
		commonPairMap := make(map[string][]string)
		for _, e := range entries {
			mod := strings.TrimSpace(e.Module)
			fullKey := fmt.Sprintf("%s.%s", mod, strings.TrimSpace(e.Key))
			pair := strings.TrimSpace(e.Translations["id-ID"]) + " || " + strings.TrimSpace(e.Translations["en-US"])
			pairMap[pair] = append(pairMap[pair], fullKey)
			if mod == "common" {
				commonPairMap[pair] = append(commonPairMap[pair], fullKey)
			}
		}

		commonDupPairs := 0
		for pair, keys := range commonPairMap {
			if len(keys) > 1 {
				commonDupPairs++
				log.Printf("  [COMMON DUP] (%s) -> %v\n", pair, keys)
			}
		}
		totalDupPairs := 0
		redundantKeys := 0
		for _, keys := range pairMap {
			if len(keys) > 1 {
				totalDupPairs++
				redundantKeys += len(keys) - 1
			}
		}
		log.Printf("  Internal common.* Duplicate Pairs : %d\n", commonDupPairs)
		log.Printf("  Cross-Module Duplicate Pairs      : %d (%d redundant keys)\n", totalDupPairs, redundantKeys)

		log.Println("-----------------------------------------------------")
		log.Println("  AUDIT 5: Backend Hardcoded Literal Response Scan (DX)")
		log.Println("-----------------------------------------------------")
		log.Printf("  Hardcoded Response Literals Remaining: %d\n", len(hardcodedResponses))
		if len(hardcodedResponses) > 0 {
			limit := len(hardcodedResponses)
			if limit > 5 {
				limit = 5
			}
			for i := 0; i < limit; i++ {
				log.Printf("    • %s\n", hardcodedResponses[i])
			}
			if len(hardcodedResponses) > 5 {
				log.Printf("    ... and %d more across handlers\n", len(hardcodedResponses)-5)
			}
		}
	}

	orphanFailure := failOnOrphans && len(orphanKeys) > 0
	hasFailure := duplicateKeys > 0 || missingInId > 0 || missingInEn > 0 || paramMismatch > 0 || missingFromSeed > 0 || rawMessageLeaks > 0 || feDictDrift || orphanFailure
	if !hasFailure {
		log.Println("[AUDIT RESULT] PASS — 100% parity, 0 duplicates, 0 unregistered keys, 0 raw leaks, 0 FE drift.")
	} else {
		log.Println("[AUDIT RESULT] FAILED — P0 localization violations detected above. Fix before merging/deploying.")
	}
	return auditReport{
		hasFailure: hasFailure,
		orphanKeys: orphanKeys,
	}
}
