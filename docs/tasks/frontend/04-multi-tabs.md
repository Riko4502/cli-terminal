# Несколько вкладок терминала — Multi-tab Terminal

## Описание

Добавить поддержку нескольких одновременных терминальных вкладок в одной сессии браузера. Каждая вкладка — отдельное SSH/VNC подключение с независимым состоянием. Это нужно для работы с несколькими серверами параллельно без открытия нескольких окон браузера.

## Приоритет

🟡 **Высокий** — удобная фича, не критичная для MVP

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Создать компонент TabBar

**Файл:** `apps/web/src/components/TabBar.tsx`

```typescript
import { useState } from 'react';

interface Tab {
  id: string;
  title: string;
  host: string;
  type: 'ssh' | 'vnc' | 'rdp';
  isActive: boolean;
  isConnecting: boolean;
}

interface TabBarProps {
  tabs: Tab[];
  activeTabId: string;
  onTabClick: (tabId: string) => void;
  onTabClose: (tabId: string) => void;
  onTabNew: () => void;
}

export function TabBar({ tabs, activeTabId, onTabClick, onTabClose, onTabNew }: TabBarProps) {
  return (
    <div className="flex items-center bg-gray-900 border-b border-gray-700 overflow-x-auto">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          className={`
            flex items-center gap-2 px-4 py-2 cursor-pointer border-b-2 transition-colors
            ${tab.isActive
              ? 'border-blue-500 bg-gray-800 text-white'
              : 'border-transparent text-gray-400 hover:text-gray-200 hover:bg-gray-800/50'
            }
          `}
          onClick={() => onTabClick(tab.id)}
        >
          {tab.isConnecting && (
            <div className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          )}
          <span className="text-sm truncate max-w-[120px]">
            {tab.type === 'ssh' ? '⌨' : tab.type === 'vnc' ? '🖥' : '🖥'} {tab.title}
          </span>
          {tabs.length > 1 && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onTabClose(tab.id);
              }}
              className="p-0.5 hover:bg-gray-600 rounded"
            >
              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      ))}
      
      <button
        onClick={onTabNew}
        className="p-2 text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
        title="Новая вкладка"
      >
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
      </button>
    </div>
  );
}
```

### 2. Создать менеджер вкладок (hook)

**Файл:** `apps/web/src/hooks/useTabs.ts`

```typescript
import { useState, useCallback, useRef } from 'react';

export interface TabInfo {
  id: string;
  title: string;
  host: string;
  port: number;
  user: string;
  type: 'ssh' | 'vnc' | 'rdp';
  isActive: boolean;
  isConnecting: boolean;
}

export function useTabs() {
  const [tabs, setTabs] = useState<TabInfo[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);

  const createTab = useCallback((params: {
    host: string;
    port: number;
    user: string;
    type: 'ssh' | 'vnc' | 'rdp';
  }) => {
    const id = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const newTab: TabInfo = {
      id,
      title: `${params.user}@${params.host}`,
      host: params.host,
      port: params.port,
      user: params.user,
      type: params.type,
      isActive: false,
      isConnecting: true,
    };

    setTabs((prev) => {
      const updated = prev.map((t) => ({ ...t, isActive: false }));
      updated.push(newTab);
      return updated;
    });

    setActiveTabId(id);
    return id;
  }, []);

  const closeTab = useCallback((tabId: string) => {
    setTabs((prev) => {
      const tab = prev.find((t) => t.id === tabId);
      if (!tab) return prev;

      // Если закрываем активную вкладку — переключиться на соседнюю
      if (tab.isActive) {
        const index = prev.findIndex((t) => t.id === tabId);
        const nextTab = prev[index + 1] || prev[index - 1];
        if (nextTab) {
          setActiveTabId(nextTab.id);
        } else {
          setActiveTabId(null);
        }
      }

      return prev.filter((t) => t.id !== tabId);
    });
  }, []);

  const activateTab = useCallback((tabId: string) => {
    setActiveTabId(tabId);
    setTabs((prev) =>
      prev.map((t) => ({ ...t, isActive: t.id === tabId }))
    );
  }, []);

  const updateTabConnecting = useCallback((tabId: string, connecting: boolean) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === tabId ? { ...t, isConnecting: connecting } : t))
    );
  }, []);

  const activeTab = tabs.find((t) => t.id === activeTabId) || null;

  return {
    tabs,
    activeTab,
    activeTabId,
    createTab,
    closeTab,
    activateTab,
    updateTabConnecting,
  };
}
```

### 3. Обновить WebSocket клиент для поддержки мульти-сессий

**Файл:** `apps/web/src/lib/websocket-manager.ts`

```typescript
import { WebSocketClient } from './websocket';

// Map: tabId -> WebSocketClient
class WebSocketManager {
  private clients = new Map<string, WebSocketClient>();
  private url: string;

  constructor(url: string) {
    this.url = url;
  }

  connect(tabId: string, params: ConnectionParams): WebSocketClient {
    // Если уже есть подключение — закрыть старое
    const existing = this.clients.get(tabId);
    if (existing) {
      existing.disconnect();
    }

    const client = new WebSocketClient(this.url);
    client.connect(params);
    this.clients.set(tabId, client);

    return client;
  }

  disconnect(tabId: string) {
    const client = this.clients.get(tabId);
    if (client) {
      client.disconnect();
      this.clients.delete(tabId);
    }
  }

  send(tabId: string, message: WebSocketMessage) {
    const client = this.clients.get(tabId);
    client?.send(message);
  }

  disconnectAll() {
    for (const client of this.clients.values()) {
      client.disconnect();
    }
    this.clients.clear();
  }
}

export const wsManager = new WebSocketManager(
  process.env.NEXT_PUBLIC_API_URL || 'ws://localhost:8080'
);
```

### 4. Обновить главную страницу

**Файл:** `apps/web/src/app/page.tsx`

```typescript
import { TabBar } from '@/components/TabBar';
import { useTabs } from '@/hooks/useTabs';
import { Terminal } from '@/components/Terminal';
import { RDPViewer } from '@/components/RDPViewer';
import { wsManager } from '@/lib/websocket-manager';

export default function Home() {
  const {
    tabs,
    activeTab,
    activeTabId,
    createTab,
    closeTab,
    activateTab,
    updateTabConnecting,
  } = useTabs();

  const [showForm, setShowForm] = useState(false);

  const handleConnect = async (params: ConnectionParams) => {
    const tabId = createTab(params);
    setShowForm(false);
    
    // Подключить WebSocket для этой вкладки
    const client = wsManager.connect(tabId, params);
    
    // Настроить callbackы для Terminal
    // ...
  };

  const handleCloseTab = (tabId: string) => {
    wsManager.disconnect(tabId);
    closeTab(tabId);
  };

  return (
    <div className="flex flex-col h-screen">
      {/* TabBar */}
      {tabs.length > 0 && (
        <TabBar
          tabs={tabs}
          activeTabId={activeTabId || ''}
          onTabClick={activateTab}
          onTabClose={handleCloseTab}
          onTabNew={() => setShowForm(true)}
        />
      )}

      {/* Main content */}
      <div className="flex-1 relative">
        {activeTab ? (
          activeTab.type === 'ssh' ? (
            <Terminal
              tabId={activeTab.id}
              host={activeTab.host}
              onDisconnect={() => handleCloseTab(activeTab.id)}
            />
          ) : (
            <RDPViewer
              tabId={activeTab.id}
              host={activeTab.host}
              port={activeTab.port}
              type={activeTab.type === 'rdp' ? 'rdp' : 'vnc'}
              onDisconnect={() => handleCloseTab(activeTab.id)}
            />
          )
        ) : !showForm ? (
          <div className="flex items-center justify-center h-full">
            <button
              onClick={() => setShowForm(true)}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 rounded-lg text-white text-lg"
            >
              Новое подключение
            </button>
          </div>
        ) : (
          <ConnectionForm onConnect={handleConnect} />
        )}
      </div>
    </div>
  );
}
```

### 5. Обновить Terminal компонент для работы с менеджером

**Файл:** `apps/web/src/components/Terminal.tsx`

```typescript
interface TerminalProps {
  tabId: string;
  host: string;
  onDisconnect: () => void;
}

export function Terminal({ tabId, host, onDisconnect }: TerminalProps) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const [term] = useState(() => new Terminal({
    cursorBlink: true,
    fontSize: 14,
    fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Code", monospace',
  }));

  useEffect(() => {
    if (!terminalRef.current) return;

    term.open(terminalRef.current);
    term.fit();

    // Подключиться к WebSocket для этой вкладки
    const client = wsManager.connect(tabId, {
      host,
      port: 22,
      user: 'user',
      type: 'ssh',
    });

    // Настроить callbackы...

    return () => {
      client.disconnect();
    };
  }, [tabId, host]);

  // ...
}
```

### 6. Добавить сохранение состояния вкладок в localStorage

**Файл:** `apps/web/src/lib/tab-storage.ts`

```typescript
const STORAGE_KEY = 'cli-terminal-tabs';

export function saveTabs(tabs: TabInfo[]) {
  const serializable = tabs.map((t) => ({
    ...t,
    isActive: false, // Не сохраняем active state
  }));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
}

export function loadTabs(): TabInfo[] {
  const data = localStorage.getItem(STORAGE_KEY);
  if (!data) return [];
  try {
    return JSON.parse(data);
  } catch {
    return [];
  }
}

export function clearTabs() {
  localStorage.removeItem(STORAGE_KEY);
}
```

---

## Чек-лист

- [ ] Создать компонент TabBar
- [ ] Создать hook useTabs
- [ ] Создать WebSocketManager для мульти-сессий
- [ ] Обновить Terminal компонент для работы с tabId
- [ ] Обновить главную страницу с TabBar
- [ ] Реализовать переключение между вкладками
- [ ] Реализовать закрытие вкладок
- [ ] Реализовать создание новой вкладки
- [ ] Добавить автоматическое переключение на соседнюю вкладку при закрытии
- [ ] Добавить сохранение вкладок в localStorage
- [ ] Добавить восстановление вкладок при перезагрузке
- [ ] Протестировать 3+ одновременных подключения
- [ ] Протестировать переключение вкладок

---

## Технические детали

### Архитектура

```
Browser Tab
├── TabBar (UI)
├── useTabs (state management)
├── WebSocketManager (connection pool)
│   ├── Client for Tab 1
│   ├── Client for Tab 2
│   └── Client for Tab 3
└── Terminal/RDPViewer (one per tab, rendered only active)
```

### Идентификаторы

Каждая вкладка имеет уникальный `tabId`, который используется как ключ для:
- WebSocket-подключения
- Состояния в хуке useTabs
- Идентификации в UI

### Производительность

- Рендерим только активную вкладку (остальные скрыты)
- WebSocket-клиенты создаются при открытии вкладки и уничтожаются при закрытии
- Не хранить больше 10-15 вкладок в памяти (лимит)

### Подводные камни

1. **Параллельные WebSocket** — браузер ограничивает количество одновременных WebSocket-подключений к одному хосту (обычно 6). Нужно учитывать при работе с множеством серверов.

2. **Память** — каждый терминал + WebSocket потребляет память. При 10+ вкладках это может стать проблемой.

3. **Авто-восстановление** — после перезагрузки страницы WebSocket-подключения теряются. Нужно сохранять параметры и переподключаться.

4. **Z-index и фокус** — при переключении вкладок нужно правильно управлять фокусом терминала.

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `src/components/TabBar.tsx` | UI вкладок |
| `src/hooks/useTabs.ts` | Менеджер состояния вкладок |
| `src/lib/websocket-manager.ts` | Пул WebSocket-подключений |
| `src/lib/tab-storage.ts` | Сохранение/загрузка из localStorage |

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `src/components/Terminal.tsx` | Принимать tabId |
| `src/app/page.tsx` | Интеграция TabBar |

---

## Оценка сложности

**Средняя.** Нужно переделать архитектуру управления подключениями — вместо одного WebSocket — пул. Основная сложность — корректное управление жизненным циклом подключений.

## Зависимые задачи

- frontend #1 (WebSocket SSH Bridge) — нужен рабочий терминал
- frontend #07 (State Manager) — использовать React Query для сессий

## Зависят от этой задачи

- Нет
