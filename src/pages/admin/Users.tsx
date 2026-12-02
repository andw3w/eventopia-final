import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { MoreHorizontal, Pencil, Trash2, UserPlus, Ban, CheckCircle2, Users as UsersIcon, Eye, Download, Mail } from 'lucide-react';
import type { Role, User } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { PageHeader, Avatar, EmptyState, FilterChips, KeyValue } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { SearchInput, Field, Input, Select } from '@/components/ui/Field';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Modal, Drawer } from '@/components/ui/Modal';
import { Menu } from '@/components/ui/Menu';
import { ROLE_LABEL } from '@/layouts/nav';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { downloadText, fmtDate, relTime, toCSV } from '@/lib/utils';

const roleTone = { admin: 'champagne', organizer: 'brand', participant: 'neutral' } as const;

export default function Users() {
  const me = useCurrentUser()!;
  const { users, registrations, events, updateUser, bulkUpdateUsers, deleteUser } = useData();
  const [q, setQ] = useState('');
  const [role, setRole] = useState<'all' | Role>('all');
  const [status, setStatus] = useState<'all' | 'active' | 'suspended'>('all');
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [viewing, setViewing] = useState<User | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const rows = useMemo(() => users.filter((u) =>
    (role === 'all' || u.role === role) && (status === 'all' || u.status === status) &&
    (!q || `${u.name} ${u.email} ${u.department} ${u.studentId ?? ''}`.toLowerCase().includes(q.toLowerCase()))), [users, q, role, status]);

  const regCount = (id: string) => registrations.filter((r) => r.userId === id).length;
  const toggleStatus = async (u: User) => {
    if (u.id === me.id) return toast.error('You can’t suspend your own account');
    const next = u.status === 'active' ? 'suspended' : 'active';
    if (next === 'suspended' && !(await confirm({ title: `Suspend ${u.name}?`, message: 'They will not be able to sign in until reactivated.', confirmLabel: 'Suspend', tone: 'danger' }))) return;
    updateUser(u.id, { status: next }, me.id);
    toast.success(next === 'active' ? 'Account reactivated' : 'Account suspended', u.name);
  };
  const remove = async (u: User) => {
    if (u.id === me.id) return toast.error('You can’t delete your own account');
    if (!(await confirm({ title: `Delete ${u.name}?`, message: 'This removes the account and their registrations.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    deleteUser(u.id, me.id);
    toast.success('User deleted');
  };
  const bulk = async (s: 'active' | 'suspended') => {
    // One request; the server checks the admin role, skips your own account and applies all of it or nothing.
    const n = bulkUpdateUsers(selected.filter((id) => id !== me.id), { status: s }, me.id);
    setSelected([]);
    toast.success(`${n} account(s) ${s === 'active' ? 'reactivated' : 'suspended'}`);
  };

  const actions = (u: User) => (
    <Menu label={`Actions for ${u.name}`} trigger={({ toggle, ref }) => <Button ref={ref} variant="ghost" size="icon-sm" onClick={(e) => { e.stopPropagation(); toggle(); }} aria-label={`Actions for ${u.name}`}><MoreHorizontal className="h-4 w-4" /></Button>}
      items={[
        { label: 'View profile', icon: Eye, onSelect: () => setViewing(u) },
        { label: 'Edit', icon: Pencil, onSelect: () => setEditing(u) },
        { label: u.status === 'active' ? 'Suspend' : 'Reactivate', icon: u.status === 'active' ? Ban : CheckCircle2, onSelect: () => toggleStatus(u) },
        { label: 'Delete', icon: Trash2, danger: true, onSelect: () => remove(u) },
      ]} />
  );

  const columns: Column<User>[] = [
    { key: 'name', header: 'User', sort: (u) => u.name, cell: (u) => (
      <div className="flex min-w-0 items-center gap-3"><Avatar name={u.name} src={u.avatar} size={36} /><div className="min-w-0"><p className="truncate font-semibold">{u.name}</p><p className="truncate text-xs text-muted">{u.email}</p></div></div>
    ) },
    { key: 'role', header: 'Role', sort: (u) => u.role, cell: (u) => <Badge tone={roleTone[u.role]}>{ROLE_LABEL[u.role]}</Badge> },
    { key: 'dept', header: 'College / Office', sort: (u) => u.department, cell: (u) => <span className="line-clamp-1 text-muted">{u.department}</span> },
    { key: 'regs', header: 'Registrations', sort: (u) => regCount(u.id), cell: (u) => <span className="tabular">{regCount(u.id)}</span> },
    { key: 'active', header: 'Last active', sort: (u) => u.lastActiveAt, cell: (u) => <span className="text-muted">{relTime(u.lastActiveAt)}</span> },
    { key: 'status', header: 'Status', sort: (u) => u.status, cell: (u) => <StatusBadge status={u.status} /> },
    { key: 'x', header: <span className="sr-only">Actions</span>, cell: actions, className: 'w-12' },
  ];

  return (
    <div>
      <PageHeader eyebrow="Administration" title="User management" description="View, search and manage every account on the platform."
        actions={<>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => downloadText('eventopia-users.csv', toCSV(rows.map((u) => ({ name: u.name, email: u.email, role: u.role, department: u.department, status: u.status, joined: fmtDate(u.joinedAt) }))))}>CSV</Button>
          <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setEditing('new')}>Add user</Button>
        </>} />

      <div className="mb-4 grid grid-cols-3 gap-3">
        {(['participant', 'organizer', 'admin'] as Role[]).map((r) => (
          <button key={r} onClick={() => setRole(role === r ? 'all' : r)} aria-pressed={role === r} className={`card-flat p-4 text-left transition-colors ${role === r ? 'border-gold ring-2 ring-gold/15' : ''}`}>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">{r === 'participant' ? 'Participants' : r === 'organizer' ? 'Organizers' : 'Admins'}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular">{users.filter((u) => u.role === r).length}</p>
          </button>
        ))}
      </div>

      <div className="card p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
          <SearchInput value={q} onChange={setQ} placeholder="Search name, email, ID or college…" className="lg:max-w-sm lg:flex-1" />
          <FilterChips label="Role" value={role} onChange={setRole} options={[{ value: 'all', label: 'All roles' }, { value: 'participant', label: 'Participants' }, { value: 'organizer', label: 'Organizers' }, { value: 'admin', label: 'Admins' }]} />
          <div className="lg:ml-auto"><Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status filter"><option value="all">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option></Select></div>
        </div>
        {selected.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-lime/20 px-3 py-2 text-sm dark:bg-lime/10">
            <span className="font-semibold">{selected.length} selected</span>
            <Button size="sm" variant="secondary" onClick={() => bulk('active')}>Activate</Button>
            <Button size="sm" variant="secondary" onClick={() => bulk('suspended')}>Suspend</Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
          </div>
        )}
        <DataTable rows={rows} columns={columns} rowKey={(u) => u.id} rowVersion={(u) => `${u.status}|${u.role}|${u.name}`} pageSize={10} caption="Users" selectable selected={selected} onSelectedChange={setSelected} onRowClick={setViewing}
          empty={<EmptyState icon={UsersIcon} title="No users match" message="Try a different search or clear the filters." action={<Button variant="secondary" onClick={() => { setQ(''); setRole('all'); setStatus('all'); }}>Clear filters</Button>} />}
          mobileCard={(u) => (
            <div className="card-flat flex items-center gap-3 p-3">
              <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setViewing(u)}>
                <Avatar name={u.name} src={u.avatar} size={42} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{u.name}</span>
                  <span className="block truncate text-xs text-muted">{u.email}</span>
                  <span className="mt-1 flex flex-wrap gap-1.5"><Badge tone={roleTone[u.role]}>{u.role}</Badge><StatusBadge status={u.status} /></span>
                </span>
              </button>
              {actions(u)}
            </div>
          )} />
      </div>

      <UserForm open={editing !== null} user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      <Drawer open={!!viewing} onClose={() => setViewing(null)} title="User profile">
        {viewing && (() => {
          const regs = registrations.filter((r) => r.userId === viewing.id);
          const own = events.filter((e) => e.organizerId === viewing.id);
          return (
            <div className="space-y-5">
              <div className="flex items-center gap-3"><Avatar name={viewing.name} src={viewing.avatar} size={56} /><div className="min-w-0"><p className="font-display text-lg font-semibold">{viewing.name}</p><p className="truncate text-sm text-muted">{viewing.email}</p></div></div>
              <KeyValue items={[['Role', ROLE_LABEL[viewing.role]], ['College / Office', viewing.department], ['Student ID', viewing.studentId ?? '—'], ['Phone', viewing.phone ?? '—'], ['Joined', fmtDate(viewing.joinedAt)], ['Status', <StatusBadge key="s" status={viewing.status} />]]} />
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-surface2 p-3"><p className="font-display text-xl font-semibold">{regs.length}</p><p className="text-[0.7rem] text-muted">Registrations</p></div>
                <div className="rounded-xl bg-surface2 p-3"><p className="font-display text-xl font-semibold">{regs.filter((r) => r.checkedInAt).length}</p><p className="text-[0.7rem] text-muted">Attended</p></div>
                <div className="rounded-xl bg-surface2 p-3"><p className="font-display text-xl font-semibold">{own.length}</p><p className="text-[0.7rem] text-muted">Events owned</p></div>
              </div>
              <div>
                <p className="eyebrow mb-2">Recent registrations</p>
                <ul className="space-y-2">{regs.slice(0, 6).map((r) => <li key={r.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{events.find((e) => e.id === r.eventId)?.title}</span><StatusBadge status={r.status} /></li>)}{!regs.length && <li className="text-sm text-muted">None yet.</li>}</ul>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" icon={<Pencil className="h-4 w-4" />} onClick={() => { setEditing(viewing); setViewing(null); }}>Edit</Button>
                <Button variant="secondary" className="flex-1" icon={<Mail className="h-4 w-4" />} onClick={() => { useData.getState().notify(viewing.id, 'announcement', 'Message from the administrator', 'Please review your Eventopia profile details.'); toast.success('Notification sent', `In-app message sent to ${viewing.name}`); }}>Notify</Button>
              </div>
            </div>
          );
        })()}
      </Drawer>
    </div>
  );
}

const schema = z.object({
  name: z.string().trim().min(3, 'Enter a full name.'),
  email: z.string().trim().email('Enter a valid email.'),
  role: z.enum(['admin', 'organizer', 'participant']),
  department: z.string().trim().min(2, 'Required.'),
  studentId: z.string().optional(),
  status: z.enum(['active', 'suspended']),
});
type V = z.infer<typeof schema>;

function UserForm({ open, user, onClose }: { open: boolean; user: User | null; onClose: () => void }) {
  const me = useCurrentUser()!;
  const { users, addUser, updateUser } = useData();
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<V>({ resolver: zodResolver(schema), values: user ? { name: user.name, email: user.email, role: user.role, department: user.department, studentId: user.studentId ?? '', status: user.status } : { name: '', email: '', role: 'participant', department: '', studentId: '', status: 'active' } });
  const submit = async (v: V) => {
    if (users.some((u) => (
      u.email.toLowerCase() === v.email.toLowerCase()
      && u.id !== user?.id
      && (u.role === 'participant') === (v.role === 'participant')
    ))) return setError('email', { message: 'Email already in use.' });
    if (user) { updateUser(user.id, { ...v, studentId: v.studentId || undefined }, me.id); toast.success('User updated', v.name); }
    else if (v.role === 'participant') { addUser({ ...v, studentId: v.studentId || undefined }, me.id); toast.success('Guest record created', `${v.name} has no sign-in — guests use RSVP links.`); }
    else { addUser({ ...v, studentId: v.studentId || undefined }, me.id); toast.success('Account created', `${v.name} will receive an email to set a password.`); }
    reset(); onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={user ? 'Edit user' : 'Add user'} description={user ? user.email : 'Organizer and admin accounts receive an email to set their own password. Guest records have no sign-in.'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="user-form">{user ? 'Save changes' : 'Create user'}</Button></>}>
      <form id="user-form" onSubmit={handleSubmit(submit)} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="u-name" error={errors.name?.message} required className="sm:col-span-2"><Input placeholder="Full name" id="u-name" {...register('name')} invalid={!!errors.name} /></Field>
        <Field label="Email" htmlFor="u-email" error={errors.email?.message} required className="sm:col-span-2"><Input placeholder="name@eventopia.app" id="u-email" type="email" {...register('email')} invalid={!!errors.email} /></Field>
        <Field label="Role" htmlFor="u-role"><Select id="u-role" {...register('role')}><option value="participant">Participant</option><option value="organizer">Event Organizer</option><option value="admin">System Administrator</option></Select></Field>
        <Field label="Status" htmlFor="u-status"><Select id="u-status" {...register('status')}><option value="active">Active</option><option value="suspended">Suspended</option></Select></Field>
        <Field label="College / Office" htmlFor="u-dept" error={errors.department?.message} required><Input placeholder="e.g. Events Office" id="u-dept" {...register('department')} invalid={!!errors.department} /></Field>
        <Field label="Student ID" htmlFor="u-sid" hint="Participants only"><Input id="u-sid" {...register('studentId')} placeholder="22-10234" /></Field>
      </form>
    </Modal>
  );
}
