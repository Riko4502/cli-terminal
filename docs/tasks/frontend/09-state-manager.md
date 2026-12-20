# State Manager — TanStack Query + React Query

## Описание

Настроить TanStack Query как основной инструмент управления серверным состоянием. Для клиентского UI-состояния (модалки, sidebar) используем useState — без лишних зависимостей.

## Приоритет

🟡 **Высокий** — нужно для авторизации и мульти-табов

## Статус

⏳ **Не начато** (зависит от frontend #6 API Layer)

---

## Что нужно сделать

### 1. Установить зависимости

```bash
cd apps/web
pnpm add @tanstack/react-query
pnpm add @tanstack/query-core
```

### 2. Создать QueryClient provider

**Файл:** `apps/web/src/providers/query-provider.tsx`

```typescript
'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useState, useRef, useEffect } from 'react';

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Не перезагружать при свиче табов
            staleTime: 5 * 60 * 1000, // 5 минут
            // Retry 3 раза с экспоненциальным backoff
            retry: 3,
            retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
            // Refetch when window focused
            refetchOnWindowFocus: false,
            // Enable in devtools
            enabled: process.env.NODE_ENV === 'development',
          },
          mutations: {
            // Mutations не кешируем
            staleTime: 0,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      {process.env.NODE_ENV === 'development' && (
        <ReactQueryDevtools initialIsOpen={false} />
      )}
    </QueryClientProvider>
  );
}
```

### 3. Обновить layout с QueryProvider

**Файл:** `apps/web/src/app/layout.tsx`

```typescript
import { QueryProvider } from '@/providers/query-provider';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <QueryProvider>
          {children}
        </QueryProvider>
      </body>
    </html>
  );
}
```

### 4. Создать API hooks

**Файл:** `apps/web/src/lib/api/hooks/useHistory.ts`

```typescript
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../client';
import type { ConnectionRecord } from '@/types';

export const QUERY_KEYS = {
  HISTORY: ['history'] as const,
  FAVORITES: ['favorites'] as const,
};

// Получить всю историю
export function useHistory() {
  return useQuery({
    queryKey: QUERY_KEYS.HISTORY,
    queryFn: () => apiClient.history.getAllHistory(),
    select: (data) => data.records,
    staleTime: 60 * 1000, // 1 минута
  });
}

// Получить избранные
export function useFavorites() {
  return useQuery({
    queryKey: QUERY_KEYS.FAVORITES,
    queryFn: () => apiClient.history.getFavorites(),
    staleTime: 60 * 1000,
  });
}

// Записать подключение
export function useLogConnection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: { host: string; port: number; user: string; type: string }) =>
      apiClient.history.logConnection(params),
    onSuccess: () => {
      // Инвалидировать кэш — следующий useQuery перезагрузит данные
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.HISTORY });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.FAVORITES });
    },
  });
}

// Переключить избранное
export function useToggleFavorite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => apiClient.history.toggleFavorite({ id }),
    // Оптимистичное обновление — не ждём ответа от сервера
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.FAVORITES });
      const previous = queryClient.getQueriesData({ queryKey: QUERY_KEYS.FAVORITES });

      queryClient.setQueriesData(
        { queryKey: QUERY_KEYS.FAVORITES },
        (old: any) => {
          if (!old) return old;
          return old.map((r: any) =>
            r.id === id ? { ...r, favorite: !r.favorite } : r
          );
        }
      );

      return { previous };
    },
    onError: (_err, _id, context) => {
      // Откат при ошибке
      queryClient.setQueriesData(
        { queryKey: QUERY_KEYS.FAVORITES },
        context?.previous
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.FAVORITES });
    },
  });
}

// Удалить запись
export function useDeleteRecord() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => apiClient.history.deleteRecord({ id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.HISTORY });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.FAVORITES });
    },
  });
}
```

### 5. Создать hooks для авторизации

**Файл:** `apps/web/src/lib/api/hooks/useAuth.ts`

```typescript
import { useQuery, useMutation } from '@tanstack/react-query';
import { apiClient } from '../client';

export const AUTH_KEYS = {
  ME: ['auth', 'me'] as const,
};

// Получить текущего пользователя
export function useMe() {
  return useQuery({
    queryKey: AUTH_KEYS.ME,
    queryFn: () => apiClient.auth.getMe(),
    // Не запрашивать если нет токена
    enabled: !!localStorage.getItem('auth_token'),
    staleTime: 5 * 60 * 1000,
  });
}

// Логин
export function useLogin() {
  return useMutation({
    mutationFn: (credentials: { email: string; password: string }) =>
      apiClient.auth.login(credentials),
    onSuccess: (data) => {
      localStorage.setItem('auth_token', data.token);
    },
  });
}

// Логут
export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => apiClient.auth.logout(),
    onSuccess: () => {
      localStorage.removeItem('auth_token');
      // Очистить весь кэш
      queryClient.clear();
    },
  });
}
```

### 6. Создать hooks для сессий

**Файл:** `apps/web/src/lib/api/hooks/useSessions.ts`

```typescript
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

export const SESSION_KEYS = {
  ACTIVE: ['sessions', 'active'] as const,
};

// Получить список активных сессий с бэкенда
export function useActiveSessions() {
  return useQuery({
    queryKey: SESSION_KEYS.ACTIVE,
    queryFn: () => fetch('/api/sessions').then((r) => r.json()),
    // Poll каждые 10 секунд
    refetchInterval: 10 * 1000,
    staleTime: 5 * 1000,
  });
}

// Создать сессию
export function useCreateSession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (params: { host: string; port: number; user: string; type: string }) =>
      fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      }).then((r) => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SESSION_KEYS.ACTIVE });
    },
  });
}

// Закрыть сессию
export function useCloseSession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) =>
      fetch(`/api/sessions/${id}`, { method: 'DELETE' }).then((r) => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SESSION_KEYS.ACTIVE });
    },
  });
}
```

### 7. Использовать hooks в компонентах

**Файл:** `apps/web/src/components/ConnectionForm.tsx`

```typescript
import { useState } from 'react'; // useState только для local form state
import {
  useHistory,
  useFavorites,
  useLogConnection,
  useToggleFavorite,
  useDeleteRecord,
} from '@/lib/api/hooks/useHistory';

export function ConnectionForm({ onConnect }: { onConnect: (params: any) => void }) {
  // Local state — только для формы
  const [host, setHost] = useState('');
  const [port, setPort] = useState(22);
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [type, setType] = useState<'ssh' | 'vnc' | 'rdp'>('ssh');
  const [showHistory, setShowHistory] = useState(false);

  // Server state — через React Query
  const { data: history = [], isLoading: historyLoading } = useHistory();
  const { data: favorites = [] } = useFavorites();

  const logMutation = useLogConnection();
  const toggleMutation = useToggleFavorite();
  const deleteMutation = useDeleteRecord();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Записать в историю
    logMutation.mutate({ host, port, user, type });
    onConnect({ host, port, user, password, type });
  };

  return (
    <div className="flex items-center justify-center h-full bg-gray-900 p-8">
      <div className="w-full max-w-md">
        {/* Форма и история — как в предыдущей задаче */}
        {/* ... */}
      </div>
    </div>
  );
}
```

---

## Чек-лист

- [ ] Установить @tanstack/react-query
- [ ] Создать QueryProvider
- [ ] Обновить layout.tsx
- [ ] Создать hooks для истории (useHistory, useFavorites, useLogConnection, useToggleFavorite, useDeleteRecord)
- [ ] Создать hooks для авторизации (useMe, useLogin, useLogout)
- [ ] Создать hooks для сессий (useActiveSessions, useCreateSession, useCloseSession)
- [ ] Обновить ConnectionForm для использования hooks
- [ ] Настроить optimistic updates для toggleFavorite
- [ ] Настроить retry и staleTime
- [ ] Добавить React Query Devtools
- [ ] Написать тесты hooks

---

## Архитектура

```
┌─────────────────────────────────────────────┐
│              React Components               │
│  ┌─────────────┐  ┌──────────────────────┐  │
│  │ConnectionForm│  │     Terminal         │  │
│  └──────┬──────┘  └──────────┬───────────┘  │
│         │                    │               │
│  ┌──────▼──────┐  ┌─────────▼──────────┐    │
│  │useHistory()  │  │useActiveSessions() │    │
│  │useFavorites()│  │useCreateSession()  │    │
│  │useLog()      │  │useCloseSession()   │    │
│  └──────┬──────┘  └─────────┬──────────┘    │
│         │                    │                │
│  ┌──────▼────────────────────▼──────────┐    │
│  │        QueryClient (Cache)            │    │
│  │  - history → [ConnectionRecord[]]     │    │
│  │  - favorites → [ConnectionRecord[]]   │    │
│  │  - sessions/active → [Session[]]      │    │
│  │  - auth/me → User | null              │    │
│  └──────────────────┬───────────────────┘    │
│                     │                         │
│  ┌──────────────────▼───────────────────┐    │
│  │         apiClient (Axios)             │    │
│  │  GET /api/history                    │    │
│  │  POST /api/history/log               │    │
│  │  ...                                 │    │
│  └──────────────────┬───────────────────┘    │
│                     │                         │
│  ┌──────────────────▼───────────────────┐    │
│  │           Backend API (Go)            │    │
│  └──────────────────────────────────────┘    │
└─────────────────────────────────────────────┘

Клиентский UI-стейт (useState):
- Форма подключения (input values)
- showHistory / showHotkeys / showSettings
- Sidebar open/close
```

### Что где хранить

| Данные | Где хранить | Почему |
|--------|-------------|--------|
| История подключений | React Query кэш | Серверное состояние, нужно инвалидировать |
| Избранные | React Query кэш | Серверное состояние, нужны optimistic updates |
| Активные сессии | React Query кэш + polling | Серверное состояние, нужно авто-обновление |
| Текущий пользователь | React Query кэш | Серверное состояние, токен в localStorage |
| Значения формы | useState | Клиентское состояние, не нужно кешировать |
| Модалки (show/hide) | useState | Клиентское состояние |
| Sidebar open/close | useState | Клиентское состояние |
| Тема | localStorage | Персистентное клиентское состояние |

### Почему не Zustand

| Критерий | React Query | Zustand |
|----------|-------------|---------|
| Серверный кэш | ✅ Встроен | ❌ Нет |
| Auto-refetch | ✅ staleTime | ❌ Нужно вручную |
| Optimistic updates | ✅ onMutate | ❌ Нужно вручную |
| Retry | ✅ Встроен | ❌ Нужно вручную |
| SSR | ✅ Встроен | ⚠️ Нужно хиратировать |
| Devtools | ✅ React Query Devtools | ✅ Zustand Devtools |
| Размер | ~13KB | 1KB |
| Для формы | ❌ Не подходит | ✅ Подходит |

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `src/providers/query-provider.tsx` | QueryClient provider |
| `src/lib/api/hooks/useHistory.ts` | Hooks для истории |
| `src/lib/api/hooks/useAuth.ts` | Hooks для авторизации |
| `src/lib/api/hooks/useSessions.ts` | Hooks для сессий |

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `src/app/layout.tsx` | Добавить QueryProvider |
| `src/components/ConnectionForm.tsx` | Использовать React Query hooks |

---

## Оценка сложности

**Средняя.** Нужно правильно настроить QueryClient, staleTime, optimistic updates.

## Зависимые задачи

- frontend #08 (API Layer) — нужны сгенерированные API клиенты

## Зависят от этой задачи

- frontend #04 (Multi Tabs) — использовать useActiveSessions
- frontend #10 (Auth) — использовать useLogin/useLogout
