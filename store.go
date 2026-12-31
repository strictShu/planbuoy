package main

import (
	"planbuoy.local/desktop/internal/continuity"
	"planbuoy.local/desktop/internal/storage"
)

// Keep the Wails surface explicit: neither the agent command handler nor
// the repository's lifecycle and permission queries are desktop bindings.
type Store struct {
	dir     string
	repo    *storage.Repository
	core    *continuity.Service
	changed func()
	copy    func(string) bool
}

func openStore(dir string) (*Store, error) {
	repo, err := storage.Open(dir)
	if err != nil {
		return nil, err
	}
	s := &Store{dir: dir, repo: repo}
	s.core = continuity.New(repo, s.knowledgeHint)
	return s, nil
}

type Snapshot = continuity.Snapshot
type reviewList = continuity.ReviewList

func (s *Store) Load() (Snapshot, error)                 { return s.repo.Load() }
func (s *Store) LoadAfter(version int) (Snapshot, error) { return s.repo.LoadAfter(version) }
func (s *Store) Save(data string, version int) error     { return s.repo.Save(data, version) }
func (s *Store) Private(id string) (string, error)       { return s.repo.Private(id) }
func (s *Store) SavePrivate(id, text string) error       { return s.repo.SavePrivate(id, text) }
func (s *Store) Reminders() (reviewList, error)          { return s.core.Reminders() }
func (s *Store) Continue(op, id, title string, version int) (Snapshot, error) {
	return s.core.Continue(op, id, title, version)
}
func (s *Store) Handoff(id string, version int64) (string, error) { return s.core.Handoff(id, version) }
func (s *Store) Editing(id string)                                { s.core.Editing(id) }
func (s *Store) Copy(text string) bool                            { return s.copy(text) }
