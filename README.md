# CLI Terminal

Веб-терминал для подключения к удалённым серверам через SSH, RDP и VNC.

## Возможности

- **SSH Терминал** — полноценный терминал на базе xterm.js
- **RDP/VNC** — удалённый доступ к рабочему столу (в разработке)
- **WebSocket** — двусторонняя связь в реальном времени
- **Кроссплатформенность** — подключение к Linux, macOS, Windows
- **Docker** — простая локальная разработка

## Архитектура

```
┌──────────────┐     WebSocket      ┌──────────────┐     SSH/TCP      ┌──────────────┐
│   React      │ ◄────────────────► │   Backend    │ ◄────────────────► │  Удалённая │
│   + xterm.js │                    │  (Go)        │                    │  Машина    │
│   (Браузер)  │                    │              │                    │              │
└──────────────┘                    └──────────────┘                    └──────────────┘
```

- **Фронтенд:** Next.js 16 + React 19 + xterm.js + Tailwind CSS
- **Бэкенд:** Go, gorilla/websocket, creack/pty, go.uber.org/zap
- **Монорепо:** Turborepo + pnpm workspaces
- **DevOps:** Docker + docker-compose

## Быстрый старт

### Требования

- [Go](https://go.dev/) 1.22+
- [Node.js](https://nodejs.org/) 18+
- [pnpm](https://pnpm.io/) 8+
- [Docker](https://www.docker.com/) (опционально)

### Установка зависимостей

```bash
pnpm install
```

### Запуск локально

```bash
# Запустить бэкенд и фронтенд одновременно
pnpm run dev

# Или по отдельности:
cd apps/backend && pnpm run dev   # Бэкенд на :8080
cd apps/web && pnpm run dev       # Фронтенд на :3000
```

### Docker

```bash
# Собрать и запустить
pnpm run docker:build
pnpm run docker:up

# Посмотреть логи
pnpm run docker:logs

# Остановить
pnpm run docker:down
```

## Структура проекта

```
cli-terminal/
├── apps/
│   ├── backend/          # Go бэкенд
│   │   ├── cmd/server/   # Точка входа
│   │   ├── internal/
│   │   │   ├── config/   # Конфигурация (env vars)
│   │   │   ├── errors/   # Типизированные ошибки
│   │   │   ├── handler/  # WebSocket HTTP handler
│   │   │   ├── logger/   # Структурированное логирование (zap)
│   │   │   └── session/  # Управление сессиями (SSH, RDP)
│   │   ├── Dockerfile
│   │   └── go.mod
│   │
│   └── web/              # Next.js фронтенд
│       ├── src/
│       │   ├── app/      # Next.js App Router
│       │   ├── components/
│       │   │   ├── Terminal.tsx      # xterm.js терминал
│       │   │   └── ConnectionForm.tsx # Форма подключения
│       │   ├── lib/
│       │   │   └── websocket.ts      # WebSocket клиент
│       │   └── types/
│       ├── biome.json    # Биом линтинг/форматирование
│       └── package.json
│
├── package.json          # Корневой package.json
├── turbo.json            # Конфигурация Turborepo
├── pnpm-workspace.yaml   # Конфиг pnpm workspace
├── docker-compose.yml    # Docker сервисы
├── Makefile              # Команды для бэкенда
└── .env.example          # Шаблон переменных окружения
```

## Переменные окружения

Скопируйте `.env.example` в `.env` в каждом приложении и настройте:

```bash
# Бэкенд
SERVER_HOST=0.0.0.0
SERVER_PORT=8080
SSH_DEFAULT_PORT=22
SSH_TIMEOUT=30
LOG_LEVEL=info

# Фронтенд
NEXT_PUBLIC_API_URL=http://localhost:8080
```

## Доступные команды

| Команда | Описание |
|---------|----------|
| `pnpm run dev` | Запустить бэкенд и фронтенд |
| `pnpm run build:all` | Собрать все приложения |
| `pnpm run lint` | Запустить линтинг Biome |
| `pnpm run format` | Отформатировать код Biome |
| `pnpm run docker:build` | Собрать Docker образы |
| `pnpm run docker:up` | Запустить Docker контейнеры |
| `pnpm run docker:down` | Остановить Docker контейнеры |

## API

### WebSocket Endpoint

**URL:** `ws://localhost:8080/ws`

#### Сообщения

**Подключение:**
```json
{
  "type": "connect",
  "payload": {
    "host": "192.168.1.1",
    "port": 22,
    "user": "admin",
    "password": "secret",
    "type": "ssh"
  }
}
```

**Ввод в терминал:**
```json
{
  "type": "input",
  "payload": {
    "data": "ls -la\n"
  }
}
```

**Изменение размера терминала:**
```json
{
  "type": "resize",
  "payload": {
    "cols": 120,
    "rows": 40
  }
}
```

## Дорожная карта

- [x] WebSocket сервер с управлением сессиями
- [x] SSH терминал с PTY
- [x] Фронтенд на Next.js с xterm.js
- [x] UI формы подключения
- [x] Поддержка Docker
- [ ] Реальный SSH клиент (удалённые подключения)
- [ ] RDP/VNC прокси через noVNC
- [ ] История подключений и избранное
- [ ] Горячие клавиши (Ctrl+C, Ctrl+V, Tab)
- [ ] Несколько вкладок терминала
- [ ] Аутентификация и управление пользователями

## Лицензия

MIT
