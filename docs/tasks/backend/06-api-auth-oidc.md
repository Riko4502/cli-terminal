# API Layer — OIDC авторизация через Keycloak

## Описание

Добавить JWT валидацию и OIDC авторизацию в API Layer. API Layer будет проверять JWT токены от Keycloak, извлекать user info из claims и защищать endpoints.

## Приоритет

🔴 **Критический** — без авторизации API не безопасно

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Развернуть Keycloak

**Файл:** `docker-compose.yml` (добавить сервис)

```yaml
services:
  keycloak:
    image: quay.io/keycloak/keycloak:25.0
    ports:
      - "8083:8080"
    environment:
      KEYCLOAK_ADMIN: admin
      KEYCLOAK_ADMIN_PASSWORD: admin
      KC_HOSTNAME: localhost
      KC_HOSTNAME_STRICT: "false"
      KC_HTTP_RELATIVE_PATH: /auth
    command: start-dev
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8080/auth/health"]
      interval: 10s
      timeout: 5s
      retries: 3
```

**Первичная настройка через UI:**
1. Открыть `http://localhost:8083/auth/admin/`
2. Логин: `admin` / `admin`
3. Создать Realm: `cli-terminal`
4. Создать Client: `api-layer`
   - Client type: `confidential`
   - Authentication flow: `Standard flow`
   - Valid redirect URIs: `http://localhost:3000/auth/callback`
   - Valid post logout redirect URIs: `http://localhost:3000/`
   - Web origins: `http://localhost:3000`
5. Создать пользователя: `admin` / пароль
6. Перейти в Client → `api-layer` → Credentials → скопировать `client secret`

### 2. Добавить зависимости на Go

```bash
cd apps/api
go get github.com/form3tech-oss/jwt-go
go get github.com/lestrrat-go/jwx/v2/jwk
go get github.com/lestrrat-go/jwx/v2/jwt
```

### 3. Создать конфигурацию OIDC

**Файл:** `apps/api/internal/config/config.go`

```go
package config

type OIDCConfig struct {
    Enabled        bool   `env:"OIDC_ENABLED,default=true"`
    IssuerURL      string `env:"OIDC_ISSUER_URL,default=http://localhost:8083/auth/realms/cli-terminal"`
    ClientID       string `env:"OIDC_CLIENT_ID,default=api-layer"`
    ClientSecret   string `env:"OIDC_CLIENT_SECRET"`
    Audience       string `env:"OIDC_AUDIENCE,default=api-layer"`
    JWKSURL        string `env:"OIDC_JWKS_URL,default=http://localhost:8083/auth/realms/cli-terminal/protocol/openid-connect/certs"`
}
```

### 4. Создать JWT middleware

**Файл:** `apps/api/internal/middleware/auth.go`

```go
package middleware

import (
    "context"
    "net/http"
    "strings"

    "github.com/lestrrat-go/jwx/v2/jwk"
    "github.com/lestrrat-go/jwx/v2/jwt"
    "github.com/lestrrat-go/jwx/v2/jwt/openid"
)

type contextKey string

const (
    UserIDKey contextKey = "user_id"
    EmailKey  contextKey = "email"
    RolesKey  contextKey = "roles"
)

type AuthMiddleware struct {
    jwkSet jwk.Set
}

func NewAuthMiddleware(jwksURL string) (*AuthMiddleware, error) {
    set, err := jwk.Fetch(context.Background(), jwksURL)
    if err != nil {
        return nil, err
    }
    return &AuthMiddleware{jwkSet: set}, nil
}

func (am *AuthMiddleware) Validate(next http.Handler) http.Handler {
    return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        // Извлечь token из Authorization header
        authHeader := r.Header.Get("Authorization")
        if authHeader == "" {
            http.Error(w, `{"error":{"code":"UNAUTHORIZED","message":"Missing authorization header"}}`, http.StatusUnauthorized)
            return
        }

        parts := strings.Split(authHeader, " ")
        if len(parts) != 2 || parts[0] != "Bearer" {
            http.Error(w, `{"error":{"code":"UNAUTHORIZED","message":"Invalid authorization format"}}`, http.StatusUnauthorized)
            return
        }

        tokenString := parts[1]

        // Парсить и валидировать JWT
        token, err := jwt.Parse([]byte(tokenString), jwt.WithKeySet(am.jwkSet))
        if err != nil {
            http.Error(w, `{"error":{"code":"UNAUTHORIZED","message":"Invalid token"}}`, http.StatusUnauthorized)
            return
        }

        // Проверить audience
        if err := jwt.Validate(token, jwt.WithAudience(am.audience)); err != nil {
            http.Error(w, `{"error":{"code":"UNAUTHORIZED","message":"Invalid audience"}}`, http.StatusUnauthorized)
            return
        }

        // Извлечь user info из claims
        claims := token.PrivateClaims()
        ctx := context.WithValue(r.Context(), UserIDKey, claims["sub"])
        ctx = context.WithValue(ctx, EmailKey, claims["email"])
        ctx = context.WithValue(ctx, RolesKey, claims["roles"])

        next.ServeHTTP(w, r.WithContext(ctx))
    })
}

// ExtractUser извлекает user из context
func ExtractUser(ctx context.Context) map[string]interface{} {
    return map[string]interface{}{
        "id":    ctx.Value(UserIDKey),
        "email": ctx.Value(EmailKey),
        "roles": ctx.Value(RolesKey),
    }
}
```

### 5. Зарегистрировать middleware в server

**Файл:** `apps/api/internal/server/server.go`

```go
func (s *Server) setupRoutes() {
    // Public endpoints (без auth)
    s.router.HandleFunc("/health", s.healthHandler).Methods("GET")
    s.router.HandleFunc("/ready", s.readyHandler).Methods("GET")

    // Protected endpoints (с auth)
    authMW, err := middleware.NewAuthMiddleware(s.config.OIDC.JWKSURL)
    if err != nil {
        logger.Fatal("failed to create auth middleware", zap.Error(err))
    }

    protected := s.router.PathPrefix("/api/v1").Subrouter()
    protected.Use(authMW.Validate)

    protected.HandleFunc("/history", s.historyHandler.GetAll).Methods("GET")
    protected.HandleFunc("/history/log", s.historyHandler.Log).Methods("POST")
    protected.HandleFunc("/history/favorites", s.historyHandler.GetFavorites).Methods("GET")
    protected.HandleFunc("/history/{id}/toggle-favorite", s.historyHandler.ToggleFavorite).Methods("POST")
    protected.HandleFunc("/history/{id}", s.historyHandler.Delete).Methods("DELETE")
    protected.HandleFunc("/sessions", s.sessionHandler.List).Methods("GET")
    protected.HandleFunc("/sessions/{id}/logs", s.sessionHandler.GetLogs).Methods("GET")
}
```

### 6. Добавить user info endpoint

**Файл:** `apps/api/internal/handler/auth.go`

```go
// GET /api/v1/auth/me — получить текущего пользователя
func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
    user := middleware.ExtractUser(r.Context())
    
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(map[string]interface{}{
        "data": user,
        "error": nil,
    })
}
```

### 7. Добавить Docker Compose для Keycloak

**Файл:** `docker-compose.yml`

```yaml
services:
  keycloak:
    image: quay.io/keycloak/keycloak:25.0
    ports:
      - "8083:8080"
    environment:
      KEYCLOAK_ADMIN: admin
      KEYCLOAK_ADMIN_PASSWORD: admin
      KC_HOSTNAME: localhost
      KC_HOSTNAME_STRICT: "false"
      KC_HTTP_RELATIVE_PATH: /auth
    command: start-dev
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8080/auth/health"]
      interval: 10s
      timeout: 5s
      retries: 3
    volumes:
      - keycloak-data:/opt/keycloak/data
    restart: unless-stopped

volumes:
  keycloak-data:
```

### 8. Добавить скрипт для проверки подключения

**Файл:** `scripts/test-auth.sh`

```bash
#!/bin/bash

# Проверка Keycloak health
echo "Checking Keycloak health..."
curl -f http://localhost:8083/auth/health || echo "Keycloak is not running"

# Проверка JWKS endpoint
echo "Checking JWKS endpoint..."
curl -s http://localhost:8083/auth/realms/cli-terminal/protocol/openid-connect/certs | jq .

# Проверка API без токена (должно быть 401)
echo "Checking API without token (expect 401)..."
curl -s -o /dev/null -w "%{http_code}" http://localhost:8082/api/v1/history

# Проверка API с токеном (должно быть 200)
echo "Checking API with token (expect 200)..."
TOKEN=$(curl -s -X POST http://localhost:8083/auth/realms/cli-terminal/protocol/openid-connect/token \
  -d "grant_type=password" \
  -d "client_id=api-layer" \
  -d "username=admin" \
  -d "password=admin" \
  | jq -r .access_token)

curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8082/api/v1/history | jq .
```

---

## Чек-лист

- [ ] Добавить Keycloak в docker-compose.yml
- [ ] Добавить зависимости JWT в go.mod
- [ ] Создать OIDCConfig для конфигурации
- [ ] Создать JWT middleware с валидацией
- [ ] Извлекать user info из JWT claims
- [ ] Зарегистрировать middleware в server
- [ ] Добавить /api/v1/auth/me endpoint
- [ ] Настроить Keycloak через UI (realm, client, user)
- [ ] Протестировать: запрос без токена → 401
- [ ] Протестировать: запрос с токеном → 200
- [ ] Протестировать: истёкший токен → 401
- [ ] Написать unit-тесты для middleware

---

## Технические детали

### JWT структура от Keycloak

```json
{
  "sub": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "email": "admin@example.com",
  "email_verified": true,
  "preferred_username": "admin",
  "roles": ["user", "admin"],
  "iss": "http://localhost:8083/auth/realms/cli-terminal",
  "aud": "api-layer",
  "exp": 1703123456,
  "iat": 1703120000,
  "jti": "abc123"
}
```

### Валидация JWT

1. **Signature** — проверить с помощью JWKS (public key из Keycloak)
2. **Expiration** — `exp > now`
3. **Issuer** — `iss == config.IssuerURL`
4. **Audience** — `aud == config.Audience`

### Flow

```
1. API получает запрос с Authorization: Bearer <token>
2. Middleware извлекает token
3. Загружает public keys из JWKS endpoint Keycloak
4. Валидирует signature, exp, iss, aud
5. Извлекает claims (sub, email, roles)
6. Добавляет user info в context
7. Передаёт request handler'у
```

### Безопасность

| Мера | Реализация |
|------|------------|
| JWKS caching | Кэшировать keys, обновлять при rotate |
| Token expiry | Строгая проверка `exp` |
| Audience | Строгая проверка `aud` |
| Issuer | Строгая проверка `iss` |
| HTTPS | Production: только HTTPS для всех endpoints |
| Key rotation | JWKS автоматически обновляется |

### Подводные камни

1. **Clock skew** — Keycloak и API могут иметь разное время. Настроить NTP синхронизацию.
2. **JWKS refresh** — Keys могут ротироваться. Кэшировать с TTL 1 час.
3. **Realm name** — URL realm содержит имя realm. При смене realm — меняется URL.
4. **Client secret** — не коммитить в git. Использовать env vars.

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `apps/api/internal/middleware/auth.go` | JWT middleware |
| `apps/api/internal/handler/auth.go` | Auth handlers (me) |
| `scripts/test-auth.sh` | Скрипт тестирования |

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `docker-compose.yml` | Добавить Keycloak сервис |
| `apps/api/internal/config/config.go` | Добавить OIDCConfig |
| `apps/api/internal/server/server.go` | Добавить middleware |
| `apps/api/go.mod` | Добавить JWT зависимости |

---

## Оценка сложности

**Средняя.** Нужно разобраться с JWT валидацией и JWKS. Библиотека `lestrrat-go/jwx` хорошо документирована.

## Зависимые задачи

- Нет (но нужен развёрнутый Keycloak)

## Зависят от этой задачи

- backend #07 (Realtime Auth) — JWT валидация в Realtime сервисе
- frontend #09 (OIDC Flow) — фронтенд будет использовать этот API
