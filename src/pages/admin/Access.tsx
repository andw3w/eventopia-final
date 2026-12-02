import { Check, KeyRound, Minus } from 'lucide-react';
import { ADMIN_LEVEL_LABEL, type AdminLevel } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { PageHeader, Avatar } from '@/components/ui/Misc';
import { relTime } from '@/lib/utils';
import { ABILITY_LABEL, Panel, PanelTitle, Pill, ReadOnlyNote, abilitiesOf, can, levelOf, type AdminAbility } from './kit';

const LEVELS: AdminLevel[] = ['owner', 'moderator', 'analyst'];

/** Access levels: who can do what in the admin console. Owners change levels; there must always be one owner. */
export default function Access() {
  const me = useCurrentUser()!;
  const users = useData((s) => s.users);
  const admins = users.filter((u) => u.role === 'admin');
  const setLevel = useData((s) => s.setAdminLevel);
  const editable = can(me, 'access');
  const owners = admins.filter((u) => levelOf(u) === 'owner').length;

  const change = async (id: string, name: string, from: AdminLevel, to: AdminLevel) => {
    if (from === to) return;
    if (from === 'owner' && owners <= 1) return toast.error('There must be at least one owner', 'Promote someone else to owner first.');
    if (id === me.id && !(await confirm({ title: 'Change your own access level?', message: `You’ll become ${ADMIN_LEVEL_LABEL[to]} and may lose access to this page.`, confirmLabel: 'Change my level', tone: 'danger' }))) return;
    setLevel(id, to, me.id);
    toast.success(`${name} is now ${ADMIN_LEVEL_LABEL[to]}`);
  };

  return (
    <div className="mx-auto max-w-[1000px]">
      <PageHeader eyebrow="System" title="Access levels" description="There is no public admin sign-up. Admin accounts are created by the platform owner; levels decide what each admin can change." />
      <ReadOnlyNote me={me} need="access" />
      <div className="space-y-4">
        <Panel aria-labelledby="adm-h">
          <PanelTitle id="adm-h" sub={`${admins.length} admin account${admins.length === 1 ? '' : 's'}`}>Admins</PanelTitle>
          <ul className="divide-y divide-ink/10">
            {admins.map((u) => {
              const l = levelOf(u);
              return (
                <li key={u.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Avatar name={u.name} src={u.avatar} size={38} />
                  <div className="min-w-0 flex-1"><p className="font-bold text-ink">{u.name}{u.id === me.id && <span className="ml-2 text-xs font-semibold text-muted">(you)</span>}</p><p className="text-xs text-muted">{u.email} · active {relTime(u.lastActiveAt)}</p></div>
                  {editable ? (
                    <label><span className="sr-only">Access level for {u.name}</span>
                      <select className="input h-10 w-auto font-semibold" value={l} onChange={(e) => change(u.id, u.name, l, e.target.value as AdminLevel)}>{LEVELS.map((x) => <option key={x} value={x}>{ADMIN_LEVEL_LABEL[x]}</option>)}</select>
                    </label>
                  ) : <Pill tone={l === 'owner' ? 'champagne' : l === 'moderator' ? 'sage' : 'muted'}>{ADMIN_LEVEL_LABEL[l]}</Pill>}
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel aria-labelledby="mx-h">
          <PanelTitle id="mx-h" sub="Every level can view dashboards, analytics and the audit log">What each level can do</PanelTitle>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="text-left text-[0.7rem] uppercase tracking-[0.14em] text-muted"><th className="py-2 pr-3 font-bold">Permission</th>{LEVELS.map((l) => <th key={l} className="px-3 py-2 text-center font-bold">{ADMIN_LEVEL_LABEL[l]}</th>)}</tr></thead>
              <tbody>
                {(Object.keys(ABILITY_LABEL) as AdminAbility[]).map((a) => (
                  <tr key={a} className="border-t border-ink/10">
                    <td className="py-2.5 pr-3 text-ink">{ABILITY_LABEL[a]}</td>
                    {LEVELS.map((l) => <td key={l} className="px-3 py-2.5 text-center">{abilitiesOf(l).includes(a) ? <Check className="mx-auto h-4 w-4 text-success" aria-label="Allowed" /> : <Minus className="mx-auto h-4 w-4 text-muted/50" aria-label="Not allowed" />}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 flex items-start gap-2 text-xs text-muted"><KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />Permissions are enforced in this interface only. A production backend must check them on every request.</p>
        </Panel>
      </div>
    </div>
  );
}
