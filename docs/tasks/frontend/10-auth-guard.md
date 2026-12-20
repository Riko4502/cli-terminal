# Auth Guard — Защита роутов, API interceptor, WebSocket auth

## Описание

Реализовать защиту роутов (redirect to login if not authenticated), API client interceptor (автоматически добавлять Bearer token к запросам), и WebSocket auth (передавать токен при handshake).

## Приоритет

🔴 **Критический** — без guard'ов API и WebSocket не защищены

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Создать Auth Guard для роутов

**Файл:** `apps/web/src/components/auth-guard.tsx`

```typescript
'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/stores/auth.store';

const PUBLIC_PATHS = ['/login', '/auth/callback'];

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isLoading } = useAuthStore();

  useEffect(() => {
    if (isLoading) return; // Ждём инициализации

    // Public paths — не требует auth
    if (PUBLIC_PATHS.includes(pathname)) return;

    // Не авторизован — редирект на login
    if (!isAuthenticated) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [isAuthenticated, isLoading, pathname, router]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-900">
        <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return <>{children}</>;
}
```

### 2. Обернуть App с Auth Guard

**Файл:** `apps/web/src/app/providers.tsx`

```typescript
'use client';

import { AuthGuard } from '@/components/auth-guard';

export function Providers({ children }: { children: React.ReactNode }) {
  return <AuthGuard>{children}</AuthGuard>;
}
```

**Файл:** `apps/web/src/app/layout.tsx`

```typescript
import { Providers } from '@/app/providers';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
```

### 3. Создать API Client с interceptor

**Файл:** `apps/web/src/lib/api/client.ts`

```typescript
import { useAuthStore } from '@/stores/auth.store';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8082';

class APIClient {
  private baseURL: string;

  constructor(baseURL: string) {
    this.baseURL = baseURL;
  }

  private getToken(): string | null {
    return useAuthStore.getState().accessToken;
  }

  private async request<T>(
    method: string,
    path: string,
    options?: RequestInit
  ): Promise<T> {
    const token = this.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options?.headers as Record<string, string> || {}),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${this.baseURL}${path}`, {
      ...options,
      headers,
      body: options?.body ? (options.body as BodyInit) : undefined,
    });

    if (response.status === 401) {
      // Token истёк — logout и redirect на login
      useAuthStore.getState().logout();
      window.location.href = '/login';
      throw new Error('Unauthorized');
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error?.message || `HTTP ${response.status}`);
    }

    return response.json();
  }

  // REST methods
  async get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, {
      body: JSON.stringify(body),
    });
  }

  async delete<T>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }
}

export const apiClient = new APIClient(API_BASE);
```

### 4. Создать API hooks с использованием client

**Файл:** `apps/web/src/lib/api/hooks/useHistory.ts`

```typescript
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../client';
import type { ConnectionRecord } from '@/types';

export function useHistory() {
  return useQuery({
    queryKey: ['history'],
    queryFn: () => apiClient.get<{ records: ConnectionRecord[]; total: number }>('/api/v1/history'),
  });
}

export function useFavorites() {
  return useQuery({
    queryKey: ['favorites'],
    queryFn: () => apiClient.get<ConnectionRecord[]>('/api/v1/history/favorites'),
  });
}

export function useLogConnection() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (params: { host: string; port: number; user: string; type: string }) =>
      apiClient.post<ConnectionRecord>('/api/v1/history/log', params),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['history'] });
    },
  });
}

export function useToggleFavorite() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (id: string) =>
      apiClient.post<ConnectionRecord>(`/api/v1/history/${id}/toggle-favorite`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['history'] });
      queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
  });
}

export function useDeleteRecord() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: (id: string) =>
      apiClient.delete<{ status: string }>(`/api/v1/history/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['history'] });
      queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
  });
}
```

### 5. Обновить WebSocket клиент с авторизацией

**Файл:** `apps/web/src/lib/websocket.ts`

```typescript
import { useAuthStore } from '@/stores/auth.store';

export class WebSocketClient {
  private ws: WebSocket | null = null;
  private url: string;
  private onMessage: ((type: string, payload: unknown) => void) | null = null;
  private onOpen: (() => void) | null = null;
  private onClose: ((reason: string) => void) | null = null;
  private onError: ((error: Event) => void) | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;

  constructor(url: string) {
    this.url = url;
  }

  connect(params: { host: string; port: number; user: string; password: string; type: string }) {
    const token = useAuthStore.getState().accessToken;
    
    if (!token) {
      this.onError?.(new Event('unauthorized'));
      return;
    }

    // Build URL с token
    const url = new URL(this.url);
    url.searchParams.set('token', token);
    url.searchParams.set('type', params.type);

    this.ws = new WebSocket(url.toString());

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.onOpen?.();
      
      // Отправить connect message
      this.send({
        type: 'connect',
        payload: params,
      });
    };

    this.ws.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        // Binary data (terminal output)
        const decoder = new TextDecoder('utf-8');
        const text = decoder.decode(event.data);
        this.onMessage?.('output', text);
      } else {
        // JSON message
        const msg = JSON.parse(event.data as string);
        this.onMessage?.(msg.type, msg.payload);
      }
    };

    this.ws.onclose = (event) => {
      this.onClose?.(event.reason || 'connection_closed');
      
      // Reconnect logic
      if (this.reconnectAttempts < this.maxReconnectAttempts) {
        this.reconnectAttempts++;
        const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
        setTimeout(() => this.connect(params), delay);
      }
    };

    this.ws.onerror = (error) => {
      this.onError?.(error);
    };
  }

  send(message: { type: string; payload: unknown }) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  on(type: 'message' | 'open' | 'close' | 'error', handler: unknown) {
    switch (type) {
      case 'message': this.onMessage = handler as any; break;
      case 'open': this.onOpen = handler as any; break;
      case 'close': this.onClose = handler as any; break;
      case 'error': this.onError = handler as any; break;
    }
  }

  disconnect() {
    this.ws?.close();
    this.ws = null;
  }
}
```

### 6. Добавить React Query Provider

**Файл:** `apps/web/src/app/providers.tsx`

```typescript
'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthGuard } from '@/components/auth-guard';
import { useState, useCallback } from 'react';

let browserQueryClient: QueryClient | undefined;

function getQueryClient() {
  if (typeof window === 'undefined') {
    return new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 60 * 1000,
        },
      },
    });
  }
  
  if (!browserQueryClient) {
    browserQueryClient = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 60 * 1000,
          retry: (failureCount, error) => {
            // Не retry на 401
            if (error.message === 'Unauthorized') return false;
            return failureCount < 3;
          },
        },
      },
    });
  }
  
  return browserQueryClient;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => getQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <AuthGuard>{children}</AuthGuard>
    </QueryClientProvider>
  );
}
```

### 7. Обновить .env

**Файл:** `apps/web/.env.local`

```env
# API
NEXT_PUBLIC_API_URL=http://localhost:8082

# Realtime WebSocket
NEXT_PUBLIC_REALTIME_URL=ws://localhost:8081

# OIDC / Keycloak
NEXT_PUBLIC_OIDC_ISSUER_URL=http://localhost:8083/auth/realms/cli-terminal
NEXT_PUBLIC_OIDC_CLIENT_ID=api-layer
NEXT_PUBLIC_OIDC_REDIRECT_URI=http://localhost:3000/auth/callback
```

---

## Чек-лист

- [ ] Создать AuthGuard компонент
- [ ] Обернуть App с AuthGuard + QueryClientProvider
- [ ] Создать API client с Bearer token interceptor
- [ ] Создать API hooks с react-query
- [ ] Обновить WebSocket client с token в URL
- [ ] Добавить reconnect logic для WebSocket
- [ ] Добавить .env переменные
- [ ] Протестировать: не авторизован → редирект на /login
- [ ] Протестировать: авторизован → доступ к /
- [ ] Протестировать: API запрос с токеном
- [ ] Протестировать: API 401 → logout + redirect
- [ ] Протестировать: WebSocket с токеном
- [ ] Протестировать: WebSocket reconnect

---

## Технические детали

### Auth Flow

```
1. Пользователь открывает приложение
2. AuthGuard проверяет isAuthenticated
3. Если false → redirect на /login?redirect=/
4. После login → redirect на запрошенный path
5. API запросы → Bearer token в header
6. WebSocket → token в query param
7. 401 от API → logout + redirect на login
```

### API Interceptor

```
Request:
  GET /api/v1/history
  Authorization: Bearer <token>
  
Response 200:
  { data: [...], error: null }
  
Response 401:
  → logout()
  → window.location.href = '/login'
  → throw Error('Unauthorized')
```

### WebSocket Auth

```
Connect:
  ws://localhost:8081/ws/ssh?token=<jwt>&type=ssh
  
Message flow:
  Client → { type: 'connect', payload: { host, port, user, password } }
  Server → { type: 'connected', payload: { sessionId } }
  Server → [binary: terminal output]
  Client → { type: 'input', payload: { data: 'ls\n' } }
```

### Reconnect Strategy

```
Attempt 1: 1s delay
Attempt 2: 2s delay
Attempt 3: 4s delay
Attempt 4: 8s delay
Attempt 5: 16s delay (max)
Total: ~31s max reconnect time
```

### Безопасность

| Мера | Реализация |
|------|------------|
| Token в header | Authorization: Bearer <token> |
| Token в URL | query param для WebSocket (только HTTPS) |
| 401 handling | Logout + redirect на login |
| Public paths | /login, /auth/callback |
| Private paths | Всё остальное — protected |

### Подводные камни

1. **SSR + Auth** — Next.js SSR не имеет доступа к auth state. Использовать `useEffect` для проверки.
2. **Waterfall** — AuthGuard блокирует рендер. Оптимизировать: показывать loading state.
3. **Token refresh race** — если несколько компонентов делают запросы одновременно, может быть несколько refresh. Использовать mutex.
4. **WebSocket URL** — token в URL виден в server logs. Production: только HTTPS.

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `apps/web/src/components/auth-guard.tsx` | Auth guard для роутов |
| `apps/web/src/lib/api/client.ts` | API client с interceptor |
| `apps/web/src/lib/api/hooks/useHistory.ts` | React Query hooks |
| `apps/web/src/lib/websocket.ts` | WebSocket client с auth |

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `apps/web/src/app/layout.tsx` | Добавить Providers |
| `apps/web/src/app/providers.tsx` | QueryClientProvider + AuthGuard |
| `apps/web/.env.local` | Добавить переменные |

---

## Оценка сложности

**Средняя.** Нужно правильно настроить guard'ы, interceptors и WebSocket auth.

## Зависимые задачи

- frontend #08 (Auth Page) — auth store
- frontend #09 (OIDC Flow) — token management

## Зависят от этой задачи

- Нет (это финальная задача авторизации)
