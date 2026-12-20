# OIDC Flow — Auth Code + PKCE, refresh tokens, auto-refresh

## Описание

Реализовать полный OIDC Auth Code Flow с PKCE на фронтенде. Включая: генерацию code verifier/challenge, обмен code на tokens, refresh token logic, авто-обновление токенов перед истечением, обработку ошибок авторизации.

## Приоритет

🔴 **Критический** — без OIDC flow нет авторизации

## Статус

⏳ **Не начато**

---

## Что нужно сделать

### 1. Создать библиотеку OIDC

**Файл:** `apps/web/src/lib/oidc.ts`

```typescript
/**
 * OIDC Auth Code Flow with PKCE
 * 
 * Flow:
 * 1. Generate code_verifier (random string)
 * 2. Derive code_challenge from verifier (SHA256 → base64url)
 * 3. Redirect to Keycloak with code_challenge
 * 4. Keycloak redirects back with authorization_code
 * 5. Exchange code + code_verifier for tokens
 * 6. Store tokens in memory
 * 7. Auto-refresh before expiry
 */

// PKCE
export function generateCodeVerifier(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return base64url(array);
}

export function generateCodeChallenge(verifier: string): string {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  
  return crypto.subtle.digest('SHA-256', data)
    .then(hash => base64url(new Uint8Array(hash)))
    .catch(() => {
      // Fallback для SSR
      return verifier.slice(0, 43);
    });
}

function base64url(buffer: Uint8Array): string {
  let binary = '';
  for (const byte of buffer) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

// Token management
export interface OIDCTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix timestamp
  idToken: string;
}

export async function exchangeCodeForTokens(
  code: string,
  codeVerifier: string,
  issuerUrl: string
): Promise<OIDCTokens> {
  const response = await fetch(
    `${issuerUrl}/protocol/openid-connect/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectURI(),
        client_id: getClientID(),
        code_verifier: codeVerifier,
      }),
    }
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new OIDCError(
      error.error || 'token_exchange_failed',
      error.error_description || 'Failed to exchange code for tokens'
    );
  }

  const data = await response.json();
  const expiresIn = data.expires_in || 300; // 5 минут по умолчанию

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + expiresIn * 1000,
    idToken: data.id_token,
  };
}

export async function refreshAccessToken(
  refreshToken: string,
  issuerUrl: string
): Promise<OIDCTokens> {
  const response = await fetch(
    `${issuerUrl}/protocol/openid-connect/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: getClientID(),
      }),
    }
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new OIDCError(
      error.error || 'token_refresh_failed',
      error.error_description || 'Failed to refresh token'
    );
  }

  const data = await response.json();
  const expiresIn = data.expires_in || 300;

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || refreshToken,
    expiresAt: Date.now() + expiresIn * 1000,
    idToken: data.id_token || '',
  };
}

// Auto-refresh
export function useTokenAutoRefresh(tokens: OIDCTokens | null, onExpired: () => void) {
  useEffect(() => {
    if (!tokens) return;

    const timeUntilExpiry = tokens.expiresAt - Date.now();
    
    // Refresh за 1 минуту до истечения
    const refreshDelay = Math.max(0, timeUntilExpiry - 60000);
    
    const timer = setTimeout(async () => {
      try {
        const newTokens = await refreshAccessToken(tokens.refreshToken, getIssuerURL());
        // Обновить store
        window.dispatchEvent(new CustomEvent('oidc:tokens-updated', { detail: newTokens }));
      } catch (err) {
        // Refresh failed — logout
        onExpired();
      }
    }, refreshDelay);

    return () => clearTimeout(timer);
  }, [tokens?.expiresAt, onExpired]);
}

// ID Token parsing
export function parseIDToken(idToken: string): Record<string, unknown> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid ID token');
  }
  return JSON.parse(atob(parts[1]));
}

// Error class
export class OIDCError extends Error {
  constructor(
    public code: string,
    message: string
  ) {
    super(message);
    this.name = 'OIDCError';
  }
}

// Helpers
function getIssuerURL(): string {
  return process.env.NEXT_PUBLIC_OIDC_ISSUER_URL || '';
}

function getClientID(): string {
  return process.env.NEXT_PUBLIC_OIDC_CLIENT_ID || '';
}

function getRedirectURI(): string {
  return process.env.NEXT_PUBLIC_OIDC_REDIRECT_URI || '';
}
```

### 2. Обновить auth store с full OIDC

**Файл:** `apps/web/src/stores/auth.store.ts`

```typescript
import { create } from 'zustand';
import {
  generateCodeVerifier,
  generateCodeChallenge,
  exchangeCodeForTokens,
  refreshAccessToken,
  parseIDToken,
  useTokenAutoRefresh,
  OIDCError,
} from '@/lib/oidc';

export interface User {
  sub: string;
  email: string;
  preferred_username: string;
  email_verified: boolean;
}

interface AuthState {
  // State
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: number | null;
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
  hasExpired: () => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  expiresAt: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,

  login: () => {
    const codeVerifier = generateCodeVerifier();
    const codeChallengePromise = generateCodeChallenge(codeVerifier);
    
    // Сохранить code_verifier в sessionStorage
    sessionStorage.setItem('oidc_code_verifier', codeVerifier);

    codeChallengePromise.then((codeChallenge) => {
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: process.env.NEXT_PUBLIC_OIDC_CLIENT_ID!,
        redirect_uri: process.env.NEXT_PUBLIC_OIDC_REDIRECT_URI!,
        scope: 'openid profile email',
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
      
      window.location.href = `${process.env.NEXT_PUBLIC_OIDC_ISSUER_URL}/protocol/openid-connect/auth?${params}`;
    });
  },

  exchangeCode: async (code: string) => {
    set({ isLoading: true, error: null });
    
    try {
      const codeVerifier = sessionStorage.getItem('oidc_code_verifier');
      if (!codeVerifier) {
        throw new Error('No code verifier found');
      }

      const tokens = await exchangeCodeForTokens(code, codeVerifier, process.env.NEXT_PUBLIC_OIDC_ISSUER_URL!);
      
      // Parse ID token for user info
      const claims = tokens.idToken ? parseIDToken(tokens.idToken) : {};

      set({
        user: {
          sub: (claims.sub as string) || '',
          email: (claims.email as string) || '',
          preferred_username: (claims.preferred_username as string) || '',
          email_verified: (claims.email_verified as boolean) || false,
        },
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        isAuthenticated: true,
        isLoading: false,
        error: null,
      });

      // Очистить code_verifier
      sessionStorage.removeItem('oidc_code_verifier');

      // Запустить авто-обновление
      startAutoRefresh();
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof OIDCError ? err.message : 'Token exchange failed',
      });
      throw err;
    }
  },

  logout: async () => {
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      expiresAt: null,
      isAuthenticated: false,
    });
    
    // Редирект на Keycloak logout
    const logoutUrl = `${process.env.NEXT_PUBLIC_OIDC_ISSUER_URL}/protocol/openid-connect/logout`
      + `?client_id=${process.env.NEXT_PUBLIC_OIDC_CLIENT_ID}`
      + `&post_logout_redirect_uri=${process.env.NEXT_PUBLIC_OIDC_REDIRECT_URI}`;
    window.location.href = logoutUrl;
  },

  refreshToken: async () => {
    const { refreshToken: currentRefresh, expiresAt } = get();
    if (!currentRefresh) return;

    try {
      const tokens = await refreshAccessToken(currentRefresh, process.env.NEXT_PUBLIC_OIDC_ISSUER_URL!);
      
      set({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
      });
    } catch {
      // Refresh failed — logout
      set({
        user: null,
        accessToken: null,
        refreshToken: null,
        expiresAt: null,
        isAuthenticated: false,
      });
    }
  },

  hasExpired: () => {
    const { expiresAt } = get();
    if (!expiresAt) return true;
    return Date.now() >= expiresAt - 60000; // 1 минута буфер
  },

  setUser: (user) => set({ user, isAuthenticated: !!user }),
  clearError: () => set({ error: null }),
}));

// Auto-refresh logic
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

function startAutoRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer);
  
  const scheduleRefresh = () => {
    const { expiresAt } = useAuthStore.getState();
    if (!expiresAt) return;
    
    const timeUntilExpiry = expiresAt - Date.now();
    const refreshDelay = Math.max(0, timeUntilExpiry - 60000); // за 1 минуту
    
    refreshTimer = setTimeout(async () => {
      await useAuthStore.getState().refreshToken();
      scheduleRefresh(); // Перепланировать после refresh
    }, refreshDelay);
  };
  
  scheduleRefresh();
}

// Listen for tokens-updated events (from other tabs)
window.addEventListener('oidc:tokens-updated', () => {
  // Обновить state из другого таба
  startAutoRefresh();
});
```

### 3. Создать hook для получения токена

**Файл:** `apps/web/src/hooks/useAuthToken.ts`

```typescript
import { useEffect, useCallback } from 'react';
import { useAuthStore } from '@/stores/auth.store';

/**
 * Возвращает текущий access token.
 * Если токен истекает — автоматически обновляет.
 */
export function useAuthToken(): string | null {
  const accessToken = useAuthStore((state) => state.accessToken);
  const refreshToken = useAuthStore.use.refreshToken();
  const hasExpired = useAuthStore.use.hasExpired();

  useEffect(() => {
    if (hasExpired()) {
      refreshToken();
    }
  }, [hasExpired, refreshToken]);

  return accessToken;
}
```

### 4. Добавить .env переменные

**Файл:** `apps/web/.env.local`

```env
# OIDC / Keycloak
NEXT_PUBLIC_OIDC_ISSUER_URL=http://localhost:8083/auth/realms/cli-terminal
NEXT_PUBLIC_OIDC_CLIENT_ID=api-layer
NEXT_PUBLIC_OIDC_REDIRECT_URI=http://localhost:3000/auth/callback
```

---

## Чек-лист

- [ ] Создать `src/lib/oidc.ts` с PKCE генерацией
- [ ] Реализовать `exchangeCodeForTokens`
- [ ] Реализовать `refreshAccessToken`
- [ ] Добавить авто-обновление токенов
- [ ] Обновить auth.store.ts с full OIDC
- [ ] Создать hook `useAuthToken`
- [ ] Добавить .env переменные
- [ ] Протестировать: PKCE code verifier/challenge
- [ ] Протестировать: обмен code на tokens
- [ ] Протестировать: refresh token
- [ ] Протестировать: auto-refresh перед истечением
- [ ] Протестировать: refresh failed → logout

---

## Технические детали

### PKCE (Proof Key for Code Exchange)

**Зачем:** Предотвращает authorization code interception атаки. Обязателен для public clients (SPA).

```
1. Генерация:
   code_verifier = random 32 bytes → base64url (43-128 chars)
   code_challenge = base64url(SHA256(code_verifier))

2. Authorization request:
   GET /auth?code_challenge=XXX&code_challenge_method=S256

3. Token exchange:
   POST /token
   code=XXX&code_verifier=YYY
```

### Refresh token strategy

| Параметр | Значение |
|----------|----------|
| Access token TTL | 5 минут |
| Refresh token TTL | 24 часа |
| Refresh trigger | За 1 минуту до истечения |
| Refresh failed | Logout |

### Auto-refresh flow

```
1. Auth → tokens received, expiresAt set
2. Timer scheduled: refresh at (expiresAt - 60s)
3. Timer fires → refreshAccessToken()
4. New tokens received → update store, reschedule timer
5. Repeat until user logs out or refresh fails
```

### Ошибки

| Ошибка | Причина | Действие |
|--------|---------|----------|
| `invalid_grant` | Code использован/истёк | Перенаправить на login |
| `invalid_request` | Bad request format | Логирование ошибки |
| `unauthorized_client` | Wrong client_id | Проверить config |
| `access_denied` | User denied consent | Показать сообщение |
| `interaction_required` | Session expired | Перенаправить на login |

---

## Файлы для создания

| Файл | Описание |
|------|----------|
| `apps/web/src/lib/oidc.ts` | OIDC библиотека (PKCE, tokens, refresh) |
| `apps/web/src/hooks/useAuthToken.ts` | Hook для получения токена |

## Файлы для изменения

| Файл | Изменение |
|------|-----------|
| `apps/web/src/stores/auth.store.ts` | Добавить full OIDC flow |
| `apps/web/.env.local` | Добавить OIDC переменные |

---

## Оценка сложности

**Высокая.** Нужно правильно реализовать PKCE, token refresh и auto-refresh. Ошибки в OIDC flow могут привести к утечкам токенов.

## Зависимые задачи

- Нет

## Зависят от этой задачи

- frontend #08 (Auth Page) — использовать PKCE для login
- frontend #10 (Auth Guard) — использовать token для API/WebSocket
