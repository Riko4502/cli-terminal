# Realtime Service — JWT авторизация WebSocket сессий

## Описание

Добавить JWT валидацию в Realtime Service. WebSocket подключения должны быть авторизованы — пользователь передаёт JWT токен при handshake. Сервис проверяет токен и привязывает сессию к user_id.

## Приоритет

🔴 **Критический** — без авторизации любой может подключиться к чужим SSH сессиям

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Добавить JWT middleware для WebSocket

**Файл:** `apps/realtime/internal/middleware/auth.go`

```go
package middleware

import (
    "net/http"
    "strings"

    "github.com/gorilla/websocket"
    "github.com/lestrrat-go/jwx/v2/jwk"
    "github.com/lestrrat-go/jwx/v2/jwt"
)

type WSContextKey string

const (
    WSUserIDKey WSContextKey = "ws_user_id"
    WSEmailKey  WSContextKey = "ws_email"
)

type WSAuthMiddleware struct {
    jwkSet jwk.Set
}

func NewWSAuthMiddleware(jwksURL string) (*WSAuthMiddleware, error) {
    set, err := jwk.Fetch(context.Background(), jwksURL)
    if err != nil {
        return nil, err
    }
    return &WSAuthMiddleware{jwkSet: set}, nil
}

// Authenticate проверяет JWT токен из query params или header
func (mw *WSAuthMiddleware) Authenticate(next http.HandlerFunc) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        // Извлечь token: сначала query param, потом header
        token := r.URL.Query().Get("token")
        if token == "" {
            token = r.Header.Get("Authorization")
            if token != "" {
                token = strings.TrimPrefix(token, "Bearer ")
            }
        }

        if token == "" {
            http.Error(w, `{"error":{"code":"UNAUTHORIZED","message":"Missing token"}}`, http.StatusUnauthorized)
            return
        }

        // Валидация JWT
        jwtToken, err := jwt.Parse([]byte(token), jwt.WithKeySet(mw.jwkSet))
        if err != nil {
            http.Error(w, `{"error":{"code":"UNAUTHORIZED","message":"Invalid token"}}`, http.StatusUnauthorized)
            return
        }

        // Проверка audience
        if err := jwt.Validate(jwtToken, jwt.WithAudience("realtime-service")); err != nil {
            http.Error(w, `{"error":{"code":"UNAUTHORIZED","message":"Invalid audience"}}`, http.StatusUnauthorized)
            return
        }

        // Извлечь user info
        claims := jwtToken.PrivateClaims()
        ctx := context.WithValue(r.Context(), WSUserIDKey, claims["sub"])
        ctx = context.WithValue(ctx, WSEmailKey, claims["email"])

        // Передать контекст в upgrade
        upgrader := websocket.Upgrader{
            CheckOrigin: func(r *http.Request) bool {
                return true // TODO: настроить CORS
            },
        }

        conn, err := upgrader.Upgrade(w, r.WithContext(ctx), nil)
        if err != nil {
            return
        }

        // Передать conn в handler
        next(conn, r.WithContext(ctx))
    }
}

// ExtractUser извлекает user из WebSocket context
func ExtractUser(ctx context.Context) map[string]interface{} {
    return map[string]interface{}{
        "id":    ctx.Value(WSUserIDKey),
        "email": ctx.Value(WSEmailKey),
    }
}
```

### 2. Обновить WebSocket handler

**Файл:** `apps/realtime/internal/handler/ws_ssh.go`

```go
func (h *Handler) HandleSSH(wsConn *websocket.Conn, r *http.Request) {
    // Извлечь user из context
    user := ExtractUser(r.Context())
    userID := user["id"].(string)
    
    // Первое сообщение — connect с параметрами
    _, msg, err := wsConn.ReadMessage()
    if err != nil {
        return
    }
    
    var connectMsg ConnectMessage
    json.Unmarshal(msg, &connectMsg)
    
    // Проверить что user имеет право подключаться к этому хосту
    // (future: role-based access control)
    
    // Создать сессию с привязкой к user
    session, err := h.sessionHub.CreateSession(
        connectMsg.Host,
        connectMsg.Port,
        connectMsg.User,
        connectMsg.Password,
        userID, // привязка к пользователю
    )
    if err != nil {
        wsConn.WriteJSON(WSMessage{
            Type: "error",
            Payload: map[string]interface{}{
                "message": err.Error(),
            },
        })
        wsConn.Close()
        return
    }
    
    // Запустить proxy bridge
    h.proxyBridge.Start(wsConn, session)
}
```

### 3. Добавить привязку сессии к user

**Файл:** `apps/realtime/internal/session/hub.go`

```go
type Session struct {
    ID        string
    Type      SessionType
    Host      string
    Port      int
    User      string
    Password  string
    UserID    string      // ← новый: привязка к пользователю Keycloak
    Cancel    context.CancelFunc
    Context   context.Context
    CreatedAt int64
}

// GetActiveSessionsByUserID возвращает сессии конкретного пользователя
func (h *Hub) GetActiveSessionsByUserID(userID string) []SessionSummary {
    h.mu.RLock()
    defer h.mu.RUnlock()
    
    var sessions []SessionSummary
    for _, s := range h.sessions {
        if s.UserID == userID {
            sessions = append(sessions, SessionSummary{
                ID:       s.ID,
                Type:     s.Type,
                Host:     s.Host,
                Port:     s.Port,
                User:     s.User,
                UserID:   s.UserID,
                CreatedAt: s.CreatedAt,
            })
        }
    }
    return sessions
}

// CloseAllUserSessions закрывает все сессии пользователя
func (h *Hub) CloseAllUserSessions(userID string) int {
    h.mu.Lock()
    defer h.mu.Unlock()
    
    count := 0
    for id, s := range h.sessions {
        if s.UserID == userID {
            s.Cancel()
            delete(h.sessions, id)
            count++
        }
    }
    return count
}
```

### 4. Добавить endpoint для просмотра своих сессий

**Файл:** `apps/realtime/internal/handler/sessions.go`

```go
// GET /api/sessions — получить активные сессии текущего пользователя
func (h *Handler) ListSessions(w http.ResponseWriter, r *http.Request) {
    user := ExtractUser(r.Context())
    userID := user["id"].(string)
    
    sessions := h.hub.GetActiveSessionsByUserID(userID)
    
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(map[string]interface{}{
        "data": sessions,
        "error": nil,
    })
}

// DELETE /api/sessions/close-all — закрыть все сессии текущего пользователя
func (h *Handler) CloseAllSessions(w http.ResponseWriter, r *http.Request) {
    user := ExtractUser(r.Context())
    userID := user["id"].(string)
    
    count := h.hub.CloseAllUserSessions(userID)
    
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(map[string]interface{}{
        "data": map[string]int{"closed": count},
        "error": nil,
    })
}
```

### 5. Добавить logout endpoint

**Файл:** `apps/realtime/internal/handler/auth.go`

```go
// POST /api/auth/logout — завершить все сессии пользователя
func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
    user := ExtractUser(r.Context())
    userID := user["id"].(string)
    
    count := h.hub.CloseAllUserSessions(userID)
    
    logger.Info("user logout", zap.String("user_id", userID), zap.Int("closed_sessions", count))
    
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(map[string]interface{}{
        "data": map[string]interface{}{
            "message":        "Logged out",
            "closed_sessions": count,
        },
        "error": nil,
    })
}
```

### 6. Настроить CORS для WebSocket

**Файл:** `apps/realtime/internal/handler/health.go`

```go
upgrader := websocket.Upgrader{
    CheckOrigin: func(r *http.Request) bool {
        origin := r.Header.Get("Origin")
        allowedOrigins := []string{
            "http://localhost:3000",
            "https://cli-terminal.example.com",
        }
        
        for _, allowed := range allowedOrigins {
            if origin == allowed {
                return true
            }
        }
        return false
    },
    ReadBufferSize:  4096,
    WriteBufferSize: 4096,
}
```

### 7. Добавить JWT validation в main

**Файл:** `apps/realtime/cmd/server/main.go`

```go
func main() {
    config := config.Load()
    
    // Инициализация JWT middleware
    authMW, err := middleware.NewWSAuthMiddleware(config.OIDC.JWKSURL)
    if err != nil {
        logger.Fatal("failed to create auth middleware", zap.Error(err))
    }
    
    // Protected WebSocket routes
    http.HandleFunc("/ws/ssh", authMW.Authenticate(wsHandler.HandleSSH))
    http.HandleFunc("/ws/vnc", authMW.Authenticate(wsHandler.HandleVNC))
    http.HandleFunc("/ws/rdp", authMW.Authenticate(wsHandler.HandleRDP))
    
    // Protected API routes
    http.HandleFunc("/api/sessions", authMW.Authenticate(sessionsHandler.ListSessions))
    http.HandleFunc("/api/auth/logout", authMW.Authenticate(sessionsHandler.Logout))
    
    // Public health check
    http.HandleFunc("/health", healthHandler.Check)
    
    http.ListenAndServe(":"+config.ServerPort, nil)
}
```

---

## Чек-лист

- [ ] Добавить JWT middleware для WebSocket
- [ ] Извлекать user_id из JWT claims
- [ ] Привязывать сессию к user_id
- [ ] Добавить /api/sessions endpoint (только свои сессии)
- [ ] Добавить /api/auth/logout endpoint
- [ ] Добавить CloseAllUserSessions в Hub
- [ ] Настроить CORS для WebSocket
- [ ] Протестировать: WebSocket без токена → 401
- [ ] Протестировать: WebSocket с токеном → подключается
- [ ] Протестировать: сессии привязаны к user_id
- [ ] Протестировать: logout закрывает все сессии

---

## Технические детали

### Авторизация WebSocket

```
1. Фронтенд подключается: ws://realtime:8081/ws/ssh?token=<jwt>
2. Middleware извлекает token из query param
3. Валидирует JWT (signature, exp, iss, aud)
4. Извлекает user_id из claims["sub"]
5. Создаёт сессию с привязкой к user_id
6. Все операции сессии проверяют ownership
```

### Почему token в query param для WebSocket

WebSocket не позволяет устанавливать произвольные headers при handshake. Поэтому токен передаётся в query param:

```
ws://realtime:8081/ws/ssh?token=eyJhbGc...
```

### Flow подключения

```
┌──────────┐   WebSocket   ┌──────────────────┐
│  Браузер │ ◄──────────► │  Realtime Service │
│          │              │                   │
│  1. Connect     2. Auth check (JWT)         │
│     ?token=...      │                         │
│                    ▼                         │
│              3. Validate JWT                │
│              4. Extract user_id             │
│                    │                         │
│  5. Send connect  │                         │
│     {host, port}  │                         │
│                    ▼                         │
│              6. Create session              │
│                 + userID                    │
│                    │                         │
│  7. Proxy data    │                         │
│     bidirectional │                         │
└──────────┘                              └──────────┘
```

### Безопасность

| Мера | Реализация |
|------|------------|
| JWT validation | Signature + exp + iss + aud |
| Session ownership | Каждая сессия привязана к user_id |
| Isolation | Пользователь видит только свои сессии |
| Logout | Закрытие всех сессий пользователя |
| CORS | Allow-list origin'ов |

### Подводные камни

1. **Token в URL** — query param виден в логах сервера. На продакшене использовать HTTPS.
2. **Long-lived WebSocket** — токен может истечь во время сессии. Реализовать refresh token logic.
3. **Concurrent connections** — один пользователь может иметь несколько WebSocket подключений.
4. **Graceful shutdown** — при перезапуске сервиса все WebSocket соединения разорвутся. Реализовать reconnect logic на фронтенде.

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `apps/realtime/internal/middleware/auth.go` | JWT middleware для WebSocket |
| `apps/realtime/internal/handler/sessions.go` | Sessions API handler |
| `apps/realtime/internal/handler/auth.go` | Logout handler |

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `apps/realtime/internal/session/hub.go` | Добавить UserID в Session |
| `apps/realtime/internal/handler/ws_ssh.go` | Извлечь user из context |
| `apps/realtime/cmd/server/main.go` | Добавить middleware |

---

## Оценка сложности

**Средняя.** Нужно добавить JWT валидацию в WebSocket handshake и привязать сессии к user_id.

## Зависимые задачи

- backend #06 (API Auth OIDC) — использовать тот же JWT middleware

## Зависят от этой задачи

- frontend #10 (Auth Guard) — фронтенд будет передавать токен в WebSocket URL
