import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Inbox as InboxIcon, Mail, MailOpen, MessageSquareText } from 'lucide-react';
import { errorMessage } from '@/api';
import { Avatar, EmptyState, PageHeader } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { useData } from '@/store/data';
import { loadInbox } from '@/store/sync';
import { useCurrentUser } from '@/store/session';
import { toast } from '@/store/toast';
import { cn, fmtDateTime, relTime } from '@/lib/utils';

export default function OrganizerInbox() {
  const me = useCurrentUser()!;
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('message');
  const messages = useData((state) => state.inboxMessages);
  const notifications = useData((state) => state.notifications);
  const markRead = useData((state) => state.markInboxMessageRead);
  const markNotificationRead = useData((state) => state.markRead);
  const events = useData((state) => state.events);
  const [loaded, setLoaded] = useState(false);
  const sorted = useMemo(() => [...messages]
    .filter((message) => message.organizerId === me.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [messages, me.id]);
  const selected = sorted.find((message) => message.id === selectedId);
  const unread = sorted.filter((message) => !message.readAt).length;

  useEffect(() => {
    let active = true;
    loadInbox()
      .then(() => { if (active) setLoaded(true); })
      .catch((error) => {
        if (!active) return;
        setLoaded(true);
        toast.error('Inbox could not be refreshed', errorMessage(error));
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selected) return;
    if (!selected.readAt) markRead(selected.id, me.id);
    const link = `/organizer/inbox?message=${selected.id}`;
    notifications.filter((notification) => notification.link === link && !notification.read)
      .forEach((notification) => markNotificationRead(notification.id));
  }, [selected?.id, selected?.readAt, me.id, markRead, markNotificationRead, notifications]);

  const choose = (id: string) => setParams({ message: id });
  const backToList = () => setParams({});
  const titleOf = (eventId: string) => events.find((event) => event.id === eventId)?.title ?? 'Event';

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader eyebrow="Communication" title="Guest inbox" description={`${unread} unread message${unread === 1 ? '' : 's'} from guests.`} />
      <div className="grid gap-4 md:grid-cols-[minmax(17rem,0.8fr)_minmax(0,1.4fr)]">
        <section className={cn('overflow-hidden rounded-2xl border border-line bg-surface', selected && 'hidden md:block')} aria-label="Guest messages">
          {!sorted.length ? (
            <EmptyState icon={InboxIcon} title={loaded ? 'Your inbox is empty' : 'Loading inbox'} message={loaded ? 'Messages guests send from your public event pages will appear here.' : 'Checking for new guest messages…'} />
          ) : (
            <ul className="divide-y divide-line/70">
              {sorted.map((message) => (
                <li key={message.id}>
                  <button type="button" onClick={() => choose(message.id)} aria-current={selectedId === message.id ? 'true' : undefined}
                    className={cn('flex w-full gap-3 p-4 text-left transition hover:bg-surface2/70', selectedId === message.id && 'bg-surface2/70')}>
                    <Avatar name={message.senderName} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-semibold text-ink">{message.senderName}</span>
                        {!message.readAt && <span className="h-2 w-2 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted">{titleOf(message.eventId)}</span>
                      <span className="mt-1 block truncate text-sm text-muted">{message.message}</span>
                      <span className="mt-1 block text-xs text-muted/80" title={fmtDateTime(message.createdAt)}>{relTime(message.createdAt)}</span>
                    </span>
                    {message.readAt ? <MailOpen className="mt-1 h-4 w-4 shrink-0 text-muted" aria-label="Read" /> : <Mail className="mt-1 h-4 w-4 shrink-0 text-gold" aria-label="Unread" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={cn('min-h-[24rem] rounded-2xl border border-line bg-surface p-5 sm:p-7', !selected && 'hidden md:flex md:items-center md:justify-center')} aria-label="Message details">
          {selected ? (
            <article className="w-full">
              <button type="button" onClick={backToList} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-ink md:hidden">
                <ArrowLeft className="h-4 w-4" aria-hidden />All messages
              </button>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">{titleOf(selected.eventId)}</p>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-ink">{selected.senderName}</h2>
                  <a className="mt-1 inline-block text-sm font-medium text-gold-ink underline underline-offset-4 dark:text-champagne"
                    href={`mailto:${selected.senderEmail}?subject=${encodeURIComponent(`Re: ${titleOf(selected.eventId)}`)}`}>{selected.senderEmail}</a>
                </div>
                <Button variant="secondary" size="sm" icon={<Mail className="h-4 w-4" />}
                  onClick={() => window.location.assign(`mailto:${selected.senderEmail}?subject=${encodeURIComponent(`Re: ${titleOf(selected.eventId)}`)}`)}>
                  Reply by email
                </Button>
              </div>
              <p className="mt-5 text-xs text-muted" title={fmtDateTime(selected.createdAt)}>{fmtDateTime(selected.createdAt)}</p>
              <div className="mt-3 whitespace-pre-wrap rounded-2xl border border-line bg-bg/50 p-4 text-sm leading-relaxed text-ink" data-testid="inbox-message">
                {selected.message}
              </div>
            </article>
          ) : (
            <div className="text-center text-muted">
              <MessageSquareText className="mx-auto h-8 w-8 text-sage" aria-hidden />
              <p className="mt-3 font-semibold text-ink">Select a message</p>
              <p className="mt-1 text-sm">Guest messages will be saved here.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
