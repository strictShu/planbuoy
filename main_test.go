package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestDurability(t *testing.T) {
	dir := t.TempDir()
	s, e := openStore(dir)
	if e != nil {
		t.Fatal(e)
	}
	data := "{\"title\":\"回到主线\"}"
	if s.Save(data, 0) != nil || s.Save("{}", 0) == nil || s.Save("bad", 1) == nil {
		t.Fatal("write validation")
	}
	s.db.Close()
	s, e = openStore(dir)
	if e != nil {
		t.Fatal(e)
	}
	defer s.db.Close()
	v, e := s.Load()
	if e != nil || v.Data != data || v.Version != 1 {
		t.Fatal(v, e)
	}
}

func TestPreview(t *testing.T) {
	dir := t.TempDir()
	first := t.TempDir()
	a, e := openStore(first)
	if e != nil {
		t.Fatal(e)
	}
	if e = a.Save("{}", 0); e != nil {
		t.Fatal(e)
	}
	a.db.Close()
	if e = os.Symlink(filepath.Join(first, "planbuoy.db"), filepath.Join(dir, "preview.db")); e != nil {
		t.Fatal(e)
	}
	b, e := openStore(dir)
	if e != nil {
		t.Fatal(e)
	}
	defer b.db.Close()
	v, e := b.Load()
	if e != nil || v.Version != 1 || v.Data != "{}" {
		t.Fatal(v, e)
	}
	if e = b.Save("[]", 1); e != nil {
		t.Fatal(e)
	}
	v, e = b.Load()
	if e != nil || v.Version != 2 || v.Data != "[]" {
		t.Fatal(v, e)
	}
}
