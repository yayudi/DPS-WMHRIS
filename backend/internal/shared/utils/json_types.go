package utils

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

// FlexibleString unmarshals JSON string, integer, or null values into a trimmed string.
// Because its underlying type is string, it also binds cleanly with Gin query/form tags.
type FlexibleString string

// UnmarshalJSON accepts JSON strings (including empty strings), positive integers, or null.
// Non-positive integers normalize to an empty string; objects, arrays, booleans, and floats are rejected.
func (f *FlexibleString) UnmarshalJSON(data []byte) error {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		*f = ""
		return nil
	}

	var s string
	if err := json.Unmarshal(trimmed, &s); err == nil {
		*f = FlexibleString(strings.TrimSpace(s))
		return nil
	}

	var n int64
	if err := json.Unmarshal(trimmed, &n); err == nil {
		if n > 0 {
			*f = FlexibleString(strconv.FormatInt(n, 10))
		} else {
			*f = ""
		}
		return nil
	}

	return fmt.Errorf("expected string or integer")
}

// String returns the whitespace-trimmed string value.
func (f FlexibleString) String() string {
	return strings.TrimSpace(string(f))
}

// FlexibleFilterString unmarshals JSON strings, numbers, booleans, arrays, objects, or null
// into a normalized string representation while remaining compatible with Gin query/form binding.
// Scalar strings are trimmed, numbers/booleans keep their canonical token, and JSON objects/arrays
// are compacted into single-line JSON strings so downstream SQL tri-state parsers receive uniform input.
type FlexibleFilterString string

// UnmarshalJSON converts scalar JSON primitives or nested JSON objects/arrays into a normalized string.
func (f *FlexibleFilterString) UnmarshalJSON(data []byte) error {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		*f = ""
		return nil
	}

	if !json.Valid(trimmed) {
		return fmt.Errorf("invalid JSON filter value")
	}

	switch trimmed[0] {
	case '"':
		var s string
		if err := json.Unmarshal(trimmed, &s); err != nil {
			return err
		}
		*f = FlexibleFilterString(strings.TrimSpace(s))
		return nil
	case '{', '[':
		var compacted bytes.Buffer
		if err := json.Compact(&compacted, trimmed); err != nil {
			return err
		}
		*f = FlexibleFilterString(compacted.String())
		return nil
	default:
		// Numbers and booleans retain their canonical JSON token (e.g., "0", "42", "true").
		*f = FlexibleFilterString(string(trimmed))
		return nil
	}
}

// String returns the whitespace-trimmed filter value.
func (f FlexibleFilterString) String() string {
	return strings.TrimSpace(string(f))
}

// OrDefault returns the trimmed filter value, or def when empty.
func (f FlexibleFilterString) OrDefault(def string) string {
	if val := f.String(); val != "" {
		return val
	}
	return def
}
