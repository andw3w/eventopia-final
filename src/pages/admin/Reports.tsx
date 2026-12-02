import { useMemo, useState } from 'react';
import { FileText, Download, Eye, FileSpreadsheet, CalendarRange, UserCheck, Building2, Wallet, Users, BarChart3 } from 'lucide-react';
import { useData } from '@/store/data';
import { PageHeader } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { budgetSummary, eventPhase, eventStats, venueUtilization } from '@/lib/selectors';
import { downloadReportPDF, type ReportSection } from '@/lib/pdf';
import { addDaysYMD, downloadText, fmtDate, num, pct, money, todayYMD, toCSV } from '@/lib/utils';
import { toast } from '@/store/toast';
import { ROLE_LABEL } from '@/layouts/nav';

type Report = { id: string; title: string; description: string; icon: typeof FileText; build: () => { sections: ReportSection[]; csv: Record<string, unknown>[] } };

export default function Reports() {
  const { users, events, registrations, venues, expenses } = useData();
  const [range, setRange] = useState(90);
  const [preview, setPreview] = useState<Report | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const from = range === 0 ? '0000-00-00' : addDaysYMD(todayYMD(), -range);
  const label = range === 0 ? 'All time' : `Last ${range} days + upcoming`;

  const reports: Report[] = useMemo(() => {
    const evs = events.filter((e) => e.status !== 'draft' && e.date >= from);
    const stats = evs.map((e) => ({ e, s: eventStats({ registrations }, e), b: budgetSummary({ expenses }, e) }));
    const totReg = stats.reduce((a, b) => a + b.s.total, 0);
    const totAp = stats.reduce((a, b) => a + b.s.approved, 0);
    const totAt = stats.reduce((a, b) => a + b.s.attended, 0);
    return [
      { id: 'summary', title: 'Platform summary', description: 'Headline figures for users, events, registrations and attendance.', icon: BarChart3, build: () => ({
        sections: [
          { heading: 'Key figures', kv: [['Users', num(users.length)], ['Participants', num(users.filter((u) => u.role === 'participant').length)], ['Organizers', num(users.filter((u) => u.role === 'organizer').length)], ['Events', num(evs.length)], ['Registrations', num(totReg)], ['Attendance rate', pct(totAp ? (totAt / totAp) * 100 : 0)]] },
          { heading: 'Events by category', table: { head: ['Category', 'Events', 'Registrations', 'Attended'], rows: [...new Set(evs.map((e) => e.category))].map((c) => { const s = stats.filter((x) => x.e.category === c); return [c, s.length, s.reduce((a, b) => a + b.s.total, 0), s.reduce((a, b) => a + b.s.attended, 0)]; }) } },
          { heading: 'Notes', note: 'Figures are computed from the workspace data at the time of export.' },
        ],
        csv: stats.map(({ e, s }) => ({ event: e.title, category: e.category, date: e.date, registrations: s.total, approved: s.approved, attended: s.attended })),
      }) },
      { id: 'events', title: 'Event performance', description: 'Registrations, fill rate and status for every event in range.', icon: CalendarRange, build: () => ({
        sections: [{ heading: 'Events', table: { head: ['Event', 'Date', 'Status', 'Regs', 'Fill %', 'Attended'], rows: stats.map(({ e, s }) => [e.title, fmtDate(e.date, 'MMM d, yyyy'), eventPhase(e), s.total, pct(s.fill * 100), s.attended]) } }],
        csv: stats.map(({ e, s }) => ({ event: e.title, date: e.date, status: eventPhase(e), organizer: e.organizerName, capacity: e.maxParticipants, registrations: s.total, fill: Math.round(s.fill * 100), attended: s.attended })),
      }) },
      { id: 'attendance', title: 'Attendance report', description: 'Approved versus checked-in participants for completed events.', icon: UserCheck, build: () => {
        const done = stats.filter(({ e }) => eventPhase(e) === 'completed');
        return {
          sections: [{ heading: 'Attendance overview', kv: [['Completed events', String(done.length)], ['Approved', num(done.reduce((a, b) => a + b.s.approved, 0))], ['Checked in', num(done.reduce((a, b) => a + b.s.attended, 0))]] }, { heading: 'By event', table: { head: ['Event', 'Date', 'Approved', 'Attended', 'Rate'], rows: done.map(({ e, s }) => [e.title, fmtDate(e.date, 'MMM d'), s.approved, s.attended, pct(s.attendanceRate * 100)]) } }],
          csv: done.map(({ e, s }) => ({ event: e.title, date: e.date, approved: s.approved, attended: s.attended, rate: Math.round(s.attendanceRate * 100) })),
        };
      } },
      { id: 'venues', title: 'Venue utilization', description: 'Event hours and bookings per venue.', icon: Building2, build: () => {
        const v = venueUtilization({ events: evs }, venues);
        return { sections: [{ heading: 'Venue usage', table: { head: ['Venue', 'Events', 'Hours'], rows: v.map((x) => [x.name, x.events, x.hours]) } }], csv: v };
      } },
      { id: 'finance', title: 'Financial summary', description: 'Budgets, actual spend and remaining balance per event.', icon: Wallet, build: () => ({
        sections: [
          { heading: 'Totals', kv: [['Total budget', money(stats.reduce((a, b) => a + b.b.budget, 0))], ['Total spent', money(stats.reduce((a, b) => a + b.b.spent, 0))], ['Remaining', money(stats.reduce((a, b) => a + b.b.remaining, 0))]] },
          { heading: 'By event', table: { head: ['Event', 'Budget', 'Spent', 'Remaining', 'Used'], rows: stats.filter((x) => x.b.budget > 0).map(({ e, b }) => [e.title, money(b.budget), money(b.spent), money(b.remaining), pct(b.utilization * 100)]) } },
        ],
        csv: stats.map(({ e, b }) => ({ event: e.title, budget: b.budget, spent: b.spent, remaining: b.remaining, utilization: Math.round(b.utilization * 100) })),
      }) },
      { id: 'users', title: 'User directory', description: 'All accounts with role, college and activity.', icon: Users, build: () => ({
        sections: [{ heading: 'Accounts', table: { head: ['Name', 'Role', 'College / Office', 'Status', 'Regs'], rows: users.map((u) => [u.name, ROLE_LABEL[u.role], u.department, u.status, registrations.filter((r) => r.userId === u.id).length]) } }],
        csv: users.map((u) => ({ name: u.name, email: u.email, role: u.role, department: u.department, status: u.status })),
      }) },
    ];
  }, [users, events, registrations, venues, expenses, from]);

  const pdf = async (r: Report) => {
    setBusy(r.id);
    const { sections } = r.build();
    await downloadReportPDF(r.title, label, sections, `eventopia-${r.id}-report.pdf`);
    setBusy(null);
    toast.success('Report downloaded', `${r.title} (PDF)`);
  };
  const csv = (r: Report) => { downloadText(`eventopia-${r.id}.csv`, toCSV(r.build().csv)); toast.success('CSV exported', r.title); };
  const pv = preview?.build();

  return (
    <div>
      <PageHeader eyebrow="Reports" title="Downloadable reports" description="Generate PDF and CSV reports from your current workspace data."
        actions={<Select value={range} onChange={(e) => setRange(Number(e.target.value))} aria-label="Report range"><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={180}>Last 180 days</option><option value={0}>All time</option></Select>} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((r, i) => (
          <article key={r.id} className="card-flat flex flex-col p-5">
            <div className="flex items-start justify-between">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand/10 text-gold-ink dark:bg-lime/10"><r.icon className="h-5 w-5" /></span>
              <span className="font-display text-xl font-semibold text-gold-ink">R{String(i + 1).padStart(2, '0')}</span>
            </div>
            <h2 className="mt-4 font-display text-lg font-semibold">{r.title}</h2>
            <p className="mt-1 text-sm text-muted">{r.description}</p>
            <p className="mt-3 text-xs text-muted">{label}</p>
            <div className="mt-auto flex gap-2 pt-5">
              <Button variant="secondary" size="sm" icon={<Eye className="h-4 w-4" />} onClick={() => setPreview(r)}>Preview</Button>
              <Button size="sm" icon={<Download className="h-4 w-4" />} loading={busy === r.id} onClick={() => pdf(r)}>PDF</Button>
              <Button variant="ghost" size="sm" icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => csv(r)}>CSV</Button>
            </div>
          </article>
        ))}
      </div>
      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview?.title ?? ''} description={label} size="lg"
        footer={preview && <><Button variant="secondary" onClick={() => csv(preview)}>CSV</Button><Button icon={<Download className="h-4 w-4" />} loading={busy === preview.id} onClick={() => pdf(preview)}>Download PDF</Button></>}>
        {pv && (
          <div className="space-y-6">
            {pv.sections.map((s) => (
              <section key={s.heading}>
                <p className="eyebrow mb-2 border-b border-champagne/60 pb-1">{s.heading}</p>
                {s.kv && <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">{s.kv.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-display text-xl font-semibold tabular">{v}</dd></div>)}</dl>}
                {s.table && (
                  <div className="scroll-x"><table className="w-full min-w-[480px] text-sm"><thead><tr>{s.table.head.map((h) => <th key={h} className="border-b border-line bg-surface2/60 px-3 py-2 text-left text-xs font-semibold text-muted">{h}</th>)}</tr></thead>
                    <tbody>{s.table.rows.slice(0, 40).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border-b border-line/60 px-3 py-2">{c}</td>)}</tr>)}</tbody></table>
                    {s.table.rows.length > 40 && <p className="mt-2 text-xs text-muted">Showing 40 of {s.table.rows.length} rows — the PDF includes all rows.</p>}
                    {!s.table.rows.length && <p className="py-4 text-center text-sm text-muted">No data in this range.</p>}
                  </div>
                )}
                {s.note && <p className="text-sm italic text-muted">{s.note}</p>}
              </section>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
