# Веб-терминал (Frontend)

Веб-интерфейс для подключения к удалённым серверам через SSH, RDP и VNC.

## Стек технологий

- **Next.js 16** — фреймворк React с App Router
- **React 19** — UI библиотека
- **xterm.js** — компонент терминала в браузере
- **Tailwind CSS 4** — стилизация
- **Biome** — линтинг и форматирование
- **Husky** — git hooks

## Структура

```
apps/web/
├── src/
│   ├── app/
│   │   ├── page.tsx          # Главная страница
│   │   ├── layout.tsx        # Корневой layout
│   │   └── globals.css       # Глобальные стили
│   ├── components/
│   │   ├── Terminal.tsx      # xterm.js терминал
│   │   └── ConnectionForm.tsx # Форма подключения
│   ├── lib/
│   │   └── websocket.ts      # WebSocket клиент
│   └── types/
│       └── index.ts          # TypeScript типы
├── biome.json                # Настройки Biome
├── .husky/                   # Git hooks
└── package.json
```

## Компоненты

### Terminal

xterm.js терминал с тёмной темой и поддержкой WebGL:

```tsx
import { Terminal } from "@/components/Terminal";

<Terminal
  onInput={(data) => ws.sendInput(data)}
  onResize={(cols, rows) => ws.sendResize(cols, rows)}
/>;
```

### ConnectionForm

Форма подключения к серверу:

```tsx
import { ConnectionForm } from "@/components/ConnectionForm";

<ConnectionForm onConnect={(params) => handleConnect(params)} loading={isLoading} />;
```

### WebSocket клиент

Клиент для связи с бэкендом:

```tsx
import { TerminalWebSocket } from "@/lib/websocket";

const ws = new TerminalWebSocket();
await ws.connect((type, payload) => console.log(type, payload));
ws.connectToServer({ host, port, user, password, type });
```

## Скрипты

| Команда           | Описание                            |
| ----------------- | ----------------------------------- |
| `pnpm run dev`    | Запуск dev-сервера (localhost:3000) |
| `pnpm run build`  | Сборка для продакшена               |
| `pnpm run lint`   | Линтинг через Biome                 |
| `pnpm run format` | Форматирование кода                 |

## Переменные окружения

| Переменная            | Описание    | По умолчанию            |
| --------------------- | ----------- | ----------------------- |
| `NEXT_PUBLIC_API_URL` | URL бэкенда | `http://localhost:8080` |

## Зависимости

### Основные

- `next` — фреймворк
- `react`, `react-dom` — UI
- `@xterm/xterm` — терминал
- `@xterm/addon-fit` — автоподстройка размера
- `@xterm/addon-web-links` — кликабельные ссылки
- `@xterm/addon-webgl` — WebGL рендеринг

### Dev

- `@biomejs/biome` — линтинг
- `husky` — git hooks
- `tailwindcss` — стили
