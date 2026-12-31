package continuity

import (
	"sync"
)

// Repository stores complete committed snapshots. Each Save is conditional
// on the version read by this operation. Drafts are outside this interface.
type Repository interface {
	Load() (Snapshot, error)
	Save(data string, version int) error
}

type Service struct {
	repo    Repository
	mu      sync.Mutex
	editing string
	hint    func(*Reply, string, string)
}

func New(repo Repository, hint func(*Reply, string, string)) *Service {
	return &Service{repo: repo, hint: hint}
}

type Snapshot struct {
	Version int    `json:"version"`
	Data    string `json:"data"`
}

type Request struct {
	ContinuationVersion *int64  `json:"continuationVersion,omitempty"`
	From                string  `json:"from,omitempty"`
	FromVersion         int64   `json:"fromVersion,omitempty"`
	Project             string  `json:"project,omitempty"`
	Module              string  `json:"module"`
	Revision            string  `json:"revision"`
	Environment         string  `json:"environment"`
	Proof               string  `json:"proof"`
	Action              string  `json:"action"`
	Task                string  `json:"task"`
	Version             int64   `json:"version"`
	Agent               string  `json:"agent"`
	Status              string  `json:"status"`
	Note                string  `json:"note"`
	Next                string  `json:"next"`
	Key                 string  `json:"key,omitempty"`
	Session             string  `json:"session,omitempty"`
	Interrupt           string  `json:"interrupt,omitempty"`
	Title               string  `json:"title,omitempty"`
	Question            *string `json:"question,omitempty"`
	Reference           *string `json:"reference,omitempty"`
}
type Reply struct {
	Result string `json:"result,omitempty"`
	Error  string `json:"error,omitempty"`
}
