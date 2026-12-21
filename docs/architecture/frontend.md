# Архитектура фронтенда (Web)

## Описание

Web Frontend — это SPA-приложение на Next.js, которое предоставляет веб-терминал (SSH) и удалённый рабочий стол (RDP/VNC). Работает в браузере, общается с бэкендом через WebSocket и REST API.

## Стек технологий

| Компонент | Технология | Обоснование |
|-----------|------------|-------------|
| Фреймворк | Next.js 16 (App Router) | SSR/CSR, роутинг, API routes, экосистема |
| Язык | TypeScript 5+ | Типизация, безопасность рефакторинга |
| UI-библиотека | Tailwind CSS 4 | Utility-first CSS, кастомизация |
| Терминал | `@xterm/xterm` + addons | Стандарт для веб-терминалов |
| WebSocket | Native `WebSocket` API | Минимум зависимостей, нативная поддержка |
| State management | React hooks + Context | Простой стек, без лишних абстракций |
| Линтинг | Biome | Быстрый линтинг + форматирование |
| Сборка | Vite (через Next.js) | Оптимизированная сборка |

## Структура проекта

```
apps/web/
├── src/
│   ├── app/
│   │   ├── layout.tsx             # Корневой layout, глобальные стили
│   │   ├── page.tsx               # Главная страница (Single Page)
│   │   ├── globals.css            # Global CSS (Tailwind imports, кастомные стили)
│   │   └── providers.tsx          # Context providers
│   │
│   ├── components/
│   │   ├── Terminal.tsx           # xterm.js терминал
│   │   ├── ConnectionForm.tsx     # Форма подключения (host, port, user, password)
│   │   ├── RDPViewer.tsx          # RDP/VNC viewer (iframe с noVNC)
│   │   ├── TabBar.tsx             # UI вкладок терминала
│   │   ├── HotkeyHints.tsx        # Подсказки горячих клавиш
│   │   ├── HotkeyModal.tsx        # Модалка со списком горячих клавиш
│   │   └── ConnectionStatus.tsx   # Индикатор статуса подключения
│   │
│   ├── hooks/
│   │   ├── useTabs.ts             # Менеджер состояния вкладок
│   │   ├── useWebSocket.ts        # WebSocket хук (подключение, отправка)
│   │   └── useTerminal.ts         # Хук инициализации xterm.js
│   │
│   ├── lib/
│   │   ├── websocket.ts           # WebSocket клиент (протокол сообщений)
│   │   ├── websocket-manager.ts   # Пул WebSocket-подключений (multi-tab)
│   │   ├── clipboard.ts           # Обмен буфером обмена
│   │   └── tab-storage.ts         # localStorage для вкладок
│   │
│   ├── types/
│   │   ├── websocket.ts           # Типы WebSocket сообщений
│   │   ├── connection.ts          # Типы подключения
│   │   └── terminal.ts            # Типы терминала
│   │
│   └── utils/
│       ├── format.ts              # Утилиты форматирования
│       └── validators.ts          # Валидация форм
│
├── public/
│   └── fonts/                     # Кастомные шрифты (JetBrains Mono и др.)
│
├── biome.json                     # Biome конфиг
├── next.config.ts                 # Next.js конфиг
├── package.json
└── tsconfig.json
```

## Архитектурные подходы

### 1. Управление состоянием

**Подход:** React hooks + Context API. Без Redux/Zustand — достаточно для текущего масштаба.

```
App (Provider)
├── TabContext (useTabs)
│   ├── tabs: TabInfo[]
│   ├── activeTabId: string | null
│   ├── createTab()
│   ├── closeTab()
│   └── activateTab()
│
├── ConnectionContext
│   ├── connections: Map<tabId, WebSocketClient>
│   ├── connect()
│   └── disconnect()
│
└── SettingsContext (future)
    ├── fontSize
    ├── theme
    └── hotkeys
```

### 2. WebSocket клиент

**Подход:** Singleton-менеджер с поддержкой мульти-сессий. Один экземпляр на всё приложение.

```typescript
// websocket-manager.ts
class WebSocketManager {
  private clients = new Map<string, WebSocketClient>();
  private url: string;

  // Подключить вкладку
  connect(tabId: string, params: ConnectionParams): WebSocketClient;
  
  // Отключить вкладку
  disconnect(tabId: string);
  
  // Отправить данные во вкладку
  send(tabId: string, message: WebSocketMessage);
  
  // Отключить всё
  disconnectAll();
}
```

**Каждая вкладка** имеет независимое WebSocket-подключение к бэкенду.

### 3. Терминал (xterm.js)

**Подход:** Инкапсуляция в React-компонент с ref. Инициализация в `useEffect`, cleanup в `useLayoutEffect`.

```typescript
// Terminal.tsx
interface TerminalProps {
  tabId: string;
  host: string;
  port: number;
  user: string;
  password: string;
  type: 'ssh' | 'vnc' | 'rdp';
  onDisconnect: () => void;
}

// Жизненный цикл:
// 1. mount → new Terminal() → open(container) → load addons → connect WS
// 2. resize → send resize message → update fit addon
// 3. input → send to WS → backend → SSH server
// 4. output ← receive from WS ← backend ← SSH server
// 5. unmount → disconnect WS → terminal.dispose()
```

**Addons:**
| Addon | Назначение |
|-------|------------|
| `@xterm/addon-fit` | Авто-ресайз под контейнер |
| `@xterm/addon-webgl` | GPU-ускоренный рендеринг |
| `@xterm/addon-clipboard` | Копирование/вставка |
| `@xterm/addon-search` | Поиск в терминале (future) |

### 4. Горячие клавиши

**Подход:** Глобальный обработчик через `terminal.onKey()` + `attachCustomKeyEventHandler()`.

| Комбинация | Действие | Примечание |
|------------|----------|------------|
| `Ctrl+Shift+V` | Вставить из буфера | Стандарт Linux |
| `Ctrl+V` | Вставить из буфера | Стандарт Windows |
| `Ctrl+Shift+C` | Копировать выделение | |
| `Ctrl+C` | SIGINT (`\x03`) | Не копировать! |
| `Ctrl+L` | Очистить экран | |
| `Ctrl+D` | EOF (`\x04`) | Закрыть shell |
| `Ctrl+Z` | Suspend (`\x1a`) | |
| `Tab` | Табуляция (`\t`) | |
| `Ctrl+Shift+K` | Очистить терминал | |

**macOS адаптация:**
| Комбинация | Действие |
|------------|----------|
| `Cmd+Shift+V` | Вставить |
| `Cmd+Shift+C` | Копировать |
| `Cmd+C` | SIGINT (тот же как копировать в других apps) |

### 5. Multi-tab архитектура

**Подход:** Каждая вкладка — независимая сессия с собственным WebSocket.

```
Browser Tab
├── TabBar
│   ├── Tab 1 (SSH, active)
│   ├── Tab 2 (VNC)
│   └── Tab N (RDP)
│
├── WebSocketManager
│   ├── Client for Tab 1 → ws://backend:8080/ws
│   ├── Client for Tab 2 → ws://backend:8080/ws
│   └── Client for Tab N → ws://backend:8080/ws
│
└── Active View
    └── Terminal/RDPViewer (только активная вкладка рендерится)
```

**Лимиты:**
- Максимум 10-15 вкладок (конфигурируемо)
- Рендерится только активная вкладка (остальные `display: none`)
- WebSocket-клиенты уничтожаются при закрытии вкладки

### 6. RDP/VNC Viewer

**Подход:** iframe с noVNC, загружаемым с бэкенда.

```
┌─────────────────────────────────────┐
│           RDPViewer                 │
│  ┌─────────────────────────────┐    │
│  │  Header (status + disconnect)│   │
│  ├─────────────────────────────┤    │
│  │                             │    │
│  │   iframe (noVNC)            │    │
│  │   src: /vnc.html?session=.. │    │
│  │                             │    │
│  └─────────────────────────────┘    │
└─────────────────────────────────────┘
```

> **Безопасность:** Пароль не передаётся в URL iframe. Бэкенд хранит пароль и подключается сам.

## Протокол WebSocket сообщений

### Клиент → Бэкенд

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

**Ввод:**
```json
{ "type": "input", "payload": { "data": "ls -la\n" } }
```

**Resize:**
```json
{ "type": "resize", "payload": { "cols": 120, "rows": 40 } }
```

### Бэкенд → Клиент

**Вывод терминала (BinaryMessage):**
```
[UTF-8 байты: "user@server:~$ "]
```

**Управляющие сообщения (TextMessage):**
```json
{ "type": "connected", "payload": { "sessionId": "sess_1_1703123456" } }
{ "type": "error", "payload": { "message": "Connection refused" } }
{ "type": "disconnected", "payload": { "reason": "server_closed" } }
```

## Состояния UI

### ConnectionForm
| Состояние | Описание |
|-----------|----------|
| `idle` | Форма заполнена, готова к отправке |
| `submitting` | Отправка подключения |
| `error` | Ошибка валидации/подключения |

### Terminal
| Состояние | Описание |
|-----------|----------|
| `disconnected` | Не подключено |
| `connecting` | Инициализация WebSocket |
| `connected` | Активное подключение |
| `error` | Ошибка подключения |
| `reconnecting` | Попытка переподключения |

### Tab
| Состояние | Описание |
|-----------|----------|
| `idle` | Вкладка активна, но нет подключения |
| `connecting` | Инициализация |
| `active` | Активное подключение |
| `closed` | Закрыта (не рендерится) |

## Обработка ошибок

**Подход:** Уровневая обработка с пользовательскими уведомлениями.

```
┌─────────────────────────────────────┐
│           UI Layer                  │
│  ┌───────────────────────────────┐  │
│  │  Toast notifications          │  │  ← Пользователь видит
│  │  (react-hot-toast)            │  │
│  └───────────────────────────────┘  │
├─────────────────────────────────────┤
│           Hook Layer                │
│  ┌───────────────────────────────┐  │
│  │  useWebSocket errors          │  │  ← Логирование
│  │  reconnect logic              │  │
│  └───────────────────────────────┘  │
├─────────────────────────────────────┤
│           Network Layer             │
│  ┌───────────────────────────────┐  │
│  │  WebSocket.onerror            │  │  ← Raw error
│  │  WebSocket.onclose            │  │
│  └───────────────────────────────┘  │
└─────────────────────────────────────┘
```

## Производительность

| Метрика | Цель | Механизм |
|---------|------|----------|
| Время отклика клавиши | < 50ms | WebSocket binary + WebGL rendering |
| FPS терминала | 60 FPS | WebGL addon |
| Память на вкладку | < 50MB | Dispose при закрытии |
| Время монтирования | < 200ms | Code splitting, lazy loading |

### Оптимизации

1. **WebGL рендеринг** — `@xterm/addon-webgl` для GPU-ускорения
2. **Lazy loading** — RDPViewer и TabBar загружаются по требованию
3. **Virtual scrolling** — xterm.js internally (только видимые строки)
4. **Debounced resize** — resize события не отправляются каждый пиксель
5. **Batched input** — быстрые нажатия группируются в один пакет

## Адаптивность

| Breakpoint | Поведение |
|------------|-----------|
| `< 640px` (mobile) | Hint "используйте десктоп", уменьшенный шрифт |
| `640-1024px` (tablet) | Полноценный терминал, компактный TabBar |
| `> 1024px` (desktop) | Полная функциональность |

## Тестирование

| Уровень | Инструмент | Что тестируем |
|---------|------------|---------------|
| Unit | Vitest + Testing Library | Хуки (useTabs, useWebSocket), утилиты |
| Component | Testing Library | Terminal, ConnectionForm, TabBar |
| E2E | Playwright | Полный цикл: connect → input → disconnect |

## Docker

### Dockerfile

Multi-stage build для минимизации размера образа:

| Stage | Base | Purpose |
|-------|------|---------|
| `deps` | `node:22-alpine` | Установка зависимостей pnpm |
| `builder` | `node:22-alpine` | Сборка Next.js |
| `runner` | `node:22-alpine` | Production, standalone output |

**Требования:**
- `next.config.ts`: `output: 'standalone'`
- pnpm workspace: `pnpm-workspace.yaml`

**Размер образа:**
- ~150MB (node:22-alpine + standalone output)

### Образ

| Параметр | Значение |
|----------|----------|
| Registry | `ghcr.io/<repo>/web` |
| Теги | `1.0.0`, `latest` |
| Размер | ~150MB |
| Порт | 3000 |
| User | `nextjs` (non-root) |

Подробности: [docs/deployment.md](../deployment.md)

## Зависимости между сервисами

```
┌──────────────────────────────────────────────┐
│                 Браузер                       │
│                                               │
│  ┌─────────────────────────────────────────┐ │
│  │           Web Frontend                   │ │
│  │  ┌─────────┐  ┌─────────┐  ┌─────────┐ │ │
│  │  │Terminal │  │RDPViewer│  │ TabBar  │ │ │
│  │  └────┬────┘  └────┬────┘  └─────────┘ │ │
│  │       │             │                    │ │
│  │  ┌────▼─────────────▼──────────────┐    │ │
│  │  │     WebSocketManager            │    │ │
│  │  └────┬────────────────┬────────────┘    │ │
│  │       │                │                 │ │
│  │  ┌────▼────┐    ┌──────▼──────┐         │ │
│  │  │  WS     │    │   REST      │         │ │
│  │  │ (real- │    │  (api-      │         │ │
│  │  │  time) │    │  layer)     │         │ │
│  │  └────────┘    └─────────────┘         │ │
│  └─────────────────────────────────────────┘ │
└──────────────┬───────────────────┬───────────┘
               │ WebSocket         │ HTTP
       ┌───────▼───────┐   ┌───────▼───────┐
       │   Realtime    │   │   API Layer   │
       │   Service     │   │               │
       └───────────────┘   └───────────────┘
```
