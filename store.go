package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"

	_ "modernc.org/sqlite"
)

type Store struct {
	dir     string
	mu      sync.Mutex // Serializes CLI requests and desktop edit notifications.
	editing string
	changed func()
	db      *sql.DB
	copy    func(string) bool
	preview string
}

func openStore(dir string) (*Store, error) {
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
	return &Store{dir: dir, db: db, preview: filepath.Join(dir, "preview.db")}, nil
}

type Snapshot struct {
	Version int    `json:"version"`
	Data    string `json:"data"`
}

func (s *Store) Load() (Snapshot, error) {
	var v Snapshot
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
func (s *Store) LoadAfter(version int) (Snapshot, error) {
	var v Snapshot
	err := s.db.QueryRow("SELECT version, CASE WHEN version > ? THEN data ELSE '' END FROM workspace WHERE id=1", version).Scan(&v.Version, &v.Data)
	return v, err
}

func (s *Store) Save(data string, version int) error {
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
func (s *Store) Copy(text string) bool { return s.copy(text) }
