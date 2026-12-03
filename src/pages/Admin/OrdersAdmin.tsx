/**
 * @file OrdersAdmin — token-gated order list + detail at /admin/orders and
 * /admin/orders/:id (the latter is what the Telegram new-order notification
 * links to, see server/utils/telegram-bot.js — that page didn't exist before).
 * Talks to the existing, already admin-guarded REST endpoints in
 * server/routes/orders.js; no new server code needed.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { usePageTitle } from '../../lib/usePageTitle';
import { ImageLightbox } from '../../components/ImageLightbox/ImageLightbox';
import { AdminTokenGate } from './AdminTokenGate';
import { SavedConfigPreview } from './SavedConfigPreview';
import { useAdminAuth } from './useAdminAuth';
import { AdminNav } from './AdminNav';
import styles from './OrdersAdmin.module.css';

type OrderStatus = 'new' | 'processing' | 'confirmed' | 'in_work' | 'completed' | 'cancelled';

const STATUSES: readonly OrderStatus[] = ['new', 'processing', 'confirmed', 'in_work', 'completed', 'cancelled'];
const STATUS_LABEL: Record<OrderStatus, string> = {
  new: 'Новая',
  processing: 'В обработке',
  confirmed: 'Подтверждена',
  in_work: 'В работе',
  completed: 'Завершена',
  cancelled: 'Отменена',
};

/** Loosely typed — this is `cleanObject`-sanitised JSON from the client, not a DB schema. */
interface OrderMetadata {
  /** Human-readable rows of the configuration, as the customer saw them. */
  readonly summary?: readonly { readonly label: string; readonly value: string }[];
  /** The full `VamSelection` at submission time — enough to re-render the picture read-only. */
  readonly scene2d?: unknown;
}
interface Order {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: number | null;
  readonly clientNumber: number | null;
  readonly clientName: string;
  readonly clientPhone: string;
  readonly clientEmail: string | null;
  readonly clientAddress: string | null;
  readonly comment: string | null;
  readonly balconyType: string;
  readonly balconySize: number;
  readonly balconyShape: string;
  readonly screenshot: string | null;
  readonly metadata: OrderMetadata;
  readonly status: OrderStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

const DATE = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : DATE.format(d);
}

function isOrderStatus(v: unknown): v is OrderStatus {
  return typeof v === 'string' && (STATUSES as readonly string[]).includes(v);
}

/** Thin fetch wrapper for the admin-guarded orders API; calls `onUnauthorized` on a 401. */
async function adminFetch(url: string, onUnauthorized: () => Promise<void>, init?: RequestInit): Promise<Response | null> {
  const res = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: { ...(init?.headers ?? {}) },
  });
  if (res.status === 401) {
    await onUnauthorized();
    return null;
  }
  return res;
}

export function OrdersAdmin(): JSX.Element {
  const auth = useAdminAuth();
  if (!auth.authenticated) {
    return <AdminTokenGate title="Заказы" onAuthed={auth.login} checkingSession={auth.loading} />;
  }
  return <Panel onLogout={auth.logout} />;
}

function Panel({ onLogout }: { onLogout: () => Promise<void> }): JSX.Element {
  const { id } = useParams<{ id: string }>();
  return (
    <div className={styles.wrap}>
      <AdminNav onLogout={onLogout} />
      {id ? <OrderDetail id={id} onUnauthorized={onLogout} /> : <OrderList onUnauthorized={onLogout} />}
    </div>
  );
}

function OrderList({ onUnauthorized }: { onUnauthorized: () => Promise<void> }): JSX.Element {
  usePageTitle('Админ · Заказы');
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setOrders(null);
    setLoadError('');
    const qs = new URLSearchParams({ page: String(page), limit: '20' });
    if (status) qs.set('status', status);
    if (search.trim()) qs.set('search', search.trim());
    if (dateFrom) qs.set('dateFrom', dateFrom);
    if (dateTo) qs.set('dateTo', dateTo);
    adminFetch(`/api/orders?${qs}`, onUnauthorized).then(async (res) => {
      if (!res || cancelled) return;
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        orders?: Order[];
        pagination?: { pages?: number; total?: number };
      } | null;
      if (!data?.success) {
        setOrders([]);
        setLoadError('Не удалось загрузить заказы');
        return;
      }
      setOrders(data.orders ?? []);
      setPages(data.pagination?.pages ?? 1);
      setTotal(data.pagination?.total ?? 0);
    }).catch((loadFailure: unknown) => {
      if (cancelled) return;
      setOrders([]);
      setLoadError(loadFailure instanceof Error ? loadFailure.message : 'Ошибка загрузки заказов');
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, search, dateFrom, dateTo, page, reloadKey, onUnauthorized]);

  return (
    <div className={styles.body}>
      <div className={styles.toolbar}>
        <input
          className={styles.filterInput}
          type="search"
          value={search}
          placeholder="№ заказа, № клиента, имя, телефон, контакты…"
          aria-label="Поиск по всем данным заказа"
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
        />
        <select
          className={styles.select}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as OrderStatus | '');
            setPage(1);
          }}
        >
          <option value="">Все статусы</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <label className={styles.dateFilter}>С даты <input className={styles.filterInput} type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} /></label>
        <label className={styles.dateFilter}>По дату <input className={styles.filterInput} type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} /></label>
        <button className={styles.pageBtn} type="button" onClick={() => { setSearch(''); setDateFrom(''); setDateTo(''); setStatus(''); setPage(1); }}>
          Сбросить
        </button>
        {orders ? <span className={styles.count}>Всего: {total}</span> : null}
      </div>

      {!orders ? (
        <div className={styles.empty}>Загрузка…</div>
      ) : loadError ? (
        <div className={styles.empty} role="alert">
          <p>{loadError}</p>
          <button className={styles.pageBtn} type="button" onClick={() => setReloadKey((value) => value + 1)}>Повторить</button>
        </div>
      ) : orders.length === 0 ? (
        <div className={styles.empty}>Заказов пока нет.</div>
      ) : (
        <>
          <div className={styles.table} role="table">
            <div className={`${styles.row} ${styles.rowHead}`} role="row">
              <span>№ заказа</span>
              <span>Клиент</span>
              <span>Объект</span>
              <span>Статус</span>
              <span>Дата</span>
            </div>
            {orders.map((o) => (
              <Link key={o.id} to={`/admin/orders/${o.id}`} className={styles.rowLink}>
                <div className={styles.row} role="row">
                  <span>{o.orderNumber ? `№${o.orderNumber}` : o.orderId}</span>
                  <span className={styles.rowClient}>
                    <strong>{o.clientName}</strong>
                    <span>{o.clientPhone}</span>
                    {o.clientNumber ? <span>Клиент №{o.clientNumber}</span> : null}
                  </span>
                  <span>
                    {o.balconyType}
                    {o.balconySize > 0 ? `, ${o.balconySize} м²` : ''}
                  </span>
                  <span className={`${styles.badge} ${styles[`badge-${o.status}`] ?? ''}`}>{STATUS_LABEL[o.status] ?? o.status}</span>
                  <span>{formatDate(o.createdAt)}</span>
                </div>
              </Link>
            ))}
          </div>
          {pages > 1 ? (
            <div className={styles.pagination}>
              <button className={styles.pageBtn} type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                ← Назад
              </button>
              <span className={styles.count}>
                Стр. {page} из {pages}
              </span>
              <button className={styles.pageBtn} type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Вперёд →
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/** The configuration as the customer saw it — the rows Configurator.tsx's requestMeasure() sends. */
function MetadataSummary({ metadata }: { metadata: OrderMetadata }): JSX.Element {
  const rows = metadata.summary ?? [];
  if (!rows.length) {
    return <p className={styles.comment}>Конфигурация не сохранена вместе с заявкой.</p>;
  }
  return (
    <>
      {rows.map((r) => (
        <div className={styles.kv} key={r.label}>
          <span>{r.label}</span>
          <span>{r.value}</span>
        </div>
      ))}
    </>
  );
}

function OrderDetail({ id, onUnauthorized }: { id: string; onUnauthorized: () => Promise<void> }): JSX.Element {
  const navigate = useNavigate();
  const [order, setOrder] = useState<Order | null | undefined>(undefined);
  const [savingStatus, setSavingStatus] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // Older orders (pre-dating the current inline base64 capture) stored an
  // `/uploads/...` file reference; that file may no longer exist on disk —
  // fail quietly instead of showing a broken-image icon.
  const [screenshotFailed, setScreenshotFailed] = useState(false);

  const reload = useCallback(() => {
    setOrder(undefined);
    setScreenshotFailed(false);
    adminFetch(`/api/orders/${encodeURIComponent(id)}`, onUnauthorized).then(async (res) => {
      if (!res) return;
      if (!res.ok) {
        setOrder(null);
        return;
      }
      const data = (await res.json().catch(() => null)) as { success?: boolean; order?: Order } | null;
      setOrder(data?.success && data.order ? data.order : null);
    });
  }, [id, onUnauthorized]);

  useEffect(reload, [reload]);

  usePageTitle(order ? `Заказ ${order.orderId}` : 'Заказ');

  async function changeStatus(next: OrderStatus): Promise<void> {
    if (!order) return;
    setSavingStatus(true);
    setActionError(null);
    const res = await adminFetch(`/api/orders/${order.id}/status`, onUnauthorized, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    setSavingStatus(false);
    if (!res || !res.ok) {
      setActionError('Не удалось изменить статус');
      return;
    }
    setOrder({ ...order, status: next });
  }

  async function cancelOrder(): Promise<void> {
    if (!order) return;
    setCancelling(true);
    setActionError(null);
    const res = await adminFetch(`/api/orders/${order.id}/cancel`, onUnauthorized, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Отменено администратором' }),
    });
    setCancelling(false);
    if (!res || !res.ok) {
      setActionError('Не удалось отменить заказ');
      return;
    }
    setOrder({ ...order, status: 'cancelled' });
  }

  if (order === undefined) {
    return (
      <div className={styles.body}>
        <div className={styles.empty}>Загрузка…</div>
      </div>
    );
  }
  if (order === null) {
    return (
      <div className={styles.body}>
        <div className={styles.empty}>Заказ не найден.</div>
        <button className={styles.pageBtn} type="button" onClick={() => navigate('/admin/orders')}>
          ← К списку заказов
        </button>
      </div>
    );
  }

  return (
    <div className={styles.body}>
      <div className={styles.detailHead}>
        <Link to="/admin/orders" className={styles.barLink}>
          ← К списку
        </Link>
        <h2>Заказ {order.orderId}</h2>
        <span className={`${styles.badge} ${styles[`badge-${order.status}`] ?? ''}`}>{STATUS_LABEL[order.status] ?? order.status}</span>
        <span style={{ flex: 1 }} />
        <span className={styles.count}>Создан: {formatDate(order.createdAt)}</span>
      </div>

      <div className={styles.card}>
        <span className={styles.cardTitle}>Статус</span>
        <div className={styles.statusRow}>
          <select
            className={styles.select}
            value={order.status}
            disabled={savingStatus}
            onChange={(e) => {
              if (isOrderStatus(e.target.value)) void changeStatus(e.target.value);
            }}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          {order.status !== 'cancelled' ? (
            <button className={styles.cancelBtn} type="button" disabled={cancelling} onClick={() => void cancelOrder()}>
              {cancelling ? 'Отмена…' : 'Отменить заказ'}
            </button>
          ) : null}
          {savingStatus ? <span className={styles.saveHint}>Сохранение…</span> : null}
          {actionError ? <span className={styles.errorText}>{actionError}</span> : null}
        </div>
      </div>

      <div className={styles.detailGrid}>
        <div className={styles.card}>
          <span className={styles.cardTitle}>Клиент</span>
          <div className={styles.kv}>
            <span>Имя</span>
            <span>{order.clientName}</span>
          </div>
          {order.clientNumber ? <div className={styles.kv}><span>Номер клиента</span><span>№{order.clientNumber}</span></div> : null}
          <div className={styles.kv}>
            <span>Телефон</span>
            <span>
              <a href={`tel:${order.clientPhone}`}>{order.clientPhone}</a>
            </span>
          </div>
          {order.clientEmail ? (
            <div className={styles.kv}>
              <span>Email</span>
              <span>
                <a href={`mailto:${order.clientEmail}`}>{order.clientEmail}</a>
              </span>
            </div>
          ) : null}
          {order.clientAddress ? (
            <div className={styles.kv}>
              <span>Адрес</span>
              <span>{order.clientAddress}</span>
            </div>
          ) : null}
          {order.comment ? (
            <>
              <span className={styles.cardTitle} style={{ marginTop: 8 }}>
                Комментарий
              </span>
              <p className={styles.comment}>{order.comment}</p>
            </>
          ) : null}
        </div>

        <div className={styles.card}>
          <span className={styles.cardTitle}>Балкон</span>
          <div className={styles.kv}>
            <span>Тип</span>
            <span>{order.balconyType}</span>
          </div>
          {order.balconySize > 0 ? (
            <div className={styles.kv}>
              <span>Площадь</span>
              <span>{order.balconySize} м²</span>
            </div>
          ) : null}
          <div className={styles.kv}>
            <span>Форма остекления</span>
            <span>{order.balconyShape}</span>
          </div>
          <span className={styles.cardTitle} style={{ marginTop: 8 }}>
            Конфигурация
          </span>
          <MetadataSummary metadata={order.metadata ?? {}} />
        </div>
      </div>

      {order.screenshot && !screenshotFailed ? (
        <div className={styles.card}>
          <span className={styles.cardTitle}>Превью балкона</span>
          <button
            type="button"
            className={styles.screenshotButton}
            onClick={() => setPreview(order.screenshot!)}
            aria-label="Открыть превью балкона"
          >
            <img
              className={styles.screenshot}
              src={order.screenshot}
              alt="Превью конфигурации балкона"
              onError={() => setScreenshotFailed(true)}
            />
          </button>
        </div>
      ) : order.metadata?.scene2d ? (
        // No captured screenshot (older order, or the capture failed) — fall back to
        // re-rendering the saved configuration itself, read-only.
        <div className={styles.card}>
          <span className={styles.cardTitle}>Превью балкона (восстановлено из конфигурации)</span>
          <SavedConfigPreview scene2d={order.metadata.scene2d} fallback={<p className={styles.comment}>Не удалось восстановить превью — неизвестная или устаревшая конфигурация.</p>} />
        </div>
      ) : null}
      {preview ? (
        <ImageLightbox
          src={preview}
          alt="Превью конфигурации балкона"
          onClose={() => setPreview(null)}
        />
      ) : null}
    </div>
  );
}

