# RDP/VNC UI — Интерфейс удалённого рабочего стола

## Описание

Добавить UI для подключения к удалённому рабочему столу через RDP и VNC. Использует noVNC через iframe для отображения графического интерфейса удалённой машины.

## Приоритет

🟡 **Высокий** — важная фича для RDP/VNC подключений

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Создать компонент RDP/VNC viewer

**Файл:** `apps/web/src/components/RDPViewer.tsx`

```typescript
'use client';

import { useEffect, useRef, useState } from 'react';

interface RDPViewerProps {
  host: string;
  port: number;
  password: string;
  type: 'rdp' | 'vnc';
  onDisconnect: () => void;
}

export function RDPViewer({ host, port, password, type, onDisconnect }: RDPViewerProps) {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [error, setError] = useState<string>('');
  
  // Определяем URL для noVNC
  const vncUrl = `${process.env.NEXT_PUBLIC_API_URL}:${port}/vnc.html?` + new URLSearchParams({
    host,
    port: String(port),
    password,
    path: `ws/${type}`,
  });

  useEffect(() => {
    // Таймаут подключения
    const timeout = setTimeout(() => {
      if (status === 'connecting') {
        setStatus('error');
        setError('Превышено время подключения');
      }
    }, 10000);
    
    return () => clearTimeout(timeout);
  }, [status]);

  if (status === 'error') {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-gray-900 text-white p-8">
        <div className="text-red-500 text-6xl mb-4">⚠</div>
        <h2 className="text-xl font-bold mb-2">Ошибка подключения</h2>
        <p className="text-gray-400 mb-4">{error}</p>
        <button
          onClick={onDisconnect}
          className="px-6 py-2 bg-red-600 hover:bg-red-700 rounded-md"
        >
          Назад к форме
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 bg-gray-800 border-b border-gray-700">
        <div className="flex items-center gap-3">
          <div className={`w-3 h-3 rounded-full ${
            status === 'connected' ? 'bg-green-500' : 'bg-yellow-500 animate-pulse'
          }`} />
          <span className="text-sm text-gray-300">
            {type.toUpperCase()} — {host}:{port}
          </span>
          {status === 'connecting' && (
            <span className="text-xs text-gray-500">Подключение...</span>
          )}
        </div>
        <button
          onClick={onDisconnect}
          className="px-4 py-1 bg-red-600 hover:bg-red-700 text-white text-sm rounded-md transition-colors"
        >
          Отключить
        </button>
      </div>

      {/* noVNC iframe */}
      <div className="flex-1 bg-black relative">
        {status === 'connecting' && (
          <div className="absolute inset-0 flex items-center justify-center bg-gray-900">
            <div className="text-center">
              <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-gray-400">Подключение к {host}...</p>
            </div>
          </div>
        )}
        <iframe
          src={vncUrl}
          className="w-full h-full border-0"
          title={`${type.toUpperCase()} Session`}
          onLoad={() => setStatus('connected')}
          onError={() => {
            setStatus('error');
            setError('Не удалось загрузить сессию');
          }}
        />
      </div>
    </div>
  );
}
```

### 2. Обновить главную страницу

**Файл:** `apps/web/src/app/page.tsx`

```typescript
import { RDPViewer } from '@/components/RDPViewer';

// В state добавить:
const [connectionParams, setConnectionParams] = useState<{
  host: string;
  port: number;
  user: string;
  password: string;
  type: 'ssh' | 'rdp' | 'vnc';
} | null>(null);

// В handleConnect сохранить параметры:
const handleConnect = async (params: ConnectionParams) => {
  setConnectionParams(params);
  // ... подключиться к WebSocket
  setViewMode(params.type === 'ssh' ? 'terminal' : 'remote');
};

// В рендере:
{viewMode === 'remote' && connectionParams && (
  <RDPViewer
    host={connectionParams.host}
    port={connectionParams.port}
    password={connectionParams.password}
    type={connectionParams.type === 'rdp' ? 'rdp' : 'vnc'}
    onDisconnect={() => {
      terminalWebSocket.disconnect();
      setViewMode('form');
      setConnectionParams(null);
    }}
  />
)}
```

### 3. Добавить стили для iframe

**Файл:** `apps/web/src/app/globals.css`

```css
/* noVNC iframe стили */
iframe[src*="vnc.html"] {
  background: #000;
}

/* Скрытие элементов noVNC если нужно */
iframe[src*="vnc.html"]::after {
  /* кастомные стили через shadow DOM если нужно */
}
```

### 4. Добавить клавиатуру для RDP/VNC

noVNC автоматически обрабатывает ввод клавиатуры через iframe, но нужно убедиться что:
- Tab не переключает фокус (нужен Ctrl+Tab)
- Ctrl+Alt+Del отправляется на удалённый ПК
- F1-F12 работают корректно

**Файл:** `apps/web/src/app/layout.tsx`

```typescript
// Глобальные стили для предотвращения конфликтов
body {
  @apply bg-gray-900 text-white;
  overflow: hidden;
  user-select: none; /* Чтобы iframe мог перехватывать ввод */
}
```

### 5. Добавить обработку clipboard

noVNC поддерживает clipboard через POSTMessage. Нужно настроить обмен буфером обмена.

**Файл:** `apps/web/src/lib/clipboard.ts`

```typescript
export function setupClipboard(iframe: HTMLIFrameElement) {
  // Слушать сообщения от noVNC
  window.addEventListener('message', (event) => {
    if (event.data?.type === 'clipboard') {
      navigator.clipboard.writeText(event.data.text);
    }
  });

  // Отправлять буфер обмена в noVNC
  navigator.clipboard.addEventListener('change', () => {
    navigator.clipboard.readText().then((text) => {
      iframe.contentWindow?.postMessage({ type: 'clipboard', text }, '*');
    });
  });
}
```

### 6. Добавить полноэкранный режим

**Файл:** `apps/web/src/components/RDPViewer.tsx`

```typescript
const toggleFullscreen = () => {
  if (!document.fullscreenElement) {
    iframeRef.current?.requestFullscreen();
  } else {
    document.exitFullscreen();
  }
};

// Кнопка в header:
<button onClick={toggleFullscreen} className="p-2 hover:bg-gray-700 rounded">
  <svg>...</svg> {/* иконка fullscreen */}
</button>
```

---

## Чек-лист

- [ ] Создать компонент RDPViewer.tsx
- [ ] Добавить состояние подключения (connecting/connected/error)
- [ ] Добавить header с информацией о сессии
- [ ] Добавить кнопку отключения
- [ ] Подключить iframe с noVNC
- [ ] Добавить обработку ошибок подключения
- [ ] Добавить полноэкранный режим
- [ ] Настроить обмен буфером обмена
- [ ] Добавить клавиатурные сокращения (Ctrl+Tab, Ctrl+Alt+Del)
- [ ] Протестировать RDP подключение к Windows
- [ ] Протестировать VNC подключение к Linux

---

## Технические детали

### noVNC iframe

noVNC работает как standalone HTML страница. Мы встраиваем его через iframe:

```html
<iframe src="http://backend:6080/vnc.html?host=...&port=...&password=...">
```

**Параметры URL noVNC:**
- `host` — адрес VNC/RDP сервера
- `port` — порт
- `password` — пароль
- `path` — путь WebSocket (например `ws/vnc`)
- `encrypt` — использовать TLS (`true`/`false`)

### Обмен данными

noVNC использует WebSocket внутри iframe. Наш бэкенд должен:
1. Принять WebSocket подключение от noVNC
2. Подключиться к удалённому VNC/RDP серверу
3. Проксировать данные в обе стороны

### Безопасность

- Пароли передаются в URL iframe — это небезопасно!
- На продакшене нужен backend endpoint, который принимает параметры и сам подключается
- Фронтенд только показывает iframe, не знает пароль

**Лучший подход:**
```typescript
// Вместо передачи пароля в URL:
const vncUrl = `${process.env.NEXT_PUBLIC_API_URL}/vnc/session/${sessionId}`;

// Backend сам хранит пароль и подключается
```

### Подводные камни

1. **CORS** — iframe noVNC может не загрузиться из-за CORS. Нужно настроить бэкенд.

2. **X-Frame-Options** — некоторые браузеры блокируют встраивание. noVNC должен отправлять `X-Frame-Options: SAMEORIGIN` или `ALLOW-FROM`.

3. **Clipboard** — буфер обмена между браузером и удалённым ПК работает через postMessage. Нужно правильно настроить.

4. **Размер экрана** — noVNC автоматически подстраивает размер. Нужно настроить resize handler.

5. **Мобильные устройства** — noVNC плохо работает на мобильных. Можно добавить hint "используйте десктоп".

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `src/components/RDPViewer.tsx` | Основной компонент |
| `src/lib/clipboard.ts` | Обмен буфером обмена |
| `src/app/globals.css` | Стили для iframe |

---

## Оценка сложности

**Средняя.** Сам noVNC уже готов, нужно правильно встроить его в приложение и настроить стили. Основная сложность — clipboard и клавиатурные сокращения.

## Зависимые задачи

- backend #2 (RDP/VNC прокси) — нужен работающий бэкенд

## Зависят от этой задачи

- Нет
