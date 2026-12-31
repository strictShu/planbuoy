package validation

import "testing"

func TestLegacyIdentifiers(t *testing.T) {
	if Units("🚢") != 2 || ValidKey("a b") || ValidProject("__proto__") || SafeLabel("a/b") {
		t.Fatal("invalid key, label or desktop length")
	}
	if LookupKey("goal-a", "") != Digest([]byte(`["goal-a",""]`)) || LookupKey("goal-a") == LookupKey("goal-a", "") {
		t.Fatal("project and thread lookup scopes diverged from legacy encoding")
	}
}
