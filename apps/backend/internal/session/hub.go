package session

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"
	"time"

	"cli-terminal/backend/internal/errors"
	"cli-terminal/backend/internal/logger"
)

// SessionType represents the type of session.
type SessionType string

const (
	SessionTypeSSH SessionType = "ssh"
	SessionTypeRDP SessionType = "rdp"
	SessionTypeVNC SessionType = "vnc"
)

// Session represents an active remote connection.
type Session struct {
	ID        string
	Type      SessionType
	Host      string
	Port      int
	User      string
	Cancel    context.CancelFunc
	Context   context.Context
	CreatedAt int64
}

// Hub manages all active sessions.
type Hub struct {
	sessions       map[string]*Session
	mu             sync.RWMutex
	sessionCounter atomic.Int64
}

// NewHub creates a new session hub.
func NewHub() *Hub {
	return &Hub{
		sessions: make(map[string]*Session),
	}
}

// CreateSession creates a new session with a cancellable context.
func (h *Hub) CreateSession(ctx context.Context, sessionType SessionType, host string, port int, user string) (*Session, error) {
	id := h.generateSessionID()

	sessionCtx, cancel := context.WithCancel(ctx)

	s := &Session{
		ID:        id,
		Type:      sessionType,
		Host:      host,
		Port:      port,
		User:      user,
		Cancel:    cancel,
		Context:   sessionCtx,
		CreatedAt: time.Now().Unix(),
	}

	h.mu.Lock()
	h.sessions[id] = s
	h.mu.Unlock()

	logger.GetSugared().Infow("session created",
		"sessionID", id,
		"type", sessionType,
		"host", host,
		"port", port,
		"user", user,
	)

	return s, nil
}

// GetSession retrieves a session by ID.
func (h *Hub) GetSession(id string) (*Session, bool) {
	h.mu.RLock()
	defer h.mu.RUnlock()

	s, exists := h.sessions[id]
	return s, exists
}

// CloseSession gracefully closes a session.
func (h *Hub) CloseSession(id string) error {
	h.mu.Lock()
	s, exists := h.sessions[id]
	if !exists {
		h.mu.Unlock()
		return errors.SessionError(id, fmt.Errorf("session not found"))
	}
	delete(h.sessions, id)
	h.mu.Unlock()

	s.Cancel()

	logger.GetSugared().Infow("session closed", "sessionID", id)
	return nil
}

// CloseAll closes all active sessions.
func (h *Hub) CloseAll() {
	h.mu.Lock()
	sessions := make([]*Session, 0, len(h.sessions))
	for _, s := range h.sessions {
		sessions = append(sessions, s)
	}
	h.mu.Unlock()

	for _, s := range sessions {
		s.Cancel()
	}

	logger.GetSugared().Infow("all sessions closed", "count", len(sessions))
}

// ActiveCount returns the number of active sessions.
func (h *Hub) ActiveCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.sessions)
}

func (h *Hub) generateSessionID() string {
	count := h.sessionCounter.Add(1)
	return fmt.Sprintf("sess_%d_%d", count, time.Now().Unix())
}
