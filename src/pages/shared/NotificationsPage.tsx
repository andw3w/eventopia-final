import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { BellOff, CheckCheck, Trash2, Mail, MailOpen, BellRing } from 'lucide-react';
import type { NotificationType, Role } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { PageHeader, Tabs, EmptyState } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Field';
import { NOTIFY_META, resolveLink } from '@/lib/notifyMeta';
import { clearAllWithUndo, markAllReadWithUndo, markAlertsSeen } from '@/lib/alerts';
import { toast } from '@/store/toast';
import { cn, daysUntil, fmtDateTime, relTime, timeRange, fmtDate } from '@/lib/utils';
import { isUpcoming } from '@/lib/selectors';

export default function NotificationsPage({ role }: { role: Role }) {
  const me = useCurrentUser()!;
  const { notifications, registrations, events, markRead, deleteNotification, notify } = useData();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [type, setType] = useState<'all' | NotificationType>('all');
  const mine = useMemo(() => notifications.filter((n) => n.userId === me.id), [notifications, me.id]);
  const list = mine.filter((n) => (tab === 'all' || !n.read) && (type === 'all' || n.type === type));
  const unread = mine.filter((n) => !n.read).length;
  const types = [...new Set(mine.map((n) => n.type))];
  // Being on this page means you've seen what's here: the sidebar Alerts badge stays clear.
  useEffect(() => { markAlertsSeen(me.id); }, [me.id, mine.length]);

  const groups = useMemo(() => {
    const g: Record<string, typeof list> = {};
    list.forEach((n) => {
      const d = -daysUntil(n.createdAt.slice(0, 10));
      const k = d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 7 ? 'This week' : 'Earlier';
      (g[k] ??= []).push(n);
    });
    return Object.entries(g);
  }, [list]);

  const runReminders = () => {
    const mineRegs = registrations.filter((r) => r.userId === me.id && r.status === 'approved');
    let n = 0;
    mineRegs.forEach((r) => {
      const e = events.find((x) => x.id === r.eventId);
      if (e && isUpcoming(e) && daysUntil(e.date) <= 7) { n++; notify(me.id, 'reminder', `Reminder: ${e.title}`, `${daysUntil(e.date) === 0 ? 'Today' : fmtDate(e.date, 'EEE, MMM d')} · ${timeRange(e.startTime, e.endTime)}. Keep your QR ticket ready.`, '/participant/tickets'); }
    });
    if (role !== 'participant') {
      events.filter((e) => e.organizerId === me.id && isUpcoming(e) && daysUntil(e.date) <= 7).forEach((e) => { n++; notify(me.id, 'reminder', `Coming up: ${e.title}`, `${fmtDate(e.date, 'EEE, MMM d')} — review approvals, tasks and the scanner setup.`, `/${role}/events/${e.id}`); });
    }
    toast.info(n ? `${n} reminder(s) generated` : 'No events in the next 7 days', 'Reminders were added to the notification centre.');
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Notification center" title="Notifications" description="Alerts about registrations, approvals, schedule changes, tickets and more."
        actions={<>
          <Button variant="secondary" icon={<BellRing className="h-4 w-4" />} onClick={runReminders}>Check reminders</Button>
          <Button variant="secondary" icon={<CheckCheck className="h-4 w-4" />} onClick={() => markAllReadWithUndo(me.id)} disabled={!unread}>Mark all as read</Button>
        </>} />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Tabs value={tab} onChange={setTab} items={[{ value: 'all', label: 'All', count: mine.length }, { value: 'unread', label: 'Unread', count: unread }]} layoutId="notif-tab" />
        <Select value={type} onChange={(e) => setType(e.target.value as typeof type)} aria-label="Category" className="sm:ml-auto sm:w-56"><option value="all">All categories</option>{types.map((t) => <option key={t} value={t}>{NOTIFY_META[t].label}</option>)}</Select>
        {mine.length > 0 && <Button variant="ghost" className="text-danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => clearAllWithUndo(me.id)}>Clear all</Button>}
      </div>
      {!list.length ? (
        <div className="card"><EmptyState icon={BellOff} title={tab === 'unread' ? 'No unread notifications' : 'Nothing here yet'} message="Alerts about your events will appear here." /></div>
      ) : (
        <div className="space-y-6">
          {groups.map(([label, items]) => (
            <section key={label} aria-label={label}>
              <p className="eyebrow mb-2">{label}</p>
              <ul className="card divide-y divide-line/70 overflow-hidden">
                <AnimatePresence initial={false}>
                  {items.map((n) => {
                    const m = NOTIFY_META[n.type];
                    const to = resolveLink(n.link, role);
                    return (
                      <motion.li key={n.id} layout exit={{ opacity: 0, height: 0 }} className={cn('flex gap-3 p-4', !n.read && 'bg-lime/[0.07]')}>
                        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', m.color)}><m.icon className="h-[18px] w-[18px]" /></span>
                        <button className="min-w-0 flex-1 text-left" onClick={() => { markRead(n.id); if (to) navigate(to); }}>
                          <span className="flex flex-wrap items-center gap-2"><span className="font-semibold">{n.title}</span>{!n.read && <span className="h-2 w-2 rounded-full bg-brand" aria-label="Unread" />}<span className="text-[0.68rem] font-semibold uppercase tracking-wider text-muted">{m.label}</span></span>
                          <span className="mt-0.5 block text-sm text-muted">{n.message}</span>
                          <span className="mt-1 block text-xs text-muted/80" title={fmtDateTime(n.createdAt)}>{relTime(n.createdAt)}</span>
                        </button>
                        <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                          <Button variant="ghost" size="icon-sm" onClick={() => n.read ? useData.setState((s) => ({ notifications: s.notifications.map((x) => x.id === n.id ? { ...x, read: false } : x) })) : markRead(n.id)} aria-label={n.read ? 'Mark as unread' : 'Mark as read'} title={n.read ? 'Mark as unread' : 'Mark as read'}>{n.read ? <Mail className="h-4 w-4" /> : <MailOpen className="h-4 w-4" />}</Button>
                          <Button variant="ghost" size="icon-sm" onClick={() => deleteNotification(n.id)} aria-label="Delete notification" title="Delete"><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
