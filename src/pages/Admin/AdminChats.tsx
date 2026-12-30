import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ImageLightbox } from '../../components/ImageLightbox/ImageLightbox';
import { PaperclipIcon } from '../../components/icons';
import { usePageTitle } from '../../lib/usePageTitle';
import { AdminTokenGate } from './AdminTokenGate';
import { AdminNav } from './AdminNav';
import { useAdminAuth } from './useAdminAuth';
import styles from './AdminPanel.module.css';

interface ChatAttachment {
  name: string;
  url: string;
  size: number;
  mimeType: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'manager';
  content: string;
  attachments?: ChatAttachment[];
  createdAt: string;
}

interface ChatSession {
  id: string;
  chatNumber: number;
  visitorNumber: number | null;
  clientNumber: number | null;
  visitorName: string | null;
  visitorPhone: string | null;
  page: string;
  status: 'new' | 'processing' | 'answered' | 'closed';
  updatedAt: string;
  unreadCount: number;
  messages: ChatMessage[];
}

type ChatStatus = ChatSession['status'];
interface RelatedOrder { id: string; orderNumber: number; orderId: string; createdAt: string }
interface RelatedCall { id: string; callNumber: number; name: string; createdAt: string }
const CHAT_FILE_ACCEPT = '.xml,.pdf,.docx,.xlsx,.txt,.rtf,.odt,.jpg,.jpeg,.png,.tiff,.tif,.svg,.webp,.csv,.fb2,.epub,.mobi,.djvu';
const CHAT_EXTENSIONS = new Set(CHAT_FILE_ACCEPT.split(','));

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function chatTitle(session: ChatSession): string {
  return `Чат №${session.chatNumber}${session.visitorName ? ` · ${session.visitorName}` : ''}`;
}

function chatAvatarLabel(session: ChatSession): string {
  return session.visitorName?.[0]?.toUpperCase() || String(session.chatNumber);
}

const CHAT_STATUS_LABELS: Record<ChatStatus, string> = {
  new: 'Новый',
  processing: 'В работе',
  answered: 'Отвечен',
  closed: 'Закрыт',
};

export function AdminChats(): JSX.Element {
  const auth = useAdminAuth();
  if (!auth.authenticated) return <AdminTokenGate title="Чаты" onAuthed={auth.login} checkingSession={auth.loading} />;
  return <ChatsPanel onLogout={auth.logout} />;
}

function ChatsPanel({ onLogout }: { onLogout: () => Promise<void> }): JSX.Element {
  usePageTitle('Админ · Чаты');
  const { id } = useParams<{ id: string }>();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ChatStatus | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const query = new URLSearchParams({ page: String(page), limit: '50' });
      if (search.trim()) query.set('search', search.trim());
      if (status) query.set('status', status);
      if (dateFrom) query.set('dateFrom', dateFrom);
      if (dateTo) query.set('dateTo', dateTo);
      const response = await fetch(`/api/admin/chat-sessions?${query}`, { credentials: 'same-origin' });
      if (response.status === 401) {
        await onLogout();
        return;
      }
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.sessions)) {
        throw new Error(data.error || 'Не удалось загрузить список чатов');
      }

      let nextSessions = data.sessions as ChatSession[];
      if (id && nextSessions.some((session) => session.id === id)) {
        const readResponse = await fetch(`/api/admin/chat-sessions/${encodeURIComponent(id)}/read`, {
          method: 'POST',
          credentials: 'same-origin',
        });
        if (readResponse.status === 401) {
          await onLogout();
          return;
        }
        if (!readResponse.ok) throw new Error('Не удалось отметить чат прочитанным');
        nextSessions = nextSessions.map((session) =>
          session.id === id ? { ...session, unreadCount: 0 } : session,
        );
      }

      setSessions(nextSessions);
      setPages(data.pagination?.pages ?? 1);
      setTotal(data.pagination?.total ?? 0);
      setError('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Ошибка загрузки чатов');
    } finally {
      setLoading(false);
    }
  }, [id, page, search, status, dateFrom, dateTo, onLogout]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const selected = id ? sessions.find((session) => session.id === id) ?? null : null;
  const activeFilterCount = Number(Boolean(status)) + Number(Boolean(dateFrom)) + Number(Boolean(dateTo));

  return (
    <div className={`${styles.wrap} ${styles.chatPage}`}>
      <AdminNav onLogout={onLogout} />
      <main className={styles.chatBody}>
        <div className={`${styles.chatLayout} ${selected ? styles.chatLayoutSelected : styles.chatLayoutNoSelection}`}>
          <aside className={styles.chatSidebar} aria-label="Список чатов">
            <div className={styles.chatSidebarHead}>
              <strong>Чаты · {total}</strong>
              <span>{sessions.length}</span>
            </div>
            {error ? <p className={styles.chatError} role="alert">{error}</p> : null}
            <div className={styles.chatFilters}>
              <div className={styles.chatSearchRow}>
                <input className={styles.filterInput} type="search" value={search} placeholder="№ чата/клиента/заказа/звонка, имя, телефон…" aria-label="Поиск по чатам, посетителям и связанным записям" onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
                <button
                  className={styles.chatFilterToggle}
                  type="button"
                  aria-expanded={filtersExpanded}
                  aria-controls="chat-advanced-filters"
                  onClick={() => setFiltersExpanded((expanded) => !expanded)}
                >
                  Фильтры{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
                  <span aria-hidden="true">{filtersExpanded ? '⌃' : '⌄'}</span>
                </button>
              </div>
              <div className={styles.chatAdvancedFilters} id="chat-advanced-filters" hidden={!filtersExpanded}>
                <select className={styles.select} value={status} aria-label="Статус чата" onChange={(event) => { setStatus(event.target.value as ChatStatus | ''); setPage(1); }}>
                  <option value="">Все статусы</option>
                  <option value="new">Новый</option><option value="processing">В обработке</option>
                  <option value="answered">Отвечен</option><option value="closed">Закрыт</option>
                </select>
                <div className={styles.chatDateFilters}>
                  <input className={styles.filterInput} type="date" value={dateFrom} aria-label="Чаты с даты" onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} />
                  <input className={styles.filterInput} type="date" value={dateTo} aria-label="Чаты по дату" onChange={(event) => { setDateTo(event.target.value); setPage(1); }} />
                </div>
                <button className={styles.pageBtn} type="button" onClick={() => { setSearch(''); setStatus(''); setDateFrom(''); setDateTo(''); setPage(1); }}>Сбросить</button>
              </div>
            </div>
            <div className={styles.chatList}>
              {sessions.map((session) => {
                const lastMessage = session.messages[session.messages.length - 1];
                return (
                  <Link
                    key={session.id}
                    to={`/admin/chats/${session.id}`}
                    className={[
                      styles.chatListItem,
                      session.id === id ? styles.chatListItemActive : '',
                      session.unreadCount > 0 ? styles.chatListItemUnread : '',
                    ].join(' ')}
                    aria-current={session.id === id ? 'page' : undefined}
                  >
                    <div className={styles.chatAvatar}>{chatAvatarLabel(session)}</div>
                    <div className={styles.chatListContent}>
                      <div className={styles.chatListTop}>
                        <strong>{chatTitle(session)}</strong>
                        <time>{new Date(session.updatedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</time>
                      </div>
                      <div className={styles.chatListBottom}>
                        <span>
                          {lastMessage
                            ? `${lastMessage.role === 'manager' ? 'Вы: ' : ''}${lastMessage.content || 'Вложение'}`
                            : 'Нет сообщений'}
                        </span>
                        {session.unreadCount > 0 ? (
                          <small className={styles.unreadBadge} aria-label={`${session.unreadCount} непрочитанных`}>
                            {session.unreadCount}
                          </small>
                        ) : null}
                      </div>
                    </div>
                  </Link>
                );
              })}
              {!loading && sessions.length === 0 ? <p className={styles.chatListEmpty}>Пока нет чатов</p> : null}
              {loading && sessions.length === 0 ? <p className={styles.chatListEmpty}>Загрузка чатов…</p> : null}
            </div>
            {pages > 1 ? <div className={styles.chatPagination}>
              <button className={styles.pageBtn} type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>←</button>
              <span>{page} / {pages}</span>
              <button className={styles.pageBtn} type="button" disabled={page >= pages} onClick={() => setPage((current) => current + 1)}>→</button>
            </div> : null}
          </aside>
          {selected ? (
            <ChatDetail
              key={selected.id}
              session={selected}
              onUnauthorized={onLogout}
              onRefresh={refresh}
              onSessionChange={(nextSession) => {
                setSessions((current) => current.map((item) => item.id === nextSession.id ? nextSession : item));
              }}
            />
          ) : (
            <section className={styles.chatMain}>
              <div className={styles.chatWelcome}>
                <span aria-hidden="true">✉</span>
                <strong>{loading ? 'Загрузка чатов…' : id ? 'Чат не найден' : 'Выберите чат'}</strong>
                <p>{id ? 'Выберите переписку из списка слева.' : 'Список переписок слева обновляется автоматически.'}</p>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

function ChatDetail({
  session,
  onUnauthorized,
  onRefresh,
  onSessionChange,
}: {
  session: ChatSession;
  onUnauthorized: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onSessionChange: (session: ChatSession) => void;
}): JSX.Element {
  const [input, setInput] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<ChatAttachment | null>(null);
  const [error, setError] = useState('');
  const [related, setRelated] = useState<{ orders: RelatedOrder[]; calls: RelatedCall[] } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const messages = messagesRef.current;
    if (messages) messages.scrollTop = messages.scrollHeight;
  }, [session.messages]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/chat-sessions/${encodeURIComponent(session.id)}/related`, {
      credentials: 'same-origin',
    }).then(async (response) => {
      if (response.status === 401) {
        await onUnauthorized();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Не удалось загрузить связанные записи');
      if (!cancelled) setRelated({ orders: data.orders ?? [], calls: data.calls ?? [] });
    }).catch((loadError: unknown) => {
      if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить связанные записи');
    });
    return () => { cancelled = true; };
  }, [session.id, onUnauthorized]);

  async function send(): Promise<void> {
    if (!input.trim() && selectedFiles.length === 0) return;
    const body = new FormData();
    body.set('content', input.trim());
    selectedFiles.slice(0, 5).forEach((file) => body.append('files', file));
    try {
      const response = await fetch(`/api/admin/chat-sessions/${encodeURIComponent(session.id)}/messages`, {
        method: 'POST',
        credentials: 'same-origin',
        body,
      });
      if (response.status === 401) {
        await onUnauthorized();
        return;
      }
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.message) throw new Error(data?.error || 'Не удалось отправить ответ');
      onSessionChange({
        ...session,
        status: 'answered',
        unreadCount: 0,
        updatedAt: data.message.createdAt,
        messages: [...session.messages, data.message],
      });
      setInput('');
      setSelectedFiles([]);
      setError('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onRefresh();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Не удалось отправить ответ');
    }
  }

  async function setChatStatus(status: ChatStatus): Promise<void> {
    try {
      const response = await fetch(`/api/admin/chat-sessions/${encodeURIComponent(session.id)}/status`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (response.status === 401) {
        await onUnauthorized();
        return;
      }
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Не удалось изменить статус');
      onSessionChange({ ...session, status });
      setError('');
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : 'Не удалось изменить статус');
    }
  }

  function addFiles(files: File[]): void {
    setSelectedFiles((current) => {
      const next = [...current];
      for (const file of files) {
        const dot = file.name.lastIndexOf('.');
        const extension = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
        if (next.length >= 5 || file.size > 10 * 1024 * 1024 || !CHAT_EXTENSIONS.has(extension)) continue;
        if (!next.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) {
          next.push(file);
        }
      }
      return next;
    });
  }

  return (
    <section className={styles.chatMain}>
      <header className={styles.chatSelectedHead}>
        <Link className={styles.chatBack} to="/admin/chats" aria-label="К списку чатов">‹</Link>
        <div className={styles.chatAvatar}>{chatAvatarLabel(session)}</div>
        <div className={styles.chatSelectedInfo}>
          <strong>{chatTitle(session)}</strong>
          <span>Клиент №{session.clientNumber ?? '—'} · {session.visitorPhone || 'Телефон не указан'} · {session.page}</span>
        </div>
        <div className={styles.status}>
          {(['new', 'processing', 'answered', 'closed'] as const).map((status) => (
            <button type="button" key={status} aria-pressed={session.status === status} onClick={() => void setChatStatus(status)}>
              {CHAT_STATUS_LABELS[status]}
            </button>
          ))}
        </div>
      </header>
      <div className={styles.chatRelated}>
        <strong>Заказы и заявки этого клиента</strong>
        {related === null ? <span>Загрузка…</span> : (
          <div className={styles.chatRelatedLinks}>
            {related.orders.map((order) => <Link key={order.id} to={`/admin/orders/${encodeURIComponent(order.id)}`}>Заказ №{order.orderNumber}</Link>)}
            {related.calls.map((call) => {
              const label = `CALL-${String(call.callNumber).padStart(6, '0')}`;
              return <Link key={call.id} to={`/admin/calls?search=${encodeURIComponent(label)}`}>Звонок {label}</Link>;
            })}
            {related.orders.length === 0 && related.calls.length === 0 ? <span>Связанных записей нет</span> : null}
          </div>
        )}
      </div>
      <div className={styles.messages} ref={messagesRef} aria-live="polite">
        {session.messages.map((message) => (
          <div key={message.id} className={`${styles.message} ${message.role === 'manager' ? styles.manager : ''}`}>
            {message.content ? <p>{message.content}</p> : null}
            {message.attachments?.map((attachment) => attachment.mimeType.startsWith('image/') ? (
              <button
                key={attachment.url}
                className={styles.adminImageLink}
                type="button"
                onClick={() => setPreview(attachment)}
                title="Открыть фотографию"
              >
                <img className={styles.adminAttachmentImage} src={attachment.url} alt={attachment.name} loading="lazy" />
              </button>
            ) : (
              <div key={attachment.url} className={styles.adminFileCard}>
                <PaperclipIcon size={20} aria-hidden="true" />
                <a href={attachment.url} target="_blank" rel="noopener noreferrer" title={`Открыть ${attachment.name}`}>
                  <strong>{attachment.name}</strong><small>{formatFileSize(attachment.size)}</small>
                </a>
                <a className={styles.adminDownload} href={`${attachment.url}?download=1`} download title="Скачать файл" aria-label={`Скачать ${attachment.name}`}>↓</a>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className={styles.reply}>
        {error ? <p className={styles.chatError} role="alert">{error}</p> : null}
        <input
          ref={fileInputRef}
          className={styles.fileInput}
          type="file"
          accept={CHAT_FILE_ACCEPT}
          multiple
          onChange={(event) => addFiles(Array.from(event.target.files ?? []))}
        />
        <button type="button" onClick={() => fileInputRef.current?.click()} title="Прикрепить файл" aria-label="Прикрепить файл">
          <PaperclipIcon size={21} aria-hidden="true" />
        </button>
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void send();
            }
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files);
            if (files.length) {
              event.preventDefault();
              addFiles(files.map((file, index) => file.name
                ? file
                : new File([file], `изображение-${Date.now()}-${index + 1}.png`, { type: file.type || 'image/png' })));
            }
          }}
          placeholder={selectedFiles.length ? `Выбрано файлов: ${selectedFiles.length}` : 'Ответ посетителю…'}
          aria-label="Ответ посетителю"
        />
        <button type="button" onClick={() => void send()} disabled={!input.trim() && selectedFiles.length === 0}>Ответить</button>
      </div>
      {preview ? <ImageLightbox src={preview.url} alt={preview.name} onClose={() => setPreview(null)} /> : null}
    </section>
  );
}
