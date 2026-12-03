/**
 * Browser admin auth is kept in a server-issued HttpOnly cookie. The raw
 * administrator token is only used for the login request and is never stored
 * in browser storage or returned by the session endpoint.
 */
import { useCallback, useEffect, useState } from 'react';

export interface AdminAuth {
  readonly authenticated: boolean;
  readonly loading: boolean;
  readonly login: (token: string) => Promise<void>;
  readonly logout: () => Promise<void>;
}

export function useAdminAuth(): AdminAuth {
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/session', { credentials: 'same-origin' })
      .then((response) => {
        if (!cancelled) setAuthenticated(response.ok);
      })
      .catch(() => {
        if (!cancelled) setAuthenticated(false);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  const login = useCallback(async (token: string): Promise<void> => {
    const response = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    if (!response.ok) {
      if (response.status === 503) throw new Error('Администрирование не настроено на сервере — задайте ADMIN_API_TOKEN в .env.');
      if (response.status === 401) throw new Error('Неверный токен.');
      if (response.status === 429) throw new Error('Слишком много попыток входа. Попробуйте позже.');
      throw new Error('Не удалось выполнить вход.');
    }
    setAuthenticated(true);
    setLoading(false);
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    const response = await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
    if (!response.ok) throw new Error('Не удалось завершить сеанс администратора.');
    setAuthenticated(false);
  }, []);

  return { authenticated, loading, login, logout };
}
