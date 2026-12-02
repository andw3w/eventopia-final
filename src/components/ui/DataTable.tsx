import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePaged } from '@/hooks/usePaged';
import { Checkbox } from './Field';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  sort?: (row: T) => string | number;
  className?: string;
  headerClassName?: string;
}

/**
 * Responsive data table: a sortable, paginated table on tablet/desktop,
 * converting into stacked record cards on phones (via mobileCard).
 */
export function DataTable<T>({
  rows, columns, rowKey, mobileCard, pageSize = 10, empty, selectable, selected, onSelectedChange, initialSort, caption, onRowClick, rowVersion,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (r: T) => string;
  mobileCard: (r: T, sel?: { checked: boolean; toggle: () => void }) => ReactNode;
  pageSize?: number;
  empty?: ReactNode;
  selectable?: boolean;
  selected?: string[];
  onSelectedChange?: (ids: string[]) => void;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  caption?: string;
  onRowClick?: (r: T) => void;
  /** When a row's version string changes (e.g. status), the row is briefly highlighted. */
  rowVersion?: (r: T) => string;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  // --- updated-row highlight -------------------------------------------------
  const versions = useRef<Map<string, string> | null>(null);
  const flashUntil = useRef(new Map<string, number>());
  const now = Date.now();
  if (rowVersion && versions.current) {
    for (const r of rows) {
      const k = rowKey(r), v = rowVersion(r), before = versions.current.get(k);
      if (before !== undefined && before !== v) flashUntil.current.set(k, now + 1600);
    }
  }
  useEffect(() => { if (rowVersion) versions.current = new Map(rows.map((r) => [rowKey(r), rowVersion(r)])); });
  const flashing = (k: string) => (flashUntil.current.get(k) ?? 0) > now;
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const s = [...rows].sort((a, b) => {
      const va = col.sort!(a), vb = col.sort!(b);
      return typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
    });
    return sort.dir === 'desc' ? s.reverse() : s;
  }, [rows, sort, columns]);
  const { slice, page, pages, setPage, total } = usePaged(sorted, pageSize);
  const sel = new Set(selected ?? []);
  const allOnPage = slice.length > 0 && slice.every((r) => sel.has(rowKey(r)));
  const toggle = (id: string) => {
    const next = new Set(sel);
    next.has(id) ? next.delete(id) : next.add(id);
    onSelectedChange?.([...next]);
  };
  const toggleAll = () => {
    const next = new Set(sel);
    slice.forEach((r) => (allOnPage ? next.delete(rowKey(r)) : next.add(rowKey(r))));
    onSelectedChange?.([...next]);
  };

  if (!rows.length) return <>{empty}</>;

  return (
    <div>
      {/* phones: record cards */}
      <ul className="space-y-3 md:hidden">
        {slice.map((r) => (
          <li key={rowKey(r)} className={cn('rounded-2xl', flashing(rowKey(r)) && 'row-flash')}>{mobileCard(r, selectable ? { checked: sel.has(rowKey(r)), toggle: () => toggle(rowKey(r)) } : undefined)}</li>
        ))}
      </ul>
      {/* tablet & desktop: table */}
      <div className="scroll-x hidden md:block">
        <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {selectable && <th scope="col" className="w-10 border-b border-line bg-surface2/50 px-3 py-3 first:rounded-tl-xl"><Checkbox label="Select all on page" checked={allOnPage} indeterminate={!allOnPage && slice.some((r) => sel.has(rowKey(r)))} onChange={toggleAll} /></th>}
              {columns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <th key={c.key} scope="col" aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn('whitespace-nowrap border-b border-line bg-surface2/50 px-4 py-3 text-left text-[0.72rem] font-semibold uppercase tracking-wider text-muted first:rounded-tl-xl last:rounded-tr-xl', c.headerClassName)}>
                    {c.sort ? (
                      <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setSort(active ? { key: c.key, dir: sort!.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: 'asc' })}>
                        {c.header}
                        {active ? (sort!.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-40" />}
                      </button>
                    ) : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          {/* Re-keyed on sort/page so the new order fades in instead of jumping */}
          <tbody key={`${sort?.key ?? ''}:${sort?.dir ?? ''}:${page}`} className="animate-fade-in">
            {slice.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cn('group transition-colors duration-[var(--motion-fast)] hover:bg-surface2/40', onRowClick && 'cursor-pointer', sel.has(rowKey(r)) && 'bg-lime/10', flashing(rowKey(r)) && 'row-flash')}>
                {selectable && <td className="border-b border-line/60 px-3 py-3" onClick={(e) => e.stopPropagation()}><Checkbox label="Select row" checked={sel.has(rowKey(r))} onChange={() => toggle(rowKey(r))} /></td>}
                {columns.map((c) => <td key={c.key} className={cn('border-b border-line/60 px-4 py-3 align-middle', c.className)}>{c.cell(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && <Pagination page={page} pages={pages} total={total} pageSize={pageSize} onChange={setPage} />}
    </div>
  );
}

export function Pagination({ page, pages, total, pageSize, onChange }: { page: number; pages: number; total: number; pageSize: number; onChange: (p: number) => void }) {
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="mt-4 flex items-center justify-between gap-3" aria-label="Pagination">
      <p className="text-xs text-muted tabular">Showing {from}–{to} of {total}</p>
      <div className="flex items-center gap-1">
        <button className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface disabled:opacity-40" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
        <span className="px-2 text-sm font-medium tabular">{page} / {pages}</span>
        <button className="flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface disabled:opacity-40" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </nav>
  );
}
