import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePageTitle } from '../../lib/usePageTitle';
import { AdminTokenGate } from './AdminTokenGate';
import { AdminNav } from './AdminNav';
import { useAdminAuth } from './useAdminAuth';
import styles from './AdminPanel.module.css';

type CallStatus = 'pending' | 'processed' | 'cancelled';
interface CallRequest {
  id: string;
  callNumber: number;
  clientNumber: number | null;
  name: string;
  phone: string;
  status: CallStatus;
  createdAt: string;
  processedAt: string | null;
}

const STATUSES: readonly CallStatus[] = ['pending', 'processed', 'cancelled'];
const STATUS_LABEL: Record<CallStatus, string> = {
  pending: 'Новая',
  processed: 'Обработана',
  cancelled: 'Отменена',
};

function callLabel(callNumber: number, fallbackId?: string): string {
  return Number.isSafeInteger(callNumber) ? `CALL-${String(callNumber).padStart(6, '0')}` : fallbackId || '—';
}

export function AdminCalls(): JSX.Element {
  const auth = useAdminAuth();
  if (!auth.authenticated) return <AdminTokenGate title="Заказы замера" onAuthed={auth.login} checkingSession={auth.loading} />;
  return <CallsPanel onLogout={auth.logout} />;
}

function CallsPanel({ onLogout }: { onLogout: () => Promise<void> }): JSX.Element {
  usePageTitle('Админ · Заказ замера');
  const [searchParams] = useSearchParams();
  const [calls, setCalls] = useState<CallRequest[]>([]);
  const [status, setStatus] = useState<CallStatus | ''>('');
  const [search, setSearch] = useState(searchParams.get('search') ?? '');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ page: String(page), limit: '20' });
    if (status) qs.set('status', status);
    if (search.trim()) qs.set('search', search.trim());
    if (dateFrom) qs.set('dateFrom', dateFrom);
    if (dateTo) qs.set('dateTo', dateTo);
    fetch(`/api/admin/call-requests?${qs}`, { credentials: 'same-origin' })
      .then(async (response) => {
        if (response.status === 401) {
          await onLogout();
          return;
        }
        const data = await response.json();
        if (!response.ok || !Array.isArray(data.calls)) throw new Error(data.error || 'Не удалось загрузить заявки');
        if (cancelled) return;
        setCalls(data.calls);
        setPages(data.pagination?.pages ?? 1);
        setTotal(data.pagination?.total ?? 0);
        setError('');
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'Ошибка загрузки заявок');
      });
    return () => { cancelled = true; };
  }, [status, search, dateFrom, dateTo, page, onLogout]);

  async function update(id: string, next: CallStatus): Promise<void> {
    try {
      const response = await fetch(`/api/admin/call-requests/${encodeURIComponent(id)}/status`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
      if (response.status === 401) {
        await onLogout();
        return;
      }
      if (!response.ok) throw new Error('Не удалось изменить статус заявки');
      setCalls((current) => current.map((call) => call.id === id ? { ...call, status: next } : call));
      setError('');
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Ошибка изменения статуса');
    }
  }

  function resetFilters(): void {
    setStatus('');
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  return (
    <div className={styles.wrap}>
      <AdminNav onLogout={onLogout} />
      <main className={styles.body}>
        <div className={styles.toolbar}>
          <input
            className={styles.filterInput}
            type="search"
            value={search}
            placeholder="№ заявки/звонка, № клиента, имя, телефон…"
            aria-label="Поиск по всем данным заявки"
            onChange={(event) => { setSearch(event.target.value); setPage(1); }}
          />
          <select className={styles.select} value={status} onChange={(event) => { setStatus(event.target.value as CallStatus | ''); setPage(1); }}>
            <option value="">Все статусы</option>
            {STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABEL[value]}</option>)}
          </select>
          <label className={styles.dateFilter}>С даты <input className={styles.filterInput} type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} /></label>
          <label className={styles.dateFilter}>По дату <input className={styles.filterInput} type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} /></label>
          <button className={styles.pageBtn} type="button" onClick={resetFilters}>Сбросить</button>
          <span className={styles.count}>Всего: {total}</span>
        </div>
        {error ? <p className={styles.chatError} role="alert">{error}</p> : null}
        {calls.length === 0 ? <div className={styles.empty}>Заявок по этим условиям не найдено.</div> : (
          <div className={styles.table}>
            <div className={`${styles.row} ${styles.rowHead} ${styles.callRow}`}>
              <span>№ заявки</span><span>№ клиента</span><span>Клиент</span><span>Телефон</span><span>Статус</span><span>Дата</span>
            </div>
            {calls.map((call) => (
              <div className={`${styles.row} ${styles.callRow}`} key={call.id}>
                <strong>{callLabel(call.callNumber, call.id)}</strong>
                <span>{call.clientNumber ? `№${call.clientNumber}` : '—'}</span>
                <strong>{call.name}</strong>
                <a href={`tel:${call.phone}`}>{call.phone}</a>
                <select
                  className={styles.select}
                  value={call.status}
                  onChange={(event) => {
                    if (STATUSES.includes(event.target.value as CallStatus)) void update(call.id, event.target.value as CallStatus);
                  }}
                  aria-label={`Статус заявки ${call.name}`}
                >
                  {STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABEL[value]}</option>)}
                </select>
                <time dateTime={call.createdAt}>{new Date(call.createdAt).toLocaleString('ru-RU')}</time>
              </div>
            ))}
          </div>
        )}
        {pages > 1 ? (
          <div className={styles.pagination}>
            <button className={styles.pageBtn} type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>← Назад</button>
            <span className={styles.count}>Стр. {page} из {pages}</span>
            <button className={styles.pageBtn} type="button" disabled={page >= pages} onClick={() => setPage((current) => current + 1)}>Вперёд →</button>
          </div>
        ) : null}
      </main>
    </div>
  );
}
