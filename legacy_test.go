package main

import (
	"database/sql"
	"os"
	"path/filepath"
	"testing"
)

// Build the 0.6 schema independently, close it, then work only on its copy.
func legacyCopy(t *testing.T) (string, Snapshot) {
	t.Helper()
	raw, err := os.ReadFile("testdata/workspace-06.json")
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(t.TempDir(), "planbuoy.db")
	db, err := sql.Open("sqlite", file)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec("CREATE TABLE workspace (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL)"); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec("INSERT INTO workspace VALUES(1,17,?)", string(raw)); err != nil {
		t.Fatal(err)
	}
	if err = db.Close(); err != nil {
		t.Fatal(err)
	}
	backup, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err = os.WriteFile(filepath.Join(dir, "planbuoy.db"), backup, 0600); err != nil {
		t.Fatal(err)
	}
	return dir, Snapshot{Version: 17, Data: string(raw)}
}

func TestLegacyRestore(t *testing.T) {
	dir, want := legacyCopy(t)
	for range 2 {
		s, err := openStore(dir)
		if err != nil {
			t.Fatal(err)
		}
		got, err := s.Load()
		s.repo.Close()
		if err != nil || got != want {
			t.Fatal("0.6 snapshot changed", err)
		}
	}
}
