package main

import (
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// Inspect source rather than the host's selected build tags: the same rules
// cover platform adapters even when their files aren't linked by this build.
func TestPackageBoundaries(t *testing.T) {
	const prefix = "planbuoy.local/desktop/internal/"
	allowed := map[string][]string{
		".":          {"continuity", "knowledge", "menu", "storage", "validation"},
		"continuity": {"validation", "evidence"},
		"menu":       {"continuity", "evidence"},
		"knowledge":  {"validation"},
		"storage":    {"continuity", "validation"},
		"evidence":   {"validation"},
		"validation": {},
	}
	seen := map[string]bool{}
	inspect := func(file, layer string) error {
		if !strings.HasSuffix(file, ".go") || strings.HasSuffix(file, "_test.go") {
			return nil
		}
		imports, ok := allowed[layer]
		if !ok {
			t.Errorf("declare dependencies for %s", file)
			return nil
		}
		seen[layer] = true
		parsed, err := parser.ParseFile(token.NewFileSet(), file, nil, parser.ImportsOnly)
		if err != nil {
			return err
		}
		for _, spec := range parsed.Imports {
			path, err := strconv.Unquote(spec.Path.Value)
			if err != nil {
				return err
			}
			var permitted bool
			switch {
			case strings.HasPrefix(path, prefix):
				permitted = slices.Contains(imports, strings.TrimPrefix(path, prefix))
			case path == "database/sql" || path == "modernc.org/sqlite":
				permitted = layer == "storage"
			case path == "golang.org/x/sys/unix":
				permitted = layer == "knowledge"
			case path == "C" || strings.HasPrefix(path, "github.com/wailsapp/"):
				permitted = layer == "."
			case strings.Contains(strings.Split(path, "/")[0], "."):
				permitted = false
			case path == "os" || path == "net" || path == "os/exec" || path == "syscall" || path == "net/http":
				permitted = layer == "." || layer == "knowledge" || layer == "storage"
			default:
				permitted = true
			}
			if !permitted {
				t.Errorf("%s: forbidden dependency %q", file, path)
			}
		}
		return nil
	}
	root, err := os.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range root {
		if !entry.IsDir() {
			if err := inspect(entry.Name(), "."); err != nil {
				t.Fatal(err)
			}
		}
	}
	err = filepath.WalkDir("internal", func(file string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		return inspect(file, strings.TrimPrefix(filepath.Dir(file), "internal"+string(filepath.Separator)))
	})
	if err != nil {
		t.Fatal(err)
	}
	for layer := range allowed {
		if !seen[layer] {
			t.Errorf("missing Go sources for %s", layer)
		}
	}
}
