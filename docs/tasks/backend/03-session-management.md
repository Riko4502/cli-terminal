# Управление сессиями — Хранение активных подключений

## Описание

Хранить активные сессии на бэкенде в памяти (map) с возможностью быстрого доступа. После disconnect сессия удаляется. Это нужно для:
- Отслеживания активных подключений
- Остановки сессии по ID
- Мониторинга (сколько сейчас подключено)
- Безопасности (пароли не сохраняются после disconnect)

## Приоритет

🟡 **Высокий** — нужно для корректной работы сессий

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Улучшить Session Hub

Текущая реализация `hub.go` уже хранит сессии в map. Нужно добавить:
- Таймауты автозакрытия
- Лимит параллельных сессий
- Метрики (количество сессий, uptime)
- Безопасное удаление паролей

**Файл:** `apps/backend/internal/session/hub.go`

**Добавить:**
```go
package session

import (
    "context"
    "fmt"
    "sync"
    "sync/atomic"
    "time"

    "cli-terminal/backend/internal/errors"
    "cli-terminal/backend/internal/logger"

    "go.uber.org/zap"
)

// Hub manages all active sessions.
type Hub struct {
    sessions       map[string]*Session
    mu             sync.RWMutex
    sessionCounter atomic.Int64
    maxSessions    int // 0 = без ограничений
}

// NewHub creates a new session hub.
func NewHub(maxSessions int) *Hub {
    return &Hub{
        sessions:    make(map[string]*Session),
        maxSessions: maxSessions,
    }
}

// CreateSession creates a new session with a cancellable context.
func (h *Hub) CreateSession(ctx context.Context, sessionType SessionType, host string, port int, user string, password string) (*Session, error) {
    // Проверить лимит сессий
    h.mu.RLock()
    if h.maxSessions > 0 && len(h.sessions) >= h.maxSessions {
        h.mu.RUnlock()
        return nil, errors.SessionError("", fmt.Errorf("max sessions limit reached: %d", h.maxSessions))
    }
    h.mu.RUnlock()

    id := h.generateSessionID()
    sessionCtx, cancel := context.WithCancel(ctx)

    s := &Session{
        ID:        id,
        Type:      sessionType,
        Host:      host,
        Port:      port,
        User:      user,
        Password:  password,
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

    logger.GetSugared().Infow("session closed",
        "sessionID", id,
        "user", s.User,
        "host", s.Host,
    )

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

// GetActiveSessions returns all active sessions (without passwords).
func (h *Hub) GetActiveSessions() []SessionSummary {
    h.mu.RLock()
    defer h.mu.RUnlock()

    var summaries []SessionSummary
    for _, s := range h.sessions {
        summaries = append(summaries, SessionSummary{
            ID:       s.ID,
            Type:     s.Type,
            Host:     s.Host,
            Port:     s.Port,
            User:     s.User,
            CreatedAt: s.CreatedAt,
        })
    }
    return summaries
}

// CleanupExpired removes sessions that have been idle for too long.
func (h *Hub) CleanupExpired(timeout time.Duration) int {
    h.mu.Lock()
    defer h.mu.Unlock()

    now := time.Now().Unix()
    removed := 0

    for id, s := range h.sessions {
        if now-s.CreatedAt > int64(timeout.Seconds()) {
            s.Cancel()
            delete(h.sessions, id)
            removed++
        }
    }

    if removed > 0 {
        logger.GetSugared().Infow("cleaned up expired sessions", "count", removed)
    }

    return removed
}

func (h *Hub) generateSessionID() string {
    count := h.sessionCounter.Add(1)
    return fmt.Sprintf("sess_%d_%d", count, time.Now().Unix())
}

// SessionSummary — упрощённая версия сессии (без пароля)
type SessionSummary struct {
    ID        string        `json:"id"`
    Type      SessionType   `json:"type"`
    Host      string        `json:"host"`
    Port      int           `json:"port"`
    User      string        `json:"user"`
    CreatedAt int64         `json:"created_at"`
}
