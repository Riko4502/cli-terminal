# API Layer — Генерация TypeScript клиентов из OpenAPI

## Описание

Создать автоматическую генерацию TypeScript API-клиентов из OpenAPI (Swagger) спецификации бэкенда. Это уберёт дублирование типов, исключит ошибки в ручном написании fetch-запросов и обеспечит синхронизацию типов между бэкендом и фронтендом.

## Приоритет

🟡 **Высокий** — критично для масштабируемости проекта

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Добавить OpenAPI спецификацию на бэкенд

Использовать `swaggo/swag` для автоматической генерации Swagger документации.

**Установить зависимости:**
```bash
cd apps/backend
go install github.com/swaggo/swag/cmd/swag@latest
go get github.com/swaggo/swag
go get github.com/swaggo/gin-swagger
go get github.com/swaggo/files
```

**Добавить аннотации к handler-ам:**

**Файл:** `apps/backend/internal/history/handler.go`

```go
// @Summary Get all connection history
// @Description Get all connection records sorted by last connected
// @Tags history
// @Produce json
// @Success 200 {object} HistoryResponse
// @Router /api/history [get]
func (h *Handler) GetAll(w http.ResponseWriter, r *http.Request) {
    // ...
}

// @Summary Log a new connection
// @Description Log a new connection attempt
// @Tags history
// @Accept json
// @Produce json
// @Param request body LogConnectionRequest true "Connection details"
// @Success 201 {object} ConnectionRecord
// @Router /api/history/log [post]
func (h *Handler) LogConnection(w http.ResponseWriter, r *http.Request) {
    // ...
}

// @Summary Get favorite connections
// @Description Get favorite connection records
// @Tags history
// @Produce json
// @Success 200 {array} ConnectionRecord
// @Router /api/history/favorites [get]
func (h *Handler) GetFavorites(w http.ResponseWriter, r *http.Request) {
    // ...
}

// @Summary Toggle favorite status
// @Description Toggle favorite status for a connection record
// @Tags history
// @Accept json
// @Produce json
// @Param request body ToggleFavoriteRequest true "Record ID"
// @Success 200 {object} ConnectionRecord
// @Router /api/history/toggle-favorite [post]
func (h *Handler) ToggleFavorite(w http.ResponseWriter, r *http.Request) {
    // ...
}

// @Summary Delete a connection record
// @Description Delete a connection record by ID
// @Tags history
// @Accept json
// @Produce json
// @Param request body DeleteRequest true "Record ID"
// @Success 200 {object} map[string]string
// @Router /api/history [delete]
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
    // ...
}
```

**Добавить main.go аннотации:**

**Файл:** `apps/backend/cmd/server/main.go`

```go
// @title CLI Terminal API
// @version 1.0
// @description API for CLI Terminal - SSH/RDP/VNC web terminal
// @host localhost:8080
// @BasePath /
package main
```

**Сгенерировать Swagger docs:**
```bash
cd apps/backend
swag init -g cmd/server/main.go --parseDependency --parseInternal
```

### 2. Добавить CORS middleware

**Файл:** `apps/backend/internal/middleware/cors.go`

```go
package middleware

import "net/http"

func CORS(next http.Handler) http.Handler {
    return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Access-Control-Allow-Origin", "*")
        w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
        
        if r.Method == "OPTIONS" {
            w.WriteHeader(http.StatusOK)
            return
        }
        
        next.ServeHTTP(w, r)
    })
}
```

**Зарегистрировать в main.go:**
```go
router.Use(middleware.CORS)
```

### 3. Настроить генерацию TypeScript клиента

**Файл:** `apps/web/openapi.json` (генерируется из бэкенда)

```bash
# Скачать Swagger JSON из бэкенда
curl http://localhost:8080/swagger/doc.json > apps/web/openapi.json
```

**Или добавить endpoint на бэкенде:**
```go
// swagger is embedded by swaggo
http.Handle("/swagger/", http.StripPrefix("/swagger/", http.FileServer(http.Dir("./docs"))))
```

### 4. Установить openapi-typescript-codegen

```bash
cd apps/web
pnpm add -D openapi-typescript-codegen
```

**Файл:** `apps/web/package.json`

```json
{
  "scripts": {
    "generate:api": "openapi-ts"
  }
}
```

**Файл:** `apps/web/openapi-ts.config.ts`

```typescript
import { generate } from 'openapi-typescript-codegen';

generate({
  input: 'http://localhost:8080/swagger/doc.json',
  output: 'src/lib/api/generated',
  client: 'axios',
  generateReact: false,
  extractRequestParams: true,
  extractResponseFormat: true,
  types: {
    // Кастомные типы если нужны
  },
});
```

### 5. Создать обёртку над API

**Файл:** `apps/web/src/lib/api/client.ts`

```typescript
import { createApiClient } from './generated';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export const apiClient = createApiClient({
  baseURL: `${API_BASE}/api`,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Добавить interceptor для авторизации
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Токен истёк — перенаправить на логин
      localStorage.removeItem('auth_token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);
```

---

## Чек-лист

- [ ] Добавить swaggo/swag на бэкенд
- [ ] Добавить аннотации ко всем API handler-ам
- [ ] Сгенерировать Swagger JSON
- [ ] Добавить CORS middleware
- [ ] Установить openapi-typescript-codegen на фронтенд
- [ ] Настроить openapi-ts.config.ts
- [ ] Запустить генерацию TypeScript клиентов
- [ ] Создать API client обёртку с interceptors
- [ ] Заменить ручной fetch на сгенерированные клиенты
- [ ] Добавить команду `pnpm generate:api` в package.json
- [ ] Настроить CI для генерации API

---

## Технические детали

### Инструменты

- **swaggo/swag** — генерация Swagger 2.0 из Go кода
- **openapi-typescript-codegen** — генерация TypeScript клиентов из OpenAPI JSON
- **axios** — HTTP клиент для TypeScript клиентов
- **@tanstack/react-query** — управление серверным состоянием

### Структура сгенерированного кода

```
src/lib/api/generated/
├── client.ts          # Axios instance
├── index.ts           # Экспорты
├── models/            # TypeScript типы
│   ├── ConnectionRecord.ts
│   ├── HistoryResponse.ts
│   └── ...
└── services/          # API методы
    ├── HistoryService.ts
    ├── AuthService.ts
    └── ...
```

### Workflow

```
1. Разработчик меняет Go handler
2. Запускает swag init (или CI делает это автоматически)
3. Swagger JSON обновляется
4. Запускается pnpm generate:api
5. TypeScript клиенты перегенерируются
6. Фронтенд использует новые типы и методы
```

### Подводные камни

1. **Swagger аннотации** — нужно не забыть добавить аннотации к новым endpoint-ам
2. **OpenAPI 2.0 vs 3.0** — swaggo генерирует OpenAPI 2.0 (Swagger), openapi-typescript-codegen поддерживает оба
3. **WebSocket** — OpenAPI не поддерживает WebSocket, для WebSocket нужно писать вручную
4. **CORS** — нужно настроить на бэкенде, иначе фронтенд не сможет делать запросы

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `apps/backend/internal/middleware/cors.go` | CORS middleware |
| `apps/web/openapi-ts.config.ts` | Конфиг генерации |
| `apps/web/src/lib/api/client.ts` | API client обёртка |

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `apps/backend/cmd/server/main.go` | Добавить Swagger аннотации |
| `apps/backend/internal/history/handler.go` | Добавить Swagger аннотации |
| `apps/web/package.json` | Добавить `generate:api` скрипт |
| `apps/web/src/lib/connection-history.ts` | Заменить на сгенерированный API |

---

## Оценка сложности

**Средняя.** Нужно разобраться со swaggo и openapi-typescript-codegen, настроить pipeline.

## Зависимые задачи

- Нет

## Зависят от этой задачи

- frontend #5 (Connection History UI) — использовать сгенерированные клиенты
- frontend #09 (State Manager) — API hooks будут использовать сгенерированные клиенты
