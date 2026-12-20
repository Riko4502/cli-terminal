# История подключений и избранное — UI

## Описание

Добавить UI для отображения истории подключений и избранных серверов в форме подключения. Данные загружаются с бэкенда (backend #5), клиент только отображает и управляет состоянием.

## Приоритет

🟢 **Средний** — удобная фича для частых подключений

## Статус

⏳ **Не начато** (зависит от backend #5)

---

## Что нужно сделать

### 1. Обновить форму подключения

**Файл:** `apps/web/src/components/ConnectionForm.tsx`

```typescript
import { useState, useEffect, useCallback } from 'react';
import {
  getHistory,
  getFavorites,
  logConnection,
  toggleFavorite,
  deleteRecord,
  ConnectionRecord,
} from '@/lib/connection-history';

interface ConnectionFormProps {
  onConnect: (params: ConnectionParams) => void;
}

export function ConnectionForm({ onConnect }: ConnectionFormProps) {
  const [host, setHost] = useState('');
  const [port, setPort] = useState(22);
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [type, setType] = useState<'ssh' | 'vnc' | 'rdp'>('ssh');
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<ConnectionRecord[]>([]);
  const [favorites, setFavorites] = useState<ConnectionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Загрузить историю и избранное при монтировании
  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        const [hist, favs] = await Promise.all([getHistory(), getFavorites()]);
        if (!cancelled) {
          setHistory(hist);
          setFavorites(favs);
        }
      } catch (err) {
        if (!cancelled) setError('Не удалось загрузить историю');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadData();
    return () => { cancelled = true; };
  }, []);

  // Перезагрузить данные после подключения
  const refreshData = useCallback(async () => {
    try {
      const [hist, favs] = await Promise.all([getHistory(), getFavorites()]);
      setHistory(hist);
      setFavorites(favs);
    } catch { /* ignore */ }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Записать в историю на бэкенде
    try {
      await logConnection({ host, port, user, type });
    } catch { /* ignore - connection will still happen */ }
    
    onConnect({ host, port, user, password, type });
    
    // Обновить список
    refreshData();
  };

  const handleQuickConnect = (record: ConnectionRecord) => {
    onConnect({
      host: record.host,
      port: record.port,
      user: record.user,
      password: '', // Пароль всегда вводится заново
      type: record.type,
    });
  };

  const handleToggleFavorite = async (e: React.MouseEvent, record: ConnectionRecord) => {
    e.stopPropagation();
    try {
      await toggleFavorite(record.id);
      await refreshData();
    } catch { /* ignore */ }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await deleteRecord(id);
      await refreshData();
    } catch { /* ignore */ }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full bg-gray-900">
        <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center h-full bg-gray-900 p-8">
      <div className="w-full max-w-md">
        {/* Заголовок */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white mb-2">CLI Terminal</h1>
          <p className="text-gray-400">Подключение к удалённым серверам</p>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-900/50 border border-red-700 rounded-lg text-red-200 text-sm">
            {error}
          </div>
        )}

        {/* Избранные подключения */}
        {favorites.length > 0 && (
          <div className="mb-6">
            <h2 className="text-sm font-semibold text-gray-300 mb-2">⭐ Избранные</h2>
            <div className="space-y-2">
              {favorites.slice(0, 3).map((fav) => (
                <div
                  key={fav.id}
                  className="group flex items-center gap-3 p-3 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors"
                >
                  <button
                    onClick={() => handleQuickConnect(fav)}
                    className="flex-1 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{fav.type === 'ssh' ? '⌨' : '🖥'}</span>
                      <div>
                        <div className="text-white text-sm font-medium">{fav.user}@{fav.host}</div>
                        <div className="text-gray-400 text-xs">{fav.type.toUpperCase()} • Порт {fav.port}</div>
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={(e) => handleToggleFavorite(e, fav)}
                    className="p-1 text-gray-500 hover:text-yellow-400 opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Убрать из избранного"
                  >
                    ★
                  </button>
                  <button
                    onClick={(e) => handleDelete(e, fav.id)}
                    className="p-1 text-gray-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Удалить"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Форма подключения */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-gray-300 mb-1">Тип подключения</label>
            <div className="flex gap-2">
              {(['ssh', 'vnc', 'rdp'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                    type === t
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                  }`}
                >
                  {t.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm text-gray-300 mb-1">Хост</label>
            <input
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="192.168.1.1"
              className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-blue-500"
              required
            />
          </div>

          <div className="flex gap-4">
            <div className="flex-1">
              <label className="block text-sm text-gray-300 mb-1">Порт</label>
              <input
                type="number"
                value={port}
                onChange={(e) => setPort(Number(e.target.value))}
                className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-blue-500"
                required
              />
            </div>
            <div className="flex-1">
              <label className="block text-sm text-gray-300 mb-1">Пользователь</label>
              <input
                type="text"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="admin"
                className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-blue-500"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-sm text-gray-300 mb-1">Пароль</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-blue-500"
              required
            />
          </div>

          {/* История подключений */}
          <div>
            <button
              type="button"
              onClick={() => setShowHistory(!showHistory)}
              className="text-sm text-gray-400 hover:text-white flex items-center gap-1"
            >
              <svg className={`w-4 h-4 transition-transform ${showHistory ? 'rotate-90' : ''}`}>
                <path d="M9 5l7 7-7 7" stroke="currentColor" fill="none" strokeWidth={2} />
              </svg>
              История подключений ({history.length})
            </button>

            {showHistory && (
              <div className="mt-2 space-y-1 max-h-48 overflow-y-auto">
                {history.map((record) => (
                  <div
                    key={record.id}
                    className="group flex items-center gap-2 p-2 hover:bg-gray-800 rounded text-left text-sm"
                  >
                    <button
                      onClick={() => handleQuickConnect(record)}
                      className="flex-1 text-left"
                    >
                      <span className="text-gray-400">{record.type === 'ssh' ? '⌨' : '🖥'}</span>
                      <span className="text-gray-300 ml-2">{record.user}@{record.host}</span>
                      <span className="text-gray-500 text-xs ml-auto">{record.connectedCount}×</span>
                    </button>
                    <button
                      onClick={(e) => handleToggleFavorite(e, record)}
                      className={`p-1 text-gray-500 hover:text-yellow-400 opacity-0 group-hover:opacity-100 transition-opacity ${
                        record.favorite ? 'text-yellow-400 opacity-100' : ''
                      }`}
                      title={record.favorite ? 'Убрать из избранного' : 'В избранное'}
                    >
                      {record.favorite ? '★' : '☆'}
                    </button>
                    <button
                      onClick={(e) => handleDelete(e, record.id)}
                      className="p-1 text-gray-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Удалить"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-blue-600 hover:bg-blue-700 rounded-lg text-white font-medium transition-colors"
          >
            Подключиться
          </button>
        </form>
      </div>
    </div>
  );
}
```

### 2. Добавить skeleton-загрузку для истории

**Файл:** `apps/web/src/components/HistorySkeleton.tsx`

```typescript
export function HistorySkeleton() {
  return (
    <div className="space-y-2 animate-pulse">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-10 bg-gray-800 rounded-lg" />
      ))}
    </div>
  );
}
```

---

## Чек-лист

- [ ] Обновить ConnectionForm для async загрузки истории
- [ ] Добавить state для loading/error
- [ ] Добавить skeleton-загрузку
- [ ] Реализовать быстрый клик для подключения
- [ ] Добавить кнопки «В избранное» / «Убрать из избранного»
- [ ] Добавить кнопки удаления из истории
- [ ] Перезагружать историю после подключения
- [ ] Обработка ошибок сети
- [ ] Протестировать с пустой историей
- [ ] Протестировать с 50+ записями

---

## Технические детали

### API вызовы

Клиент использует API из `connection-history.ts`:

```typescript
// Загрузить историю
const history = await getHistory();

// Загрузить избранное
const favorites = await getFavorites();

// Записать подключение
await logConnection({ host, port, user, type });

// Переключить избранное
await toggleFavorite(record.id);

// Удалить запись
await deleteRecord(record.id);
```

### Структура данных

```typescript
{
  id: string,           // уникальный ID от бэкенда
  host: string,         // IP или домен
  port: number,         // порт
  user: string,         // пользователь
  type: 'ssh' | 'vnc' | 'rdp',
  favorite: boolean,    // в избранном
  lastConnected: string, // ISO timestamp
  connectedCount: number, // сколько раз подключались
  createdAt: string,     // ISO timestamp
}
```

### Безопасность

- **Пароли НЕ хранятся нигде** — клиент всегда запрашивает пароль при подключении
- На бэкенде пароли тоже не сохраняются в истории
- История содержит только host/port/user — нечувствительные данные

### Подводные камни

1. **CORS** — если фронтенд и бэкенд на разных портах, нужно настроить CORS в бэкенде
2. **Оффлайн** — если бэкенд недоступен, история не загрузится. Можно добавить fallback на localStorage
3. **Конкурентные записи** — если открыто несколько вкладок, история может рассинхронизироваться. Можно добавить polling или WebSocket-уведомления

---

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `src/components/ConnectionForm.tsx` | Добавить историю и избранное |
| `src/lib/connection-history.ts` | API-клиент (уже создан) |

---

## Оценка сложности

**Низкая.** Основная работа — UI в форме подключения. API-клиент уже описан в backend #5.

## Зависимые задачи

- backend #5 (Connection History API) — нужен работающий бэкенд
- frontend #6 (API Layer) — сгенерированные API клиенты
- frontend #07 (State Manager) — React Query hooks для истории

## Зависят от этой задачи

- Нет
