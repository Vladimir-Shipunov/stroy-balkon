/**
 * @file AdminTokenGate — shared login form for every `/admin/*` page.
 * Authenticates against the real server-side `ADMIN_API_TOKEN` and lets the
 * server issue an HttpOnly session cookie. The token is never persisted in the
 * browser; without server configuration the guard remains fail-closed.
 */
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../../components/Header/Logo';
import styles from './AdminTokenGate.module.css';

interface AdminTokenGateProps {
  readonly title: string;
  readonly onAuthed: (token: string) => Promise<void>;
  readonly checkingSession?: boolean;
}

export function AdminTokenGate({ title, onAuthed, checkingSession = false }: AdminTokenGateProps): JSX.Element {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function submit(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!value.trim()) return;
    setChecking(true);
    setError(null);
    try {
      await onAuthed(value.trim());
      setValue('');
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Не удалось выполнить вход.');
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className={styles.gate}>
      <form className={styles.gateCard} onSubmit={submit}>
        <Logo />
        <h1 className={styles.gateTitle}>{title}</h1>
        <p className={styles.gateSub}>
          {checkingSession ? 'Проверяем сохранённый вход…' : <>Введите административный токен (см. <code>ADMIN_API_TOKEN</code> в <code>.env</code>).</>}
        </p>
        <input
          className={styles.input}
          type="password"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          placeholder="Токен администратора"
          autoComplete="off"
          autoFocus
          disabled={checking || checkingSession}
        />
        {error ? <p className={styles.error}>{error}</p> : null}
        <button className="btn btn--primary" type="submit" disabled={checking || checkingSession}>
          {checking || checkingSession ? 'Проверка…' : 'Войти'}
        </button>
        <Link to="/" className={styles.backLink}>
          ← На сайт
        </Link>
      </form>
    </div>
  );
}
