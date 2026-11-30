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
