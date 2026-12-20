# Go Backend

Бэкенд-сервер для веб-терминала. Обрабатывает WebSocket-подключения и управляет сессиями SSH, RDP, VNC.

## Стек технологий

- **Go 1.22** — язык программирования
- **gorilla/websocket** — WebSocket сервер
- **creack/pty** — PTY для терминальных сессий
- **go.uber.org/zap** — структурированное логирование

## Архитектура

```
apps/backend/
├── cmd/server/
│   └── main.go               # Точка входа, запуск сервера
├── internal/
│   ├── config/
│   │   └── config.go         # Загрузка и валидация конфигурации
│   ├── errors/
│   │   └── app_errors.go     # Типизированные ошибки
│   ├── handler/
│   │   └── websocket.go      # WebSocket HTTP handler
│   ├── logger/
│   │   └── logger.go         # Structured logging (zap)
│   └── session/
│       ├── hub.go            # Управление активными сессиями
│       ├── ssh.go            # SSH сессия с PTY
│       └── rdp.go            # RDP/VNC прокси
├── Dockerfile                # Сборка Docker образа
├── go.mod
└── package.json              # Для Turborepo
```

## Пакеты

### config

Загрузка конфигурации из переменных окружения с валидацией:

```go
cfg, err := config.Load()
// cfg.Server.Host, cfg.Server.Port
// cfg.SSH.DefaultPort, cfg.SSH.Timeout
```

**Переменные:**

| Переменная | По умолчанию | Описание |
|------------|--------------|----------|
| `SERVER_HOST` | `0.0.0.0` | Адрес сервера |
| `SERVER_PORT` | `8080` | Порт сервера |
| `SSH_DEFAULT_PORT` | `22` | Порт SSH по умолчанию |
| `SSH_TIMEOUT` | `30` | Таймаут подключения (сек) |
| `LOG_LEVEL` | `info` | Уровень логирования |

### errors

Типизированные ошибки с кодами:

```go
// Ошибки подключения
errors.ConnectionError("192.168.1.1", err)
errors.AuthError("192.168.1.1", err)

// Ошибки сессии
errors.SessionError("sess_123", err)

// Ошибки WebSocket
errors.WebSocketError("read", err)
```

### logger

Структурированное логирование через zap:

```go
// Стандартный логгер
logger.GetLogger().Info("message", zap.String("key", "value"))

// Простой логгер
logger.GetSugared().Infow("message", "key", "value")
```

### session

Управление активными сессиями удалённых подключений.

**Hub** — центральный менеджер сессий:

```go
hub := session.NewHub()

// Создание сессии
s, err := hub.CreateSession(ctx, session.SessionTypeSSH, "host", 22, "user")

// Получение сессии
s, exists := hub.GetSession("sess_123")

// Закрытие сессии
hub.CloseSession("sess_123")

// Закрытие всех сессий
hub.CloseAll()
```

**SSHSession** — сессия SSH с PTY:

```go
ss, err := session.NewSSHSession(s)
ss.Write([]byte("ls -la\n"))
ss.Close()
```

### handler

WebSocket обработчик:

```go
wsHandler := handler.NewWebSocketHandler(hub)
mux.HandleFunc("/ws", wsHandler.HandleWebSocket)
```

**Поддерживаемые сообщения:**

| Тип | Описание |
|-----|----------|
| `connect` | Создание подключения к серверу |
| `input` | Ввод данных в терминал |
| `resize` | Изменение размера терминала |
| `disconnect` | Закрытие подключения |

## Запуск

### Локально

```bash
cd apps/backend
go run ./cmd/server
```

### Docker

```bash
docker build -t cli-terminal-backend ./apps/backend
docker run -p 8080:8080 cli-terminal-backend
```

### Через Makefile

```bash
make build    # Сборка
make run      # Запуск
make test     # Тесты
make clean    # Очистка
```

## API

### WebSocket

**Endpoint:** `ws://localhost:8080/ws`

**Пример подключения:**

```javascript
const ws = new WebSocket('ws://localhost:8080/ws');

ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  console.log(msg.type, msg.payload);
};

// Отправка подключения
ws.send(JSON.stringify({
  type: 'connect',
  payload: {
    host: '192.168.1.1',
    port: 22,
    user: 'admin',
    password: 'secret',
    type: 'ssh'
  }
}));
```

### Health Check

**GET** `http://localhost:8080/health`

Возвращает `200 OK` с телом `OK`.

## Зависимости

### Основные
- `github.com/gorilla/websocket` — WebSocket
- `github.com/creack/pty` — PTY
- `go.uber.org/zap` — Логирование

## Планы

- [x] WebSocket сервер
- [x] Управление сессиями
- [x] SSH с PTY
- [x] RDP/VNC заглушка
- [x] Структурированное логирование
- [x] Типизированные ошибки
- [x] Docker
- [ ] Реальный SSH клиент (удалённые серверы)
- [ ] RDP/VNC прокси через noVNC
- [ ] Аутентификация пользователей
- [ ] Мониторинг сессий (метрики)
- [ ] Тесты
