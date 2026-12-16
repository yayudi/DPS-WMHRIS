package i18n

import (
	"context"
	"fmt"
	"strings"
	"sync"
)

type contextKey string

const (
	// LocaleContextKey is used for standard context.Context propagation.
	LocaleContextKey contextKey = "app_locale"

	// GinLocaleKey stores the active locale in gin.Context.
	GinLocaleKey = "locale"

	// GinJWTLocaleKey stores the raw locale claim from JWT in gin.Context.
	GinJWTLocaleKey = "jwt_locale"

	// DefaultLocale is the system-wide baseline locale.
	DefaultLocale = "id-ID"
)

// LookupFunc defines the signature for querying a translation entry from cache or storage.
type LookupFunc func(ctx context.Context, locale, fullKey string) (string, bool)

var (
	mu               sync.RWMutex
	supportedLocales = map[string]bool{
		"id-ID": true,
		"en-US": true,
	}
	lookupHook LookupFunc
)

// RegisterSupportedLocales dynamically updates the active locale whitelist from the database.
func RegisterSupportedLocales(codes []string) {
	if len(codes) == 0 {
		return
	}
	mu.Lock()
	defer mu.Unlock()
	next := make(map[string]bool, len(codes)+1)
	next[DefaultLocale] = true
	for _, c := range codes {
		if trimmed := strings.TrimSpace(c); trimmed != "" {
			next[trimmed] = true
		}
	}
	supportedLocales = next
}

// RegisterLookupHook binds the dictionary lookup provider (typically provided by LocalizationService).
func RegisterLookupHook(fn LookupFunc) {
	mu.Lock()
	defer mu.Unlock()
	lookupHook = fn
}

// IsValidLocale checks if a locale string matches any registered supported locale.
func IsValidLocale(loc string) bool {
	normalized := NormalizeLocale(loc)
	mu.RLock()
	defer mu.RUnlock()
	return supportedLocales[normalized]
}

// NormalizeLocale standardizes common locale aliases and prefixes to canonical codes.
func NormalizeLocale(loc string) string {
	clean := strings.TrimSpace(loc)
	if clean == "" {
		return DefaultLocale
	}
	lower := strings.ToLower(clean)
	if strings.HasPrefix(lower, "en") {
		return "en-US"
	}
	if strings.HasPrefix(lower, "id") || strings.HasPrefix(lower, "in") {
		return "id-ID"
	}
	return clean
}

// WithLocale returns a copy of parent context with the given locale attached.
func WithLocale(ctx context.Context, locale string) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithValue(ctx, LocaleContextKey, NormalizeLocale(locale))
}

// GetLocaleFromContext extracts the active locale from standard context.Context.
func GetLocaleFromContext(ctx context.Context) string {
	if ctx == nil {
		return DefaultLocale
	}
	if val := ctx.Value(LocaleContextKey); val != nil {
		if s, ok := val.(string); ok && s != "" {
			return s
		}
	}
	return DefaultLocale
}

// T translates a key using the locale resolved from context.Context, with optional dynamic parameter interpolation.
func T(ctx context.Context, key string, params ...map[string]any) string {
	locale := GetLocaleFromContext(ctx)
	return TranslateByLocale(ctx, locale, key, params...)
}

// TFallback translates key using the locale resolved from context.Context, returning fallback
// (with optional {param} interpolation) when lookupHook is unset or the key is missing.
func TFallback(ctx context.Context, key, fallback string, params ...map[string]any) string {
	trimmedKey := strings.TrimSpace(key)
	translated := T(ctx, trimmedKey, params...)
	if translated != trimmedKey {
		return translated
	}
	return interpolate(fallback, params...)
}

// TPlural translates a pipe-delimited plural key (`one | other` or `zero | one | other`)
// using the locale resolved from context.Context and automatically injects {count}.
func TPlural(ctx context.Context, key string, count int, params ...map[string]any) string {
	locale := GetLocaleFromContext(ctx)
	return TranslatePluralByLocale(ctx, locale, key, count, params...)
}

// TPluralFallback translates a pipe-delimited plural key using context.Context, falling back
// to fallback (with plural selection and {count} interpolation) when lookupHook is unset or missing.
func TPluralFallback(ctx context.Context, key, fallback string, count int, params ...map[string]any) string {
	locale := GetLocaleFromContext(ctx)
	trimmedKey := strings.TrimSpace(key)
	raw, found := lookupRawByLocale(ctx, locale, trimmedKey)
	template := fallback
	if found && raw != "" {
		template = raw
	}
	selected := selectPluralForm(template, count, locale)
	return interpolate(selected, mergeCountParam(count, params...))
}

// TranslatePluralByLocale resolves a pipe-delimited plural key for a specific locale and injects {count}.
func TranslatePluralByLocale(ctx context.Context, locale, fullKey string, count int, params ...map[string]any) string {
	if locale == "" {
		locale = DefaultLocale
	}
	fullKey = strings.TrimSpace(fullKey)
	if fullKey == "" {
		return ""
	}
	raw, found := lookupRawByLocale(ctx, locale, fullKey)
	template := fullKey
	if found && raw != "" {
		template = raw
	}
	selected := selectPluralForm(template, count, locale)
	return interpolate(selected, mergeCountParam(count, params...))
}

func lookupRawByLocale(ctx context.Context, locale, fullKey string) (string, bool) {
	mu.RLock()
	hook := lookupHook
	mu.RUnlock()
	if hook == nil {
		return "", false
	}
	return hook(ctx, locale, fullKey)
}

func selectPluralForm(template string, count int, locale string) string {
	forms := strings.Split(template, " | ")
	if len(forms) <= 1 {
		return template
	}
	if len(forms) >= 3 && count == 0 {
		return forms[0]
	}

	// Indonesian has invariant pluralization; English & default CLDR locales distinguish |count| == 1.
	isOne := !strings.HasPrefix(strings.ToLower(locale), "id") && (count == 1 || count == -1)
	if len(forms) >= 3 {
		if isOne {
			return forms[1]
		}
		return forms[2]
	}
	if isOne {
		return forms[0]
	}
	return forms[1]
}

func mergeCountParam(count int, params ...map[string]any) map[string]any {
	merged := map[string]any{"count": count}
	if len(params) > 0 && params[0] != nil {
		for k, v := range params[0] {
			merged[k] = v
		}
	}
	return merged
}

func interpolate(template string, params ...map[string]any) string {
	resolved := template
	if len(params) > 0 && params[0] != nil {
		for k, v := range params[0] {
			placeholder := fmt.Sprintf("{%s}", k)
			resolved = strings.ReplaceAll(resolved, placeholder, fmt.Sprint(v))
		}
	}
	return resolved
}

// TranslateByLocale looks up a translation key for a specific locale and interpolates parameters.
func TranslateByLocale(ctx context.Context, locale, fullKey string, params ...map[string]any) string {
	if locale == "" {
		locale = DefaultLocale
	}
	fullKey = strings.TrimSpace(fullKey)
	if fullKey == "" {
		return ""
	}

	translated := fullKey
	if val, found := lookupRawByLocale(ctx, locale, fullKey); found && val != "" {
		translated = val
	}

	return interpolate(translated, params...)
}

// IsKeyFormat checks if a string matches the hierarchical dictionary key format (e.g., "module.sub.key").
func IsKeyFormat(str string) bool {
	trimmed := strings.TrimSpace(str)
	if trimmed == "" {
		return false
	}
	return strings.Contains(trimmed, ".") && !strings.ContainsAny(trimmed, " \t\r\n")
}

// TranslateErrorCode resolves standardized error codes to localized error messages.
// If fallbackMsg is in key format (e.g. "errors.not_found"), it resolves the key directly.
// If locale is DefaultLocale and a human-readable custom message is provided, fallbackMsg is preserved.
// Otherwise, it attempts to resolve "errors.<error_code_lowercase>".
func TranslateErrorCode(ctx context.Context, locale, errorCode, fallbackMsg string) string {
	if locale == "" {
		locale = DefaultLocale
	}

	// 1. If fallbackMsg is already an i18n key, resolve it; on miss, fall through to errors.<codeKey>.
	trimmedFallback := strings.TrimSpace(fallbackMsg)
	isKeyFallback := IsKeyFormat(trimmedFallback)
	if isKeyFallback {
		if translated := TranslateByLocale(ctx, locale, trimmedFallback); translated != trimmedFallback {
			return translated
		}
	}

	codeKey := strings.ToLower(strings.TrimSpace(errorCode))
	if codeKey == "invalid_request" {
		codeKey = "bad_request"
	}
	if codeKey == "" {
		return fallbackMsg
	}

	fullKey := fmt.Sprintf("errors.%s", codeKey)

	// 2. When user is on default locale (id-ID) and a non-generic human-readable message is provided, prioritize it.
	if !isKeyFallback && locale == DefaultLocale && trimmedFallback != "" && !strings.EqualFold(trimmedFallback, errorCode) {
		return fallbackMsg
	}

	mu.RLock()
	hook := lookupHook
	mu.RUnlock()

	if hook != nil {
		if val, found := hook(ctx, locale, fullKey); found && strings.TrimSpace(val) != "" {
			if !isKeyFallback {
				if parts := strings.SplitN(trimmedFallback, ": ", 2); len(parts) == 2 && strings.TrimSpace(parts[1]) != "" {
					return fmt.Sprintf("%s: %s", val, parts[1])
				}
			}
			return val
		}
	}

	if trimmedFallback != "" {
		return fallbackMsg
	}
	return errorCode
}
