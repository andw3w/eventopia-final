import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ScrollText, Search } from 'lucide-react';
import type { Activity } from '@/types';
import { useData } from '@/store/data';
import { dataApi, isApiConfigured } from '@/api';
import { isAbortError } from '@/api/client';
import { settled } from '@/store/sync';
import { toast } from '@/store/toast';
import { PageHeader, EmptyState, Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { downloadText, fmtDate, toCSV } from '@/lib/utils';
import { Chips, Pill } from './kit';

const TYPES: Activity['type'][] = ['user', 'event', 'registration', 'attendance', 'system', 'budget', 'venue', 'task', 'evaluation', 'certificate'];
const PAGE = 40;

type Filters = { role: string; type: string; q: string };

/**
 * The log grows without bound, so with a server it is read one page at a time (`GET /workspace/activity`):
 * filters and search run on the server, "Show more" fetches the next cursor page. Without a server the in-memory
 * list is used as before.
 */
function usePagedActivity(f: Filters, localRows: Activity[]) {
  const [state, setState] = useState<{ items: Activity[]; next: string | null; total: number; ready: boolean }>({ items: [], next: null, total: 0, ready: false });
  const [loadingMore, setLoadingMore] = useState(false);
  const ctrlRef = useRef<AbortController | null>(null);
  const logLength = useData((s) => s.activities.length); // a change made on this screen: refresh page one
  const key = JSON.stringify(f);
  useEffect(() => {
    if (!isApiConfigured) return;
    const ctrl = new AbortController();
    ctrlRef.current?.abort();
    ctrlRef.current = ctrl;
    // Typing waits for a pause; the previous search is cancelled, so an older answer can never replace a newer one.
    const t = setTimeout(async () => {
      try {
        await settled(); // changes made here reach the server before we read the log back
        const page = await dataApi.activity({ ...f, limit: PAGE }, ctrl.signal);
        if (!ctrl.signal.aborted) setState({ items: page.items, next: page.nextCursor, total: page.total, ready: true });
      } catch (err) { if (!isAbortError(err) && !ctrl.signal.aborted) { setState((s) => ({ ...s, ready: true })); toast.error('Couldn’t load the audit log'); } }
    }, f.q ? 250 : 0);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [key, logLength]); // eslint-disable-line react-hooks/exhaustive-deps

  const more = async () => {
    if (!state.next || loadingMore) return;
    setLoadingMore(true);
    const ctrl = ctrlRef.current;
    try {
      const page = await dataApi.activity({ ...f, limit: PAGE, cursor: state.next }, ctrl?.signal);
      if (!ctrl?.signal.aborted) setState((s) => ({ ...s, items: [...s.items, ...page.items.filter((a) => !s.items.some((x) => x.id === a.id))], next: page.nextCursor }));
    } catch (err) { if (!isAbortError(err)) toast.error('Couldn’t load more entries'); } finally { setLoadingMore(false); }
  };
  /** Every matching entry, page by page (for the CSV export). */
  const all = async () => {
    if (!isApiConfigured) return localRows;
    const out: Activity[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 200; i++) {
      const page: Awaited<ReturnType<typeof dataApi.activity>> = await dataApi.activity({ ...f, limit: 100, cursor });
      out.push(...page.items);
      if (!(cursor = page.nextCursor)) break;
    }
    return out;
  };
  return isApiConfigured ? { ...state, more, all, loadingMore } : { items: localRows, next: null, total: localRows.length, ready: true, more, all, loadingMore };
}

/** Audit log: every recorded action, filterable by actor role, type and text, exportable to CSV. Append-only in the UI. */
export default function Audit() {
  const acts = useData((s) => s.activities);
  const users = useData((s) => s.users);
  const [role, setRole] = useState<'all' | 'admin' | 'organizer' | 'participant'>('all');
  const [type, setType] = useState<'all' | Activity['type']>('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const who = (id: string) => users.find((u) => u.id === id);
  const localRows = useMemo(() => (isApiConfigured ? [] : acts.filter((a) => {
    const u = who(a.actorId);
    return (role === 'all' || u?.role === role) && (type === 'all' || a.type === type) && (!q || `${u?.name ?? ''} ${a.message}`.toLowerCase().includes(q.toLowerCase()));
  })), [acts, users, role, type, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const log = usePagedActivity({ role, type, q: q.trim() }, localRows);
  const rows = log.items;

  const exportCsv = async () => {
    const list = await log.all().catch(() => null);
    if (!list) return toast.error('Couldn’t export the audit log');
    downloadText(`eventopia-audit-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(list.map((a) => ({ time: a.createdAt, actor: who(a.actorId)?.name ?? 'System', role: who(a.actorId)?.role ?? '', type: a.type, action: a.message }))), 'text/csv');
    toast.success(`Exported ${list.length} entries`);
  };

  // group by day
  const shown = isApiConfigured ? rows : rows.slice(0, limit);
  const days: [string, Activity[]][] = [];
  shown.forEach((a) => { const d = a.createdAt.slice(0, 10); const last = days[days.length - 1]; if (last && last[0] === d) last[1].push(a); else days.push([d, [a]]); });

  return (
    <div className="mx-auto max-w-[1000px]">
      <PageHeader eyebrow="System" title="Audit log" description="A record of who did what. Entries can’t be edited or deleted from the interface." actions={<Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportCsv} disabled={!log.total}>Export CSV</Button>} />
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Chips label="Filter by actor" value={role} onChange={(v) => { setRole(v); setLimit(PAGE); }} items={[{ value: 'all', label: 'Everyone' }, { value: 'admin', label: 'Admins' }, { value: 'organizer', label: 'Organizers' }, { value: 'participant', label: 'Guests' }]} />
          <label className="relative lg:w-72"><span className="sr-only">Search the audit log</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden /><input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search actions or people" className="input h-11 w-full pl-10" /></label>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">Type
          <select value={type} onChange={(e) => { setType(e.target.value as typeof type); setLimit(PAGE); }} className="input h-10 w-auto"><option value="all">All types</option>{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
          <span className="ml-2">{log.total} entries</span>
        </label>
      </div>
      {!log.ready ? null : rows.length === 0 ? <EmptyState icon={ScrollText} title="No entries" message="Nothing matches those filters." className="rounded-[22px] border border-ink/10 bg-surface/80" /> : (
        <div className="space-y-6">
          {days.map(([d, list]) => (
            <section key={d} aria-label={fmtDate(d, 'EEEE d MMMM yyyy')}>
              <h2 className="sticky top-0 z-10 mb-2 bg-bg/80 py-1 text-xs font-bold uppercase tracking-[0.16em] text-muted backdrop-blur">{fmtDate(d, 'EEEE d MMMM yyyy')}</h2>
              <ol className="overflow-hidden rounded-[22px] border border-ink/10 bg-surface/80">
                {list.map((a) => { const u = who(a.actorId); return (
                  <li key={a.id} className="flex items-start gap-3 border-b border-ink/10 px-4 py-3 last:border-0">
                    <Avatar name={u?.name ?? 'System'} src={u?.avatar} size={30} />
                    <div className="min-w-0 flex-1 text-sm"><strong className="text-ink">{u?.name ?? 'System'}</strong> <span className="text-ink/85">{a.message}</span></div>
                    <Pill tone={u?.role === 'admin' ? 'champagne' : u?.role === 'organizer' ? 'sage' : 'muted'}>{a.type}</Pill>
                    <time dateTime={a.createdAt} className="w-12 shrink-0 text-right font-mono text-xs text-muted">{fmtDate(a.createdAt, 'HH:mm')}</time>
                  </li>); })}
              </ol>
            </section>
          ))}
          {isApiConfigured
            ? log.next && <div className="text-center"><Button variant="secondary" loading={log.loadingMore} onClick={log.more}>Show {Math.min(PAGE, log.total - rows.length)} more</Button></div>
            : rows.length > limit && <div className="text-center"><Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, rows.length - limit)} more</Button></div>}
        </div>
      )}
    </div>
  );
}
