import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Download, FileDown, Pencil, Plus, Receipt, Trash2, Wallet, Check, X, PiggyBank, TrendingUp, Coins } from 'lucide-react';
import type { ExpenseCategory, Role } from '@/types';
import { EXPENSE_CATEGORIES, type Expense } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { PageHeader, EmptyState } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { MagneticButton, SpotlightTiltCard } from '@/components/motion/MotionPrimitives';
import { BarChart, DonutChart } from '@/components/charts/StudioCharts';
import { CountUp } from '@/components/animated/CountUp';
import { ledger, useScopeEvents } from '@/lib/studio';
import { catColor } from '@/pages/studio/Dashboard';
import { useIsDark } from '@/components/ui/Charts';
import { cn, downloadText, fmtDate, money, toCSV, todayYMD } from '@/lib/utils';
import { isUpcoming, sortByDate } from '@/lib/selectors';
import { downloadReportPDF } from '@/lib/pdf';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';

export default function BudgetLedger({ role }: { role: Role }) {
  const me = useCurrentUser()!;
  const { expenses, deleteExpense, saveExpense, updateEvent } = useData();
  const dark = useIsDark();
  const events = useScopeEvents(role).filter((e) => e.status !== 'cancelled' && e.status !== 'draft');
  const [sp, setSp] = useSearchParams();
  const eventId = sp.get('event') && events.some((e) => e.id === sp.get('event')) ? sp.get('event')! : 'upcoming';
  const scope = eventId === 'upcoming' ? events.filter(isUpcoming) : events.filter((e) => e.id === eventId);
  const event = eventId !== 'upcoming' ? scope[0] : undefined;
  const led = useMemo(() => ledger({ expenses }, scope), [expenses, scope]);
  const entries = useMemo(() => expenses.filter((x) => scope.some((e) => e.id === x.eventId)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)), [expenses, scope]);
  const [adding, setAdding] = useState<Expense | 'new' | null>(null);
  const [editPlan, setEditPlan] = useState<Record<string, string> | null>(null);
  const [catFilter, setCatFilter] = useState<ExpenseCategory | 'all'>('all');
  const alert = led.use > 0.85;
  const atRisk = scope.map((e) => ({ e, spent: expenses.filter((x) => x.eventId === e.id).reduce((a, x) => a + x.amount, 0) })).filter((x) => x.e.budget && x.spent / x.e.budget > 0.85);
  const setEvent = (v: string) => { const n = new URLSearchParams(sp); if (v === 'upcoming') n.delete('event'); else n.set('event', v); setSp(n, { replace: true }); setEditPlan(null); };

  const remove = async (x: Expense) => {
    if (!(await confirm({ title: 'Delete expense?', message: `“${x.description}” (${money(x.amount)}) will be removed from the ledger.`, confirmLabel: 'Delete', tone: 'danger' }))) return;
    deleteExpense(x.id, me.id);
    toast.success('Expense deleted', undefined, { label: 'Undo', onClick: () => saveExpense(x, me.id) });
  };
  const savePlan = () => {
    if (!event || !editPlan) return;
    const plan = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, Math.max(0, Number(editPlan[c]) || 0)])) as Record<ExpenseCategory, number>;
    const total = Object.values(plan).reduce((a, b) => a + b, 0);
    updateEvent(event.id, { budgetPlan: plan, budget: total }, me.id);
    setEditPlan(null);
    toast.success('Budget plan saved', `New total ${money(total)}`);
  };
  const exportCSV = () => {
    downloadText(`ledger-${eventId}.csv`, toCSV(entries.map((x) => ({ date: x.date, event: events.find((e) => e.id === x.eventId)?.title, category: x.category, description: x.description, vendor: x.vendor ?? '', estimated: x.estimated, actual: x.amount }))));
    toast.success('Ledger exported', `${entries.length} line items`);
  };
  const exportPDF = async () => {
    await downloadReportPDF(`Budget ledger — ${event?.title ?? 'Upcoming portfolio'}`, `Prepared by ${me.name} · ${fmtDate(todayYMD(), 'MMMM d, yyyy')}`, [
      { heading: 'Summary', kv: [['Planned', money(led.planned)], ['Actual', money(led.actual)], ['Remaining', money(led.planned - led.actual)], ['Utilization', `${Math.round(led.use * 100)}%`]] },
      { heading: 'Planned vs actual', table: { head: ['Category', 'Planned', 'Actual', 'Used'], rows: led.rows.map((r) => [r.category, money(r.planned), money(r.actual), r.planned ? `${Math.round((r.actual / r.planned) * 100)}%` : '—']) } },
      { heading: 'Line items', table: { head: ['Date', 'Category', 'Description', 'Actual'], rows: entries.slice(0, 60).map((x) => [fmtDate(x.date, 'MMM d'), x.category, x.description, money(x.amount)]) } },
    ], `ledger-${eventId}.pdf`);
    toast.success('PDF report downloaded');
  };

  const shownEntries = entries.filter((x) => catFilter === 'all' || x.category === catFilter);

  return (
    <div>
      <PageHeader eyebrow="Intelligence" title="Budget ledger" description="Planned versus actual across Venue, Catering, Production/AV, Speakers and Marketing. Alerts fire automatically past 85%."
        actions={<>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportCSV}>CSV</Button>
          <Button variant="secondary" icon={<FileDown className="h-4 w-4" />} onClick={exportPDF}>PDF</Button>
          <MagneticButton icon={<Plus className="h-4 w-4" />} onClick={() => setAdding('new')} data-testid="add-expense">Add expense</MagneticButton>
        </>} />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Select value={eventId} onChange={(e) => setEvent(e.target.value)} aria-label="Scope" className="sm:max-w-sm">
          <option value="upcoming">All upcoming events</option>
          {[...events].sort((a, b) => Number(isUpcoming(b)) - Number(isUpcoming(a)) || sortByDate(a, b)).map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
        </Select>
        {event && !editPlan && <Button variant="ghost" size="sm" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditPlan(Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, String(event.budgetPlan?.[c] ?? 0)])))}>Edit plan</Button>}
      </div>

      <AnimatePresence>
        {alert && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mb-5 flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger/[0.06] p-4" role="alert" data-testid="budget-alert">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger"><AlertTriangle className="h-5 w-5" /></span>
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-danger">Budget alert · {Math.round(led.use * 100)}% utilised</p>
              <p className="text-muted">{atRisk.length ? <>Above 85%: {atRisk.map((x) => `${x.e.title} (${Math.round((x.spent / x.e.budget) * 100)}%)`).join(' · ')}.</> : 'Spending has crossed the 85% threshold.'} {led.rows.filter((r) => r.planned && r.actual > r.planned).map((r) => r.category).join(', ') ? `Over plan: ${led.rows.filter((r) => r.planned && r.actual > r.planned).map((r) => r.category).join(', ')}.` : ''}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-12 gap-4 md:gap-6">
        {[
          { icon: PiggyBank, label: 'Planned', v: money(led.planned) },
          { icon: Coins, label: 'Actual spend', v: money(led.actual) },
          { icon: Wallet, label: 'Remaining', v: money(led.planned - led.actual), danger: led.planned - led.actual < 0 },
          { icon: TrendingUp, label: 'Utilization', v: `${Math.round(led.use * 100)}%`, danger: alert },
        ].map((k) => (
          <SpotlightTiltCard key={k.label} className="col-span-6 p-4 sm:p-5 xl:col-span-3">
            <p className="relative z-[2] flex items-center gap-2 text-xs font-medium text-muted"><k.icon className="h-4 w-4 text-gold-ink dark:text-champagne" />{k.label}</p>
            <p className={cn('relative z-[2] mt-2 font-mono text-xl font-semibold tabular-nums sm:text-2xl', k.danger && 'text-danger')}><CountUp value={k.v} /></p>
          </SpotlightTiltCard>
        ))}

        {/* Planned vs actual by category */}
        <SpotlightTiltCard tilt={false} className="col-span-12 p-5 sm:p-6 xl:col-span-7">
          <div className="relative z-[2]">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-[0.95rem] font-semibold">Planned vs actual</h2>
              {editPlan && <div className="flex gap-2"><Button size="sm" variant="secondary" icon={<X className="h-4 w-4" />} onClick={() => setEditPlan(null)}>Cancel</Button><Button size="sm" icon={<Check className="h-4 w-4" />} onClick={savePlan}>Save plan</Button></div>}
            </div>
            <ul className="space-y-4">
              {led.rows.map((r) => {
                const use = r.planned ? r.actual / r.planned : r.actual ? 1.01 : 0;
                const max = Math.max(r.planned, r.actual, 1);
                return (
                  <li key={r.category}>
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                      <span className="flex items-center gap-2 font-medium"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: catColor(r.category, dark) }} />{r.category}</span>
                      {editPlan ? (
                        <label className="flex items-center gap-1.5 text-xs text-muted">Plan $<Input placeholder="0" type="number" min={0} value={editPlan[r.category]} onChange={(e) => setEditPlan({ ...editPlan, [r.category]: e.target.value })} className="h-9 w-28 font-mono" aria-label={`${r.category} plan`} /></label>
                      ) : (
                        <span className="font-mono text-xs"><b className={cn(use > 1 ? 'text-danger' : 'text-ink')}>{money(r.actual)}</b><span className="text-muted"> / {money(r.planned)}</span>
                          <span className={cn('ml-2 rounded px-1.5 py-0.5', use > 1 ? 'bg-danger/10 text-danger' : use > 0.85 ? 'bg-champagne/25 text-gold-ink dark:text-champagne' : 'bg-success/10 text-success')}>{r.planned ? `${Math.round(use * 100)}%` : '—'}</span></span>
                      )}
                    </div>
                    <div className="relative h-3 overflow-hidden rounded-full bg-sage/15">
                      <motion.div className="absolute inset-y-0 left-0 rounded-full border border-dashed border-sage" initial={false} animate={{ width: `${(r.planned / max) * 100}%` }} transition={{ duration: 0.7 }} />
                      <motion.div className={cn('absolute inset-y-0 left-0 rounded-full', use > 1 ? 'bg-danger' : use > 0.85 ? 'bg-champagne' : 'bg-forest dark:bg-sage')} initial={{ width: 0 }} animate={{ width: `${(r.actual / max) * 100}%` }} transition={{ duration: 0.9, ease: [0.2, 0, 0, 1] }} />
                      {r.planned > 0 && <span className="absolute inset-y-0 w-px bg-danger/70" style={{ left: `${(r.planned * 0.85 / max) * 100}%` }} title="85% alert line" />}
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-4 flex items-center gap-3 text-[0.7rem] text-muted"><span className="flex items-center gap-1"><span className="h-2 w-4 rounded-full border border-dashed border-sage" />Planned</span><span className="flex items-center gap-1"><span className="h-2 w-4 rounded-full bg-forest dark:bg-sage" />Actual</span><span className="flex items-center gap-1"><span className="h-3 w-px bg-danger" />85% alert line</span></p>
          </div>
        </SpotlightTiltCard>

        <SpotlightTiltCard tilt={false} className="col-span-12 p-5 sm:p-6 xl:col-span-5">
          <div className="relative z-[2]">
            <h2 className="mb-4 text-[0.95rem] font-semibold">Allocation</h2>
            <div className="flex flex-col items-center gap-5 sm:flex-row xl:flex-col 2xl:flex-row">
              <DonutChart size={170} data={led.rows.map((r) => ({ label: r.category, value: r.actual, color: catColor(r.category, dark) }))} center={<><span className="font-mono text-xl font-semibold">{Math.round(led.use * 100)}%</span><span className="text-[0.65rem] text-muted">utilised</span></>} />
              <div className="w-full flex-1"><BarChart height={170} money names={['Planned', 'Actual']} colors={['rgb(var(--c-chart-3))', 'rgb(var(--c-chart-1))']} data={led.rows.map((r) => ({ label: r.category.split('/')[0].slice(0, 6), a: r.planned, b: r.actual }))} /></div>
            </div>
          </div>
        </SpotlightTiltCard>

        {/* Ledger */}
        <div className="bento col-span-12 overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-sage/30 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="flex items-center gap-2 text-[0.95rem] font-semibold"><Receipt className="h-4 w-4 text-gold dark:text-champagne" />Ledger <span className="font-mono text-xs text-muted">{shownEntries.length}</span></h2>
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
              {(['all', ...EXPENSE_CATEGORIES] as const).map((c) => <button key={c} onClick={() => setCatFilter(c)} aria-pressed={catFilter === c} className={cn('h-8 shrink-0 rounded-full border px-3 text-xs font-semibold', catFilter === c ? 'border-champagne bg-champagne/20 text-ink' : 'border-sage/40 text-muted hover:text-ink')}>{c === 'all' ? 'All' : c}</button>)}
            </div>
          </div>
          {!shownEntries.length ? <EmptyState icon={Receipt} title="No expenses yet" message="Add the first line item to start tracking." /> : (
            <ul className="divide-y divide-sage/20">
              <AnimatePresence initial={false}>
                {shownEntries.slice(0, 60).map((x) => (
                  <motion.li key={x.id} layout="position" initial={{ opacity: 0, backgroundColor: 'rgb(var(--c-champagne) / 0.18)' }} animate={{ opacity: 1, backgroundColor: 'rgb(var(--c-champagne) / 0)' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.5 }} className="flex items-center gap-3 px-5 py-3">
                    <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: catColor(x.category, dark) }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{x.description}</p>
                      <p className="truncate text-xs text-muted">{x.category} · {x.vendor || '—'}{eventId === 'upcoming' ? ` · ${events.find((e) => e.id === x.eventId)?.title}` : ''}</p>
                    </div>
                    <span className="hidden w-20 text-right font-mono text-xs text-muted sm:block">{fmtDate(x.date, 'MMM d')}</span>
                    <span className="w-24 text-right font-mono text-sm font-semibold">{x.amount ? money(x.amount) : <span className="text-xs font-normal text-muted">unpaid</span>}</span>
                    {x.receipt && <a href={x.receipt} target="_blank" rel="noreferrer" className="press rounded-md p-1.5 text-muted hover:text-ink" aria-label="View receipt"><Receipt className="h-4 w-4" /></a>}
                    <button onClick={() => setAdding(x)} className="press rounded-md p-1.5 text-muted hover:bg-surface2 hover:text-ink" aria-label={`Edit ${x.description}`}><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => remove(x)} className="press rounded-md p-1.5 text-muted hover:bg-danger/10 hover:text-danger" aria-label={`Delete ${x.description}`}><Trash2 className="h-4 w-4" /></button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </div>
      </div>

      {adding && <ExpenseModal initial={adding === 'new' ? undefined : adding} events={events.filter((e) => isUpcoming(e) || (adding !== 'new' && e.id === adding.eventId) || e.id === eventId)} defaultEvent={event?.id} onClose={() => setAdding(null)} />}
    </div>
  );
}

function ExpenseModal({ initial, events, defaultEvent, onClose }: { initial?: Expense; events: { id: string; title: string }[]; defaultEvent?: string; onClose: () => void }) {
  const me = useCurrentUser()!;
  const saveExpense = useData((s) => s.saveExpense);
  const [f, setF] = useState({ eventId: initial?.eventId ?? defaultEvent ?? events[0]?.id ?? '', category: (initial?.category ?? 'Venue') as ExpenseCategory, description: initial?.description ?? '', vendor: initial?.vendor ?? '', estimated: String(initial?.estimated ?? ''), amount: String(initial?.amount ?? ''), date: initial?.date ?? todayYMD() });
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (!f.eventId || f.description.trim().length < 3) { setErr('Choose an event and describe the expense (3+ characters).'); return; }
    const amount = Number(f.amount) || 0, estimated = Number(f.estimated) || amount;
    if (amount < 0 || estimated < 0) { setErr('Amounts cannot be negative.'); return; }
    saveExpense({ id: initial?.id, eventId: f.eventId, category: f.category, description: f.description.trim(), vendor: f.vendor.trim() || undefined, estimated, amount, date: f.date, receipt: initial?.receipt ?? null }, me.id);
    toast.success(initial ? 'Expense updated' : 'Expense added', `${f.category} · ${money(amount)}`);
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={initial ? 'Edit expense' : 'Add expense'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} data-testid="save-expense">{initial ? 'Save changes' : 'Add expense'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Event" required className="sm:col-span-2"><Select value={f.eventId} onChange={(e) => setF({ ...f, eventId: e.target.value })}>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select></Field>
        <Field label="Category" required><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ExpenseCategory })}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Date" required><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Description" required className="sm:col-span-2"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Keynote speaker honorarium" /></Field>
        <Field label="Vendor" className="sm:col-span-2"><Input placeholder="e.g. Bloom & Vine Florals" value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} /></Field>
        <Field label="Estimated (₱)"><Input placeholder="0" type="number" min={0} inputMode="decimal" value={f.estimated} onChange={(e) => setF({ ...f, estimated: e.target.value })} className="font-mono" /></Field>
        <Field label="Actual (₱)" hint="Leave 0 if unpaid"><Input placeholder="0" type="number" min={0} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className="font-mono" /></Field>
      </div>
      {err && <p className="mt-3 text-sm text-danger" role="alert">{err}</p>}
    </Modal>
  );
}
