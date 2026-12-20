# История подключений — Бэкенд API

## Описание

Реализовать REST API на бэкенде для хранения и управления историей подключений. Клиент будет отправлять параметры подключения при каждом соединении, а бэкенд будет хранить историю с возможностью запроса избранных и всех записей. Это заменяет localStorage на клиенте.

## Приоритет

🟢 **Средний** — удобно для синхронизации между устройствами

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Создать модель ConnectionRecord

**Файл:** `apps/backend/internal/history/model.go`

```go
package history

import (
    "time"
)

// ConnectionType тип подключения
type ConnectionType string

const (
    SSH  ConnectionType = "ssh"
    VNC  ConnectionType = "vnc"
    RDP  ConnectionType = "rdp"
)

// ConnectionRecord запись подключения
type ConnectionRecord struct {
    ID           string         `json:"id"`
    Host         string         `json:"host"`
    Port         int            `json:"port"`
    User         string         `json:"user"`
    Type         ConnectionType `json:"type"`
    Favorite     bool           `json:"favorite"`
    LastConnected time.Time      `json:"last_connected"`
    ConnectedCount int          `json:"connected_count"`
    CreatedAt    time.Time      `json:"created_at"`
}
```

### 2. Создать хранилище (in-memory)

**Файл:** `apps/backend/internal/history/store.go`

```go
package history

import (
    "fmt"
    "sync"
    "time"
)

// Store хранит историю подключений в памяти
type Store struct {
    mu       sync.RWMutex
    records  map[string]*ConnectionRecord
    index    map[string]int // host:user:type -> index
}

// NewStore создаёт новое хранилище
func NewStore() *Store {
    return &Store{
        records: make(map[string]*ConnectionRecord),
        index:   make(map[string]int),
    }
}

// Key возвращает уникальный ключ для записи
func Key(host string, port int, user string, typ ConnectionType) string {
    return fmt.Sprintf("%s:%d:%s:%s", host, port, user, typ)
}

// Add добавляет или обновляет запись подключения
func (s *Store) Add(host string, port int, user string, typ ConnectionType) *ConnectionRecord {
    s.mu.Lock()
    defer s.mu.Unlock()

    key := Key(host, port, user, typ)
    
    if existing, ok := s.records[key]; ok {
        existing.LastConnected = time.Now()
        existing.ConnectedCount++
        return existing
    }

    record := &ConnectionRecord{
        ID:           fmt.Sprintf("conn_%d", time.Now().UnixNano()),
        Host:         host,
        Port:         port,
        User:         user,
        Type:         typ,
        Favorite:     false,
        LastConnected: time.Now(),
        ConnectedCount: 1,
        CreatedAt:    time.Now(),
    }
    
    s.records[key] = record
    return record
}

// GetAll возвращает все записи, отсортированные по last_connected
func (s *Store) GetAll() []ConnectionRecord {
    s.mu.RLock()
    defer s.mu.RUnlock()

    result := make([]ConnectionRecord, 0, len(s.records))
    for _, r := range s.records {
        result = append(result, *r)
    }
    
    // Сортировка по last_connected (новые первые)
    for i := 0; i < len(result); i++ {
        for j := i + 1; j < len(result); j++ {
            if result[j].LastConnected.After(result[i].LastConnected) {
                result[i], result[j] = result[j], result[i]
            }
        }
    }
    
    return result
}

// GetFavorites возвращает избранные записи, отсортированные по connected_count
func (s *Store) GetFavorites() []ConnectionRecord {
    s.mu.RLock()
    defer s.mu.RUnlock()

    var favorites []ConnectionRecord
    for _, r := range s.records {
        if r.Favorite {
            favorites = append(favorites, *r)
        }
    }
    
    // Сортировка по connected_count (убывание)
    for i := 0; i < len(favorites); i++ {
        for j := i + 1; j < len(favorites); j++ {
            if favorites[j].ConnectedCount > favorites[i].ConnectedCount {
                favorites[i], favorites[j] = favorites[j], favorites[i]
            }
        }
    }
    
    return favorites
}

// ToggleFavorite переключает статус избранного
func (s *Store) ToggleFavorite(recordID string) (*ConnectionRecord, error) {
    s.mu.Lock()
    defer s.mu.Unlock()

    for _, r := range s.records {
        if r.ID == recordID {
            r.Favorite = !r.Favorite
            return r, nil
        }
    }
    
    return nil, fmt.Errorf("record not found: %s", recordID)
}

// Delete удаляет запись
func (s *Store) Delete(recordID string) error {
    s.mu.Lock()
    defer s.mu.Unlock()

    for key, r := range s.records {
        if r.ID == recordID {
            delete(s.records, key)
            return nil
        }
    }
    
    return fmt.Errorf("record not found: %s", recordID)
}

// Clear удаляет все записи
func (s *Store) Clear() {
    s.mu.Lock()
    defer s.mu.Unlock()
    
    s.records = make(map[string]*ConnectionRecord)
    s.index = make(map[string]int)
}
```

### 3. Создать HTTP handler

**Файл:** `apps/backend/internal/history/handler.go`

```go
package history

import (
    "encoding/json"
    "net/http"
    "strings"
)

// Handler обрабатывает HTTP запросы для истории подключений
type Handler struct {
    store *Store
}

// NewHandler создаёт новый handler
func NewHandler(store *Store) *Handler {
    return &Handler{store: store}
}

// RegisterRoutes регистрирует маршруты
func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
    mux.HandleFunc("GET /api/history", h.GetAll)
    mux.HandleFunc("GET /api/history/favorites", h.GetFavorites)
    mux.HandleFunc("POST /api/history/toggle-favorite", h.ToggleFavorite)
    mux.HandleFunc("DELETE /api/history", h.Delete)
    mux.HandleFunc("POST /api/history/log", h.LogConnection)
}

// LogConnectionRecord запрос на логирование подключения
type LogConnectionRequest struct {
    Host string `json:"host"`
    Port int    `json:"port"`
    User string `json:"user"`
    Type string `json:"type"`
}

// LogConnection логирует новое подключение
func (h *Handler) LogConnection(w http.ResponseWriter, r *http.Request) {
    var req LogConnectionRequest
    if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
        http.Error(w, err.Error(), http.StatusBadRequest)
        return
    }

    record := h.store.Add(req.Host, req.Port, req.User, ConnectionType(req.Type))
    
    w.Header().Set("Content-Type", "application/json")
    w.WriteHeader(http.StatusCreated)
    json.NewEncoder(w).Encode(record)
}

// GetAllResponse ответ со списком записей
type GetAllResponse struct {
    Records []ConnectionRecord `json:"records"`
    Total   int                `json:"total"`
}

// GetAll возвращает все записи
func (h *Handler) GetAll(w http.ResponseWriter, r *http.Request) {
    records := h.store.GetAll()
    
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(GetAllResponse{
        Records: records,
        Total:   len(records),
    })
}

// GetFavorites возвращает избранные записи
func (h *Handler) GetFavorites(w http.ResponseWriter, r *http.Request) {
    favorites := h.store.GetFavorites()
    
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(favorites)
}

// ToggleFavoriteRequest запрос на переключение избранного
type ToggleFavoriteRequest struct {
    ID string `json:"id"`
}

// ToggleFavorite переключает статус избранного
func (h *Handler) ToggleFavorite(w http.ResponseWriter, r *http.Request) {
    var req ToggleFavoriteRequest
    if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
        http.Error(w, err.Error(), http.StatusBadRequest)
        return
    }

    record, err := h.store.ToggleFavorite(req.ID)
    if err != nil {
        http.Error(w, err.Error(), http.StatusNotFound)
        return
    }
    
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(record)
}

// DeleteRequest запрос на удаление
type DeleteRequest struct {
    ID string `json:"id"`
}

// Delete удаляет запись
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
    var req DeleteRequest
    if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
        http.Error(w, err.Error(), http.StatusBadRequest)
        return
    }

    if err := h.store.Delete(req.ID); err != nil {
        http.Error(w, err.Error(), http.StatusNotFound)
        return
    }
    
    w.WriteHeader(http.StatusOK)
    json.NewEncoder(w).Encode(map[string]string{"status": "deleted"})
}
```

### 4. Интегрировать в main

**Файл:** `apps/backend/cmd/server/main.go`

```go
import (
    "cli-terminal/backend/internal/history"
)

func main() {
    // ... существующий код ...
    
    // Создать store истории подключений
    historyStore := history.NewStore()
    historyHandler := history.NewHandler(historyStore)
    historyHandler.RegisterRoutes(mux)
    
    // ... запустить сервер ...
}
```

### 5. Логировать подключение автоматически

При успешном подключении через WebSocket handler вызывать `store.Add()`:

**Файл:** `apps/backend/internal/handler/websocket.go`

```go
func (h *WebSocketHandler) handleConnect(conn *websocket.Conn, msg *ConnectMessage) {
    // ... существующий код создания сессии ...
    
    // Записать в историю
    h.historyStore.Add(msg.Host, msg.Port, msg.User, history.ConnectionType(msg.Type))
    
    // ...
}
```

---

## Чек-лист

- [ ] Создать модель `ConnectionRecord`
- [ ] Создать in-memory `Store` с CRUD операциями
- [ ] Создать HTTP handler с REST endpoints
- [ ] Зарегистрировать маршруты в main.go
- [ ] Интегрировать в WebSocket handler (автоматический лог)
- [ ] Добавить обработку ошибок
- [ ] Добавить лимит записей (например, 500)
- [ ] Написать unit-тесты для Store
- [ ] Протестировать API через curl

---

## API Endpoints

### POST /api/history/log

Записать новое подключение.

**Request:**
```json
{
  "host": "192.168.1.1",
  "port": 22,
  "user": "admin",
  "type": "ssh"
}
```

**Response (201 Created):**
```json
{
  "id": "conn_1703123456789",
  "host": "192.168.1.1",
  "port": 22,
  "user": "admin",
  "type": "ssh",
  "favorite": false,
  "last_connected": "2024-12-21T00:00:00Z",
  "connected_count": 1,
  "created_at": "2024-12-21T00:00:00Z"
}
```

### GET /api/history

Получить все записи.

**Response (200 OK):**
```json
{
  "records": [...],
  "total": 42
}
```

### GET /api/history/favorites

Получить избранные записи.

**Response (200 OK):**
```json
[
  {
    "id": "conn_1703123456789",
    "host": "192.168.1.1",
    "port": 22,
    "user": "admin",
    "type": "ssh",
    "favorite": true,
    "last_connected": "2024-12-21T00:00:00Z",
    "connected_count": 15,
    "created_at": "2024-12-21T00:00:00Z"
  }
]
```

### POST /api/history/toggle-favorite

Переключить статус избранного.

**Request:**
```json
{
  "id": "conn_1703123456789"
}
```

**Response (200 OK):**
```json
{
  "id": "conn_1703123456789",
  "favorite": true
}
```

### DELETE /api/history

Удалить запись.

**Request:**
```json
{
  "id": "conn_1703123456789"
}
```

**Response (200 OK):**
```json
{
  "status": "deleted"
}
```

---

## Технические детали

### Хранение

- **In-memory (map)** — достаточно для MVP, данные теряются при перезапуске
- **SQLite** — для сохранения между перезапусками (следующий шаг)
- **PostgreSQL** — для продакшена с множественными инстансами бэкенда

### Лимиты

Рекомендуемый лимит: 500 записей. При превышении — удалять самые старые.

```go
const MaxRecords = 500

func (s *Store) Add(...) *ConnectionRecord {
    // ... добавить запись ...
    
    // Проверить лимит
    if len(s.records) > MaxRecords {
        s.pruneOldest()
    }
    
    return record
}

func (s *Store) pruneOldest() {
    // Найти и удалить записи с самым старым last_connected
}
```

### Подводные камни

1. **Перезапуск бэкенда** — in-memory хранилище теряет данные. Нужно добавить SQLite.
2. **Множественные инстансы** — если бэкенд работает в кластере, каждый инстанс имеет свою историю.
3. **Пароли** — хранить пароли в истории нельзя! Только host/port/user.

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `internal/history/model.go` | Модель ConnectionRecord |
| `internal/history/store.go` | In-memory хранилище |
| `internal/history/handler.go` | HTTP handler |

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `cmd/server/main.go` | Регистрация маршрутов |
| `internal/handler/websocket.go` | Автоматический лог подключений |

---

## Оценка сложности

**Низкая.** Простой in-memory store + REST handler. Код небольшой.

## Зависимые задачи

- Нет

## Зависят от этой задачи

- frontend #5 (Connection History UI)
