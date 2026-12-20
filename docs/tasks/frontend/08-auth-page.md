# Auth Page — Страница логина и управление сессией

## Описание

Создать страницу логина `/login` с редиректом на Keycloak, страницу callback `/auth/callback` для обработки ответа от Keycloak, и UI элементы для отображения текущего пользователя и выхода.

## Приоритет

🔴 **Критический** — без логина нет авторизации

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Создать страницу логина

**Файл:** `apps/web/src/app/login/page.tsx`

```typescript
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/auth.store';

export default function LoginPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuthStore();

  // Если уже авторизован — редирект на главную
  useEffect(() => {
    if (isAuthenticated) {
      router.replace('/');
    }
  }, [isAuthenticated, router]);

  const handleLogin = () => {
    // Редирект на Keycloak
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: process.env.NEXT_PUBLIC_OIDC_CLIENT_ID!,
      redirect_uri: process.env.NEXT_PUBLIC_OIDC_REDIRECT_URI!,
      scope: 'openid profile email',
      code_challenge: generateCodeChallenge(), // PKCE
      code_challenge_method: 'S256',
    });
    
    window.location.href = `${process.env.NEXT_PUBLIC_OIDC_ISSUER_URL}/protocol/openid-connect/auth?${params}`;
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-900 text-white">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p>Проверка авторизации...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-900 text-white">
      <div className="text-center max-w-md p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">CLI Terminal</h1>
          <p className="text-gray-400">Подключение к удалённым серверам через SSH, RDP, VNC</p>
        </div>
        
        <button
          onClick={handleLogin}
          className="px-8 py-3 bg-blue-600 hover:bg-blue-700 rounded-lg text-lg font-medium transition-colors"
        >
          Войти через Keycloak
        </button>
        
        <p className="text-gray-500 text-sm mt-6">
          Вы будете перенаправлены на страницу авторизации Keycloak
        </p>
      </div>
    </div>
  );
}

// PKCE code challenge generation (см. задачу #09)
function generateCodeChallenge(): string {
  // TODO: реализовать генерацию code verifier/challenge
  return '';
}
```

### 2. Создать страницу callback

**Файл:** `apps/web/src/app/auth/callback/page.tsx`

```typescript
'use client';

import { useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/stores/auth.store';

export default function AuthCallbackPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const exchangeCode = useAuthStore((state) => state.exchangeCode);
  const { isLoading, error } = useAuthStore();

  useEffect(() => {
    const code = searchParams.get('code');
    const error = searchParams.get('error');
    
    if (error) {
      // Ошибка авторизации
      console.error('Auth error:', searchParams.get('error_description'));
      router.replace('/login?error=auth_failed');
      return;
    }
    
    if (code) {
      // Обменять code на tokens
      exchangeCode(code).catch((err) => {
        console.error('Failed to exchange code:', err);
        router.replace('/login?error=token_exchange_failed');
      });
    }
  }, [searchParams, exchangeCode, router]);

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-900 text-white">
      <div className="text-center">
        <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p>Вход...</p>
      </div>
    </div>
  );
}
```

### 3. Создать компонент UserMenu

**Файл:** `apps/web/src/components/UserMenu.tsx`

```typescript
'use client';

import { useState } from 'react';
import { useAuthStore } from '@/stores/auth.store';

export function UserMenu() {
  const { user, isAuthenticated, logout } = useAuthStore();
  const [isOpen, setIsOpen] = useState(false);

  if (!isAuthenticated || !user) return null;

  const handleLogout = async () => {
    await logout();
    // Редирект на Keycloak logout
    const logoutUrl = `${process.env.NEXT_PUBLIC_OIDC_ISSUER_URL}/protocol/openid-connect/logout`
      + `?client_id=${process.env.NEXT_PUBLIC_OIDC_CLIENT_ID}`
      + `&post_logout_redirect_uri=${process.env.NEXT_PUBLIC_OIDC_REDIRECT_URI}`;
    window.location.href = logoutUrl;
  };

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-2 text-gray-300 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
      >
        <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center text-white text-sm font-medium">
          {(user as any)?.email?.[0]?.toUpperCase() || 'U'}
        </div>
        <span className="text-sm hidden sm:block">
          {(user as any)?.email || 'User'}
        </span>
      </button>

      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />
          
          {/* Dropdown */}
          <div className="absolute right-0 mt-2 w-48 bg-gray-800 rounded-lg shadow-lg border border-gray-700 z-50">
            <div className="px-4 py-2 border-b border-gray-700">
              <p className="text-sm font-medium text-white">
                {(user as any)?.email || 'User'}
              </p>
              <p className="text-xs text-gray-400">
                {(user as any)?.preferred_username || 'user'}
              </p>
            </div>
            
            <button
              onClick={handleLogout}
              className="w-full text-left px-4 py-2 text-sm text-red-400 hover:bg-gray-700 transition-colors"
            >
              Выйти
            </button>
          </div>
        </>
      )}
    </div>
  );
}
```

### 4. Добавить UserMenu в layout

**Файл:** `apps/web/src/app/layout.tsx`

```typescript
import { UserMenu } from '@/components/UserMenu';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <div className="flex items-center justify-between px-4 py-2 bg-gray-900 border-b border-gray-800">
          <div className="flex items-center gap-4">
            <h1 className="text-lg font-bold text-white">CLI Terminal</h1>
          </div>
          <UserMenu />
        </div>
        {children}
      </body>
    </html>
  );
}
```

### 5. Обновить auth store

**Файл:** `apps/web/src/stores/auth.store.ts`

```typescript
import { create } from 'zustand';
import { generateCodeChallenge } from '@/lib/oidc';

export interface User {
  sub: string;
  email: string;
  preferred_username: string;
  email_verified: boolean;
}

export interface AuthState {
  // State
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;

  // Actions
  login: () => void;
  exchangeCode: (code: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshToken: () => Promise<void>;
  setUser: (user: User | null) => void;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,

  login: () => {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: process.env.NEXT_PUBLIC_OIDC_CLIENT_ID!,
      redirect_uri: process.env.NEXT_PUBLIC_OIDC_REDIRECT_URI!,
      scope: 'openid profile email',
      code_challenge: generateCodeChallenge(),
      code_challenge_method: 'S256',
    });
    
    window.location.href = `${process.env.NEXT_PUBLIC_OIDC_ISSUER_URL}/protocol/openid-connect/auth?${params}`;
  },

  exchangeCode: async (code: string) => {
    set({ isLoading: true, error: null });
    
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_OIDC_ISSUER_URL}/protocol/openid-connect/token`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: process.env.NEXT_PUBLIC_OIDC_REDIRECT_URI!,
            client_id: process.env.NEXT_PUBLIC_OIDC_CLIENT_ID!,
            code_verifier: localStorage.getItem('oidc_code_verifier') || '',
          }),
        }
      );

      if (!response.ok) {
        throw new Error('Failed to exchange code for tokens');
      }

      const data = await response.json();
      
      // Сохранить tokens в memory (не localStorage!)
      set({
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        user: {
          sub: data.id_token ? JSON.parse(atob(data.id_token.split('.')[1])).sub : '',
          email: data.id_token ? JSON.parse(atob(data.id_token.split('.')[1])).email : '',
          preferred_username: data.id_token ? JSON.parse(atob(data.id_token.split('.')[1])).preferred_username : '',
          email_verified: data.id_token ? JSON.parse(atob(data.id_token.split('.')[1])).email_verified : false,
        },
        isAuthenticated: true,
        isLoading: false,
        error: null,
      });

      // Очистить code_verifier
      localStorage.removeItem('oidc_code_verifier');
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Token exchange failed',
      });
      throw err;
    }
  },

  logout: async () => {
    set({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false });
  },

  refreshToken: async () => {
    const { refreshToken: currentRefresh } = get();
    if (!currentRefresh) return;

    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_OIDC_ISSUER_URL}/protocol/openid-connect/token`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: currentRefresh,
            client_id: process.env.NEXT_PUBLIC_OIDC_CLIENT_ID!,
          }),
        }
      );

      if (!response.ok) {
        throw new Error('Token refresh failed');
      }

      const data = await response.json();
      set({
        accessToken: data.access_token,
        refreshToken: data.refresh_token || currentRefresh,
      });
    } catch {
      // Refresh failed — logout
      set({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false });
    }
  },

  setUser: (user) => set({ user, isAuthenticated: !!user }),
  clearError: () => set({ error: null }),
}));
```

### 6. Добавить .env переменные

**Файл:** `apps/web/.env.local`

```env
NEXT_PUBLIC_OIDC_ISSUER_URL=http://localhost:8083/auth/realms/cli-terminal
NEXT_PUBLIC_OIDC_CLIENT_ID=api-layer
NEXT_PUBLIC_OIDC_REDIRECT_URI=http://localhost:3000/auth/callback
```

---

## Чек-лист

- [ ] Создать страницу /login
- [ ] Создать страницу /auth/callback
- [ ] Создать компонент UserMenu
- [ ] Добавить UserMenu в layout
- [ ] Обновить auth.store.ts с OIDC методами
- [ ] Добавить .env переменные
- [ ] Протестировать: login → редирект на Keycloak
- [ ] Протестировать: callback → обмен code на tokens
- [ ] Протестировать: UserMenu показывает email
- [ ] Протестировать: logout → редирект на Keycloak logout
- [ ] Протестировать: refresh token logic

---

## Технические детали

### Хранение токенов

**ВАЖНО:** Токены хранятся в memory (Zustand store), НЕ в localStorage. localStorage уязвим для XSS атак.

```
❌ localStorage.setItem('token', accessToken)  // XSS risk
✅ Zustand store (memory)                       // Safe
```

### Flow

```
1. Пользователь открывает /login
2. Редирект на Keycloak: /auth?response_type=code&...
3. Keycloak показывает форму логина
4. После успешного логина: редирект на /auth/callback?code=...
5. Фронтенд обменивает code на tokens (backend exchange)
6. tokens сохраняются в Zustand store (memory)
7. Редирект на /
```

### Безопасность

| Мера | Реализация |
|------|------------|
| Tokens in memory | Zustand store, не localStorage |
| PKCE | code_challenge + code_verifier |
| HTTPS | Production: только HTTPS |
| CORS | Настроить на бэкенде |
| CSRF | Keycloak обрабатывает автоматически |

### Подводные камни

1. **CORS** — Keycloak может блокировать запросы с localhost. Настроить CORS в Keycloak.
2. **Code verifier** — PKCE требует хранения code_verifier. Использовать sessionStorage (не localStorage).
3. **Token expiry** — access token истекает через 5-15 минут. Реализовать refresh token.
4. **SSR** — Next.js SSR не может получить code из URL. Использовать `useEffect` на клиенте.

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `apps/web/src/app/login/page.tsx` | Страница логина |
| `apps/web/src/app/auth/callback/page.tsx` | Callback страница |
| `apps/web/src/components/UserMenu.tsx` | Меню пользователя |

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `apps/web/src/stores/auth.store.ts` | Добавить OIDC методы |
| `apps/web/src/app/layout.tsx` | Добавить UserMenu |
| `apps/web/.env.local` | Добавить OIDC переменные |

---

## Оценка сложности

**Средняя.** Нужно реализовать страницу логина, callback и обновить auth store.

## Зависимые задачи

- frontend #09 (OIDC Flow) — PKCE generation

## Зависят от этой задачи

- frontend #10 (Auth Guard) — использовать auth store для проверки авторизации
