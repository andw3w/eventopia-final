import { useState } from 'react';
import { Check, X, UserCheck, ClipboardX, QrCode, Undo2 } from 'lucide-react';
import type { Registration } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Avatar, EmptyState } from '@/components/ui/Misc';
import { StatusBadge, Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { toast } from '@/store/toast';
import { fmtDateTime, relTime, cn } from '@/lib/utils';
import { isConfirmed } from '@/store/workflow';

export function RegistrationTable({ regs, showEvent, canManage, onTicket }: { regs: Registration[]; showEvent?: boolean; canManage: boolean; onTicket?: (r: Registration) => void }) {
  const me = useCurrentUser()!;
  const { users, events, decideRegistration, checkIn, undoCheckIn } = useData();
  const [selected, setSelected] = useState<string[]>([]);
  const user = (id: string) => users.find((u) => u.id === id);
  const event = (id: string) => events.find((e) => e.id === id);

  const decide = (r: Registration, s: 'approved' | 'rejected') => {
    decideRegistration(r.id, s, me.id);
    toast.success(s === 'approved' ? 'Registration approved' : 'Registration rejected', `${user(r.userId)?.name} · participant notified`, {
      label: 'Undo', onClick: () => useData.setState((st) => ({ registrations: st.registrations.map((x) => (x.id === r.id ? { ...x, status: 'pending', decidedAt: undefined } : x)) })),
    });
  };
  const bulk = (s: 'approved' | 'rejected') => {
    const ids = selected.filter((id) => regs.find((r) => r.id === id)?.status === 'pending');
    ids.forEach((id) => decideRegistration(id, s, me.id));
    setSelected([]);
    toast.success(`${ids.length} registration(s) ${s}`);
  };
  const manualCheckIn = (r: Registration) => {
    const res = checkIn(r.id, 'manual', me.id);
    if (res.status === 'success') toast.success('Attendance recorded', user(r.userId)?.name);
    else if (res.status === 'duplicate') toast.warning('Already checked in');
    else toast.error('Cannot check in', 'Only approved registrations can be checked in.');
  };

  const actionCell = (r: Registration) => (
    <div className="flex items-center justify-end gap-1.5">
      {canManage && r.status === 'pending' && (
        <>
          <Button size="sm" variant="soft" icon={<Check className="h-3.5 w-3.5" />} onClick={() => decide(r, 'approved')} aria-label={`Approve ${user(r.userId)?.name}`}>Approve</Button>
          <Button size="icon-sm" variant="ghost" onClick={() => decide(r, 'rejected')} aria-label={`Reject ${user(r.userId)?.name}`}><X className="h-4 w-4 text-danger" /></Button>
        </>
      )}
      {canManage && isConfirmed(r) && !r.checkedInAt && <Button size="sm" variant="secondary" icon={<UserCheck className="h-3.5 w-3.5" />} onClick={() => manualCheckIn(r)}>Check in</Button>}
      {canManage && r.checkedInAt && <Button size="icon-sm" variant="ghost" onClick={() => { undoCheckIn(r.id, me.id); toast.info('Check-in reverted'); }} aria-label="Undo check-in" title="Undo check-in"><Undo2 className="h-4 w-4" /></Button>}
      {isConfirmed(r) && onTicket && <Button size="icon-sm" variant="ghost" onClick={() => onTicket(r)} aria-label="Preview QR ticket" title="Preview ticket"><QrCode className="h-4 w-4" /></Button>}
    </div>
  );

  const columns: Column<Registration>[] = [
    { key: 'p', header: 'Participant', sort: (r) => user(r.userId)?.name ?? '', cell: (r) => { const u = user(r.userId); return <div className="flex min-w-0 items-center gap-3"><Avatar name={u?.name ?? '?'} size={34} /><div className="min-w-0"><p className="truncate font-semibold">{u?.name}</p><p className="truncate text-xs text-muted">{u?.studentId ?? u?.email} · {u?.department}</p></div></div>; } },
    ...(showEvent ? [{ key: 'e', header: 'Event', sort: (r: Registration) => event(r.eventId)?.title ?? '', cell: (r: Registration) => <span className="line-clamp-1 max-w-[16rem] text-muted">{event(r.eventId)?.title}</span> }] : []),
    { key: 'd', header: 'Registered', sort: (r) => r.registeredAt, cell: (r) => <span className="whitespace-nowrap text-muted" title={fmtDateTime(r.registeredAt)}>{relTime(r.registeredAt)}{r.manual && <Badge className="ml-2">Manual</Badge>}</span> },
    { key: 's', header: 'Status', sort: (r) => r.status, cell: (r) => <StatusBadge status={r.status} /> },
    { key: 'a', header: 'Attendance', sort: (r) => r.checkedInAt ?? '', cell: (r) => r.checkedInAt ? <span className="text-xs font-medium text-success">✓ {fmtDateTime(r.checkedInAt)}</span> : <span className="text-xs text-muted">—</span> },
    { key: 'x', header: <span className="sr-only">Actions</span>, cell: actionCell, className: 'text-right' },
  ];

  return (
    <div>
      {canManage && selected.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-lime/20 px-3 py-2 text-sm dark:bg-lime/10">
          <span className="font-semibold">{selected.length} selected</span>
          <Button size="sm" onClick={() => bulk('approved')} icon={<Check className="h-3.5 w-3.5" />}>Approve pending</Button>
          <Button size="sm" variant="secondary" onClick={() => bulk('rejected')}>Reject pending</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
        </div>
      )}
      <DataTable rows={regs} columns={columns} rowKey={(r) => r.id} rowVersion={(r) => `${r.status}|${r.checkedInAt ?? ''}`} pageSize={10} caption="Registrations" selectable={canManage} selected={selected} onSelectedChange={setSelected}
        initialSort={{ key: 'd', dir: 'desc' }}
        empty={<EmptyState icon={ClipboardX} title="No registrations here" message="When participants register, they’ll show up in this list." />}
        mobileCard={(r, sel) => {
          const u = user(r.userId);
          return (
            <div className={cn('card-flat p-3', sel?.checked && 'ring-2 ring-lime')}>
              <div className="flex items-start gap-3">
                {sel && <input type="checkbox" checked={sel.checked} onChange={sel.toggle} className="mt-3 h-5 w-5 accent-[rgb(var(--c-brand))]" aria-label={`Select ${u?.name}`} />}
                <Avatar name={u?.name ?? '?'} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2"><p className="truncate font-semibold">{u?.name}</p><StatusBadge status={r.status} /></div>
                  <p className="truncate text-xs text-muted">{u?.studentId ?? u?.email}</p>
                  {showEvent && <p className="mt-0.5 line-clamp-1 text-xs text-ink/75">{event(r.eventId)?.title}</p>}
                  <p className="mt-0.5 text-xs text-muted">{r.checkedInAt ? `Checked in ${relTime(r.checkedInAt)}` : `Registered ${relTime(r.registeredAt)}`}</p>
                </div>
              </div>
              <div className="mt-2 flex justify-end">{actionCell(r)}</div>
            </div>
          );
        }} />
    </div>
  );
}
