import { useMemo, useState } from 'react';
import { UserPlus } from 'lucide-react';
import type { CampusEvent } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, SearchInput } from '@/components/ui/Field';
import { Tabs, Avatar } from '@/components/ui/Misc';
import { toast } from '@/store/toast';
import { cn } from '@/lib/utils';

export function ManualRegisterModal({ event, open, onClose }: { event: CampusEvent | undefined; open: boolean; onClose: () => void }) {
  const me = useCurrentUser()!;
  const { users, registrations, manualRegister } = useData();
  const [mode, setMode] = useState<'existing' | 'walkin'>('existing');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', email: '', department: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const taken = useMemo(() => new Set(registrations.filter((r) => r.eventId === event?.id && (r.status === 'approved' || r.status === 'pending')).map((r) => r.userId)), [registrations, event?.id]);
  const list = users.filter((u) => u.role === 'participant' && u.status === 'active' && (!q || `${u.name} ${u.email} ${u.studentId}`.toLowerCase().includes(q.toLowerCase()))).slice(0, 30);

  const submit = () => {
    if (!event) return;
    let res;
    if (mode === 'existing') {
      if (!pick) return setErr({ pick: 'Choose a participant.' });
      res = manualRegister(event.id, { userId: pick }, me.id);
    } else {
      const e: Record<string, string> = {};
      if (form.name.trim().length < 3) e.name = 'Enter a full name.';
      if (!/^\S+@\S+\.\S+$/.test(form.email)) e.email = 'Enter a valid email.';
      setErr(e);
      if (Object.keys(e).length) return;
      res = manualRegister(event.id, form, me.id);
    }
    if (!res.ok) return toast.error('Could not register', res.reason);
    toast.success('Attendee registered', 'Approved automatically with a QR ticket.');
    setPick(null); setForm({ name: '', email: '', department: '' }); setQ('');
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Register attendee manually" description={event?.title}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} icon={<UserPlus className="h-4 w-4" />}>Register & approve</Button></>}>
      <Tabs value={mode} onChange={setMode} items={[{ value: 'existing', label: 'Existing guest' }, { value: 'walkin', label: 'Walk-in guest' }]} layoutId="manual-mode" className="mb-4" />
      {mode === 'existing' ? (
        <div>
          <SearchInput value={q} onChange={setQ} placeholder="Search by name, email or company" />
          {err.pick && <p role="alert" className="mt-2 text-sm text-danger">{err.pick}</p>}
          <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto" role="listbox" aria-label="Participants">
            {list.map((u) => {
              const already = taken.has(u.id);
              return (
                <li key={u.id}>
                  <button role="option" aria-selected={pick === u.id} disabled={already} onClick={() => setPick(u.id)} className={cn('flex w-full items-center gap-3 rounded-xl border p-2.5 text-left disabled:opacity-50', pick === u.id ? 'border-gold bg-brand/5' : 'border-transparent hover:bg-surface2')}>
                    <Avatar name={u.name} size={34} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{u.name}</span><span className="block truncate text-xs text-muted">{u.studentId} · {u.department}</span></span>
                    {already && <span className="text-xs text-muted">Registered</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="grid gap-4">
          <Field label="Full name" htmlFor="wi-name" error={err.name} required><Input placeholder="e.g. Amelia Cruz" id="wi-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} invalid={!!err.name} /></Field>
          <Field label="Email" htmlFor="wi-email" error={err.email} required hint="If this email exists, the existing account is used."><Input placeholder="name@example.com" id="wi-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} invalid={!!err.email} /></Field>
          <Field label="Company" htmlFor="wi-dept"><Input id="wi-dept" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="e.g. Visiting student" /></Field>
        </div>
      )}
    </Modal>
  );
}
