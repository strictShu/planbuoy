package validation

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf16"
)

func Units(s string) int { return len(utf16.Encode([]rune(s))) }

func LookupKey(parts ...string) string {
	raw, _ := json.Marshal(parts)
	return Digest(raw)
}
func ValidKey(key string) bool {
	return key != "" && Units(key) <= 256 && strings.IndexFunc(key, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }) < 0
}
func ValidProject(p string) bool {
	if strings.TrimSpace(p) != p || p == "" || Units(p) > 80 || strings.IndexFunc(p, unicode.IsControl) >= 0 {
		return false
	}
	switch p {
	case "__proto__", "constructor", "toString", "toLocaleString", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "valueOf", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__":
		return false
	}
	return true
}

func SafeLabel(s string) bool {
	return s != "" && Units(s) <= 80 && s == strings.TrimSpace(s) &&
		!strings.ContainsAny(s, "/\\|<>[]") && strings.IndexFunc(s, unicode.IsControl) < 0
}

func Digest(data []byte) string { return fmt.Sprintf("%x", sha256.Sum256(data)) }
