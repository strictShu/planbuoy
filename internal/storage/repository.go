package storage

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	_ "modernc.org/sqlite"

	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/validation"
)

type Repository struct {
	db      *sql.DB
	preview string
}

func OpenReadOnly(dir string) (*Repository, error) {
	uri := url.URL{Scheme: "file", Path: filepath.Join(dir, "planbuoy.db"), RawQuery: "mode=ro"}
	db, err := sql.Open("sqlite", uri.String())
	if err != nil {
		return nil, err
	}
	return &Repository{db: db}, nil
}
func (s *Repository) Close() error    { return s.db.Close() }
func (s *Repository) DisablePreview() { s.preview = "" }
func (s *Repository) Empty() (bool, error) {
	var empty bool
	err := s.db.QueryRow("SELECT version=0 AND data='' FROM workspace WHERE id=1").Scan(&empty)
	return empty, err
}
func (s *Repository) Version() (int, error) {
	var version int
	err := s.db.QueryRow("SELECT version FROM workspace WHERE id=1").Scan(&version)
	return version, err
}
func (s *Repository) ReleaseMemory() error {
	_, err := s.db.Exec("PRAGMA shrink_memory")
	return err
}
func Open(dir string) (*Repository, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", filepath.Join(dir, "planbuoy.db"))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec("CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL); INSERT OR IGNORE INTO workspace VALUES(1,0,'')")
	if err != nil {
		db.Close()
		return nil, err
	}
	return &Repository{db: db, preview: filepath.Join(dir, "preview.db")}, nil
}

func (s *Repository) Load() (continuity.Snapshot, error) {
	var v continuity.Snapshot
	err := s.db.QueryRow("SELECT version,data FROM workspace WHERE id=1").Scan(&v.Version, &v.Data)
	// Import a local preview snapshot only if the workspace is still empty.
	if s.preview != "" && err == nil && v.Version == 0 && v.Data == "" {
		if path, e := filepath.EvalSymlinks(s.preview); e == nil {
			prev, e := sql.Open("sqlite", "file:"+filepath.ToSlash(path)+"?mode=ro")
			if e != nil {
				return v, e
			}
			defer prev.Close()
			var data string
			if e = prev.QueryRow("SELECT data FROM workspace WHERE id=1").Scan(&data); e != nil {
				return v, e
			}
			if data != "" {
				if e = s.Save(data, 0); e != nil {
					return v, e
				}
				v.Version = 1
				v.Data = data
			}
		}
	}
	return v, err
}

// Avoid copying an unchanged workspace through SQLite, Go and the JS bridge.
func (s *Repository) LoadAfter(version int) (continuity.Snapshot, error) {
	var v continuity.Snapshot
	err := s.db.QueryRow("SELECT version, CASE WHEN version > ? THEN data ELSE '' END FROM workspace WHERE id=1", version).Scan(&v.Version, &v.Data)
	return v, err
}

func (s *Repository) Save(data string, version int) error {
	if !json.Valid([]byte(data)) {
		return errors.New("工作区格式错误")
	}
	r, err := s.db.Exec("UPDATE workspace SET version=version+1,data=? WHERE id=1 AND version=?", data, version)
	if err != nil {
		return err
	}
	if n, err := r.RowsAffected(); err != nil || n != 1 {
		return errors.New("数据版本已变化，请重新打开应用")
	}
	return nil
}

// This private table is never part of workspace.data, the IPC reply or logs.
// The empty key records the last viewed task, independently of progress.
func (s *Repository) Private(id string) (string, error) {
	var text string
	var exists int
	if err := s.db.QueryRow("SELECT count(*) FROM sqlite_master WHERE type='table' AND name='local_notes'").Scan(&exists); err != nil || exists == 0 {
		return "", err
	}
	err := s.db.QueryRow("SELECT body FROM local_notes WHERE task=?", id).Scan(&text)
	if err == sql.ErrNoRows {
		return "", nil
	}
	return text, err
}
func (s *Repository) SavePrivate(id, text string) error {
	if validation.Units(text) > 20000 {
		return errors.New("草稿过长")
	}
	if _, err := s.db.Exec("CREATE TABLE IF NOT EXISTS local_notes(task TEXT PRIMARY KEY,body TEXT NOT NULL)"); err != nil {
		return err
	}
	_, err := s.db.Exec("INSERT INTO local_notes(task,body) VALUES(?,?) ON CONFLICT(task) DO UPDATE SET body=excluded.body", id, text)
	return err
}

var errSource = errors.New("来源不可用或标识不匹配")

func (s *Repository) SourceSlot(project string) (string, error) {
	if project == "" {
		return "", nil
	}
	var slot string
	var count int
	var allowed int
	err := s.db.QueryRow(`SELECT count(*),coalesce(min(b.key),''),coalesce(min(
  json_type(w.data,'$.allowCLI')='true' AND json_type(w.data,'$.allowTasks')='true'
  AND json_type(b.value,'$.threads')='object'
  AND (SELECT count(*) FROM json_each(w.data,'$.projects') WHERE value=?)=1),0)
  FROM workspace w, json_each(w.data,'$.engineering') b
  WHERE w.id=1 AND json_extract(b.value,'$.project')=?`, project, project).Scan(&count, &slot, &allowed)
	if err != nil {
		return "", errSource
	}
	if count == 0 {
		return "", nil
	}
	if count != 1 || len(slot) != 64 || strings.Trim(slot, "0123456789abcdef") != "" {
		return "", errSource
	}
	if allowed != 1 {
		return slot, errSource
	}
	return slot, nil
}
