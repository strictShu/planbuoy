package knowledge

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"syscall"

	"golang.org/x/sys/unix"

	"planbuoy.local/desktop/internal/validation"
)

type Library struct {
	Dir        string
	SourceSlot func(project string) (string, error)
}

type Request struct {
	Op, Key, Root, Project, File, Slug, Section, Token string
}

func ValidLocation(file, slug, section string) bool {
	if !filepath.IsLocal(file) || filepath.Clean(file) != file || strings.Contains(file, "\\") || !sourceSlug.MatchString(slug) || !validation.SafeLabel(section) {
		return false
	}
	for _, part := range strings.Split(file, "/") {
		if strings.HasPrefix(part, ".") {
			return false
		}
	}
	ext := strings.ToLower(filepath.Ext(file))
	return ext == ".md" || ext == ".markdown"
}

func PrivateItem(info os.FileInfo) bool {
	if info == nil || info.Mode().Perm()&0077 != 0 {
		return false
	}
	st := info.Sys().(*syscall.Stat_t)
	return st.Uid == uint32(os.Getuid()) && (info.IsDir() || st.Nlink == 1)
}

func SameItem(path string, id [2]uint64, dir bool) bool {
	info, e := os.Lstat(path)
	if e != nil || (dir && !info.IsDir()) || (!dir && !info.Mode().IsRegular()) {
		return false
	}
	st := info.Sys().(*syscall.Stat_t)
	return id == [2]uint64{uint64(st.Dev), st.Ino}
}

// Recheck the committed slot and the original pairing, including revocation.
// No workspace key or grant is copied to the source file.
func (s Library) Authorized(b Binding, slot string) bool {
	home, e := os.UserHomeDir()
	if e != nil || !filepath.IsAbs(b.Root) || filepath.Clean(b.Root) != b.Root || b.Root == "/" {
		return false
	}
	base := filepath.Join(home, "Library/Application Support/PlanBuoy Codex")
	state := filepath.Join(base, validation.Digest([]byte(b.Root)))
	for _, path := range []string{base, state, s.Dir} {
		info, e := os.Lstat(path)
		if e != nil || !info.IsDir() || !PrivateItem(info) {
			return false
		}
	}
	data, info := ReadProtected(filepath.Join(state, "grant.json"), 65536)
	var g struct {
		Home, Root, Project, Key, Trial, Binary string
		Normal                                  bool
		IDs                                     [][2]uint64
		State                                   [2]uint64
	}
	if !PrivateItem(info) || json.Unmarshal(data, &g) != nil || !g.Normal ||
		g.Home != home || g.Root != b.Root || g.Project != b.Project || g.Trial != s.Dir ||
		len(g.IDs) != 4 || !validation.ValidKey(g.Key) || validation.LookupKey(g.Key) != slot {
		return false
	}
	return SameItem(state, g.State, true) && SameItem(b.Root, g.IDs[0], true) &&
		SameItem(s.Dir, g.IDs[1], true) && SameItem(filepath.Join(s.Dir, "planbuoy.db"), g.IDs[2], false) &&
		SameItem(g.Binary, g.IDs[3], false)
}

func (s Library) Path(slot string) string {
	return filepath.Join(s.Dir, "knowledge-"+slot+".json")
}
func (s Library) ReadBinding(slot, project string) (Binding, error) {
	var b Binding
	path := s.Path(slot)
	if _, e := os.Lstat(path); e != nil {
		return b, e
	}
	raw, info := ReadProtected(path, 256<<10)
	if !PrivateItem(info) || json.Unmarshal(raw, &b) != nil || b.Project != project ||
		!ValidLocation(b.File, b.Slug, b.Section) || !validation.SafeLabel(b.Title) || len(b.Marks) == 0 || len(b.Marks) > 256 {
		return Binding{}, errSource
	}
	seen := map[string]bool{}
	for _, m := range b.Marks {
		if !validation.SafeLabel(m.Name) || seen[m.Name] || len(m.Digest) != 64 {
			return Binding{}, errSource
		}
		seen[m.Name] = true
	}
	return b, nil
}

func (s Library) saveSource(slot string, b Binding) error {
	f, e := os.CreateTemp(s.Dir, ".knowledge-")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	e = json.NewEncoder(f).Encode(b)
	if e == nil {
		e = f.Sync()
	}
	if closeErr := f.Close(); e != nil || closeErr != nil {
		return errSource
	}
	if current, err := s.SourceSlot(b.Project); err != nil || current != slot || !s.Authorized(b, slot) {
		return errSource
	}
	return os.Rename(f.Name(), s.Path(slot))
}

func openTable(b Binding) (View, error) {
	path := filepath.Join(b.Root, b.File)
	raw, info := ReadProtected(path, 4<<20)
	latest, err := os.Lstat(path)
	if err != nil || info == nil || info.Sys().(*syscall.Stat_t).Nlink != 1 || !os.SameFile(info, latest) {
		return View{}, errSource
	}
	return ReadTable(raw, b.Slug, b.Section)
}
func (s Library) Resolve(r Request, desktop bool) (View, Report, error) {
	v := View{State: "未关联", Rows: []Row{}}
	report := Report{State: v.State, Rows: []sourceLine{}, Changes: []string{}}
	slot, err := s.SourceSlot(r.Project)
	if desktop && slot == "" && err == nil {
		return v, report, nil
	}
	if desktop && err != nil && slot != "" {
		if _, e := os.Lstat(s.Path(slot)); errors.Is(e, os.ErrNotExist) {
			return v, report, nil
		}
	}
	if err != nil || slot == "" || (!desktop && (!validation.ValidKey(r.Key) || validation.LookupKey(r.Key) != slot)) {
		return v, report, errSource
	}
	// Serialize conditional updates across separate signed CLI processes.
	if r.Op != "check" {
		lock, e := os.Open(s.Dir)
		if e != nil {
			return v, report, errSource
		}
		defer lock.Close()
		if unix.Flock(int(lock.Fd()), unix.LOCK_EX|unix.LOCK_NB) != nil {
			return v, report, errSource
		}
	}
	b, e := s.ReadBinding(slot, r.Project)
	fresh := errors.Is(e, os.ErrNotExist)
	if fresh {
		if r.Op == "check" {
			return v, report, nil
		}
		if r.Op != "bind" || !ValidLocation(r.File, r.Slug, r.Section) {
			return v, report, errSource
		}
		b = Binding{Root: r.Root, Project: r.Project, File: r.File, Slug: r.Slug, Section: r.Section}
	} else if e != nil {
		return v, report, errSource
	}
	if (!desktop && r.Root != b.Root) || !s.Authorized(b, slot) {
		return v, report, errSource
	}
	if r.Op == "bind" && (r.File != b.File || r.Slug != b.Slug || r.Section != b.Section) {
		return v, report, errSource
	}
	if r.Op == "relocate" {
		if fresh || !ValidLocation(r.File, b.Slug, b.Section) || r.File == b.File {
			return v, report, errSource
		}
		if _, err := openTable(b); err == nil {
			return v, report, errSource
		}
		b.File = r.File
	}
	view, e := openTable(b)
	if e != nil {
		v.Title, v.Section, v.State = b.Title, b.Section, "不可用"
		report.Title, report.Slug, report.Section, report.State, report.Message = b.Title, b.Slug, b.Section, v.State, e.Error()
		return v, report, nil
	}
	if r.Op == "relocate" && s.saveSource(slot, b) != nil {
		return v, report, errSource
	}
	next := markSource(b, view)
	if fresh || r.Op == "accept" {
		if !fresh {
			probe := view
			probe.Rows = append([]Row(nil), view.Rows...)
			diff := compareSource(b, next, &probe)
			if diff.Token == "" || diff.Token != r.Token {
				return v, report, errSource
			}
		}
		// Publish only the exact reviewed snapshot. A read never advances the baseline.
		if s.saveSource(slot, next) != nil {
			return v, report, errSource
		}
		b = next
	}
	report = compareSource(b, next, &view)
	return view, report, nil
}

func (s Library) Knowledge(project string) View {
	v, _, err := s.Resolve(Request{Op: "check", Project: project}, true)
	if err != nil {
		v.State = "不可用"
	}
	return v
}
