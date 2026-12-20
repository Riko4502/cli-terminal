# Логирование сессий — Запись всего трафика

## Описание

Записывать все действия сессий в реальном времени: ввод пользователя, вывод сервера, ошибки, resize. Логи хранятся в памяти бэкенда. Это нужно для:
- Аудита (что выполнялось в терминале)
- Отладки (почему что-то не работает)
- Возможности посмотреть историю сессии после disconnect

## Приоритет

🟡 **Высокий** — полезно для отладки и аудита

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Создать модуль логирования сессий

**Файл:** `apps/backend/internal/session/session_logger.go`

```go
package session

import (
    "sync"
    "time"
)

// EventType определяет тип события
type EventType string

const (
    EventSessionStart EventType = "start"
    EventSessionEnd   EventType = "end"
    EventInput        EventType = "input"
    EventOutput       EventType = "output"
    EventError        EventType = "error"
    EventResize       EventType = "resize"
)

// SessionEvent представляет одно событие
type SessionEvent struct {
    ID        string    `json:"id"`
    Type      EventType `json:"type"`
    Data      string    `json:"data,omitempty"`
    Timestamp time.Time `json:"timestamp"`
}

// SessionLogger управляет логами активных сессий
type SessionLogger struct {
    mu          sync.RWMutex
    logs        map[string][]SessionEvent // sessionID -> events
    maxEvents   int
    ttl         time.Duration // сколько хранить после закрытия
}

// NewSessionLogger создаёт новый логгер
func NewSessionLogger(maxEvents int, ttl time.Duration) *SessionLogger {
    return &SessionLogger{
        logs:      make(map[string][]SessionEvent),
        maxEvents: maxEvents,
        ttl:       ttl,
    }
}

// StartSession начинает логирование
func (sl *SessionLogger) StartSession(sessionID string) {
    sl.mu.Lock()
    defer sl.mu.Unlock()
    
    sl.logs[sessionID] = []SessionEvent{
        {ID: genID(), Type: EventSessionStart, Timestamp: time.Now()},
    }
}

// LogInput записывает ввод
func (sl *SessionLogger) LogInput(sessionID, data string) {
    sl.mu.Lock()
    defer sl.mu.Unlock()
    
    events := sl.logs[sessionID]
    if events == nil {
        return
    }
    
    events = append(events, SessionEvent{
        ID: genID(), Type: EventInput, Data: data, Timestamp: time.Now(),
    })
    
    // Ограничить размер
    if len(events) > sl.maxEvents {
        events = events[len(events)-sl.maxEvents:]
    }
    sl.logs[sessionID] = events
}

// LogOutput записывает вывод
func (sl *SessionLogger) LogOutput(sessionID, data string) {
    sl.mu.Lock()
    defer sl.mu.Unlock()
    
    events := sl.logs[sessionID]
    if events == nil {
        return
    }
    
    events = append(events, SessionEvent{
        ID: genID(), Type: EventOutput, Data: data, Timestamp: time.Now(),
    })
    
    if len(events) > sl.maxEvents {
        events = events[len(events)-sl.maxEvents:]
    }
    sl.logs[sessionID] = events
}

// LogError записывает ошибку
func (sl *SessionLogger) LogError(sessionID, errMsg string) {
    sl.mu.Lock()
    defer sl.mu.Unlock()
    
    events := sl.logs[sessionID]
    if events == nil {
        return
    }
    
    events = append(events, SessionEvent{
        ID: genID(), Type: EventError, Data: errMsg, Timestamp: time.Now(),
    })
    sl.logs[sessionID] = events
}

// EndSession помечает сессию как завершённую
func (sl *SessionLogger) EndSession(sessionID string) {
    sl.mu.Lock()
    defer sl.mu.Unlock()
    
    events := sl.logs[sessionID]
    if events == nil {
        return
    }
    
    events = append(events, SessionEvent{
        ID: genID(), Type: EventSessionEnd, Timestamp: time.Now(),
    })
    sl.logs[sessionID] = events
}

// GetLogs возвращает логи сессии
func (sl *SessionLogger) GetLogs(sessionID string) ([]SessionEvent, error) {
    sl.mu.RLock()
    defer sl.mu.RUnlock()
    
    events, exists := sl.logs[sessionID]
    if !exists {
        return nil, fmt.Errorf("logs not found for session %s", sessionID)
    }
    
    result := make([]SessionEvent, len(events))
    copy(result, events)
    return result, nil
}

// Cleanup удаляет старые логи
func (sl *SessionLogger) Cleanup() int {
    sl.mu.Lock()
    defer sl.mu.Unlock()
    
    now := time.Now()
    removed := 0
    
    for id, events := range sl.logs {
        // Если последнее событие было больше TTL назад — удаляем
        if now.Sub(events[len(events)-1].Timestamp) > sl.ttl {
            delete(sl.logs, id)
            removed++
        }
    }
    
    return removed
}

func genID() string {
    return fmt.Sprintf("evt_%d", time.Now().UnixNano())
}
