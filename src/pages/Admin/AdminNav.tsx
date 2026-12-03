import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Logo } from '../../components/Header/Logo';
import styles from './AdminPanel.module.css';

export function AdminNav({ onLogout }: { onLogout: () => Promise<void> }): JSX.Element {
  const location = useLocation();
  const [logoutError, setLogoutError] = useState('');
  const links = [
    ['Заказы', '/admin/orders'],
    ['Заказ замера', '/admin/calls'],
    ['Чаты', '/admin/chats'],
  ] as const;
  async function logout(): Promise<void> {
    setLogoutError('');
    try {
      await onLogout();
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Не удалось выйти из админ-панели.');
    }
  }

  return (
    <header className={styles.bar}>
      <Link to="/" aria-label="На главную"><Logo /></Link>
      <nav className={styles.nav} aria-label="Разделы админ-панели">
        {links.map(([label, href]) => (
          <Link key={href} to={href} className={`${styles.navLink} ${location.pathname.startsWith(href) ? styles.active : ''}`}>
            {label}
          </Link>
        ))}
      </nav>
      <span className={styles.spacer} />
      {logoutError ? <span className={styles.chatError} role="alert">{logoutError}</span> : null}
      <button type="button" className={styles.navLink} onClick={() => void logout()}>Выйти</button>
    </header>
  );
}
