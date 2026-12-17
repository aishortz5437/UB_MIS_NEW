import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getFinancialProgress, getWorkTotalCost } from '@/lib/utils';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, Eye, Trash2 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { StatusBadge } from './StatusBadge';
import type { Work } from '@/types/database';
import { useAuth } from '@/hooks/useAuth';
import { getTechnicalChecklistProgress } from '@/lib/checklist';

interface WorksTableProps {
  works: Work[];
  isLoading?: boolean;
  showTechnicalProgress?: boolean;
  onFilteredCountChange?: (count: number) => void;
  onDisplayedWorksChange?: (works: Work[]) => void;
  onDelete?: (id: string, ubqn: string) => void;
  onApproveR2?: (id: string, ubqn: string) => void;
  onRejectR2?: (id: string, ubqn: string) => void;
}

type SortKey = 'ubqn' | 'client' | 'status' | 'dos' | 'doc' | 'tech_progress' | 'fin_progress';

export function WorksTable({ works, isLoading, showTechnicalProgress = false, onFilteredCountChange, onDisplayedWorksChange, onDelete, onApproveR2, onRejectR2 }: WorksTableProps) {
  const { hasPermission } = useAuth();
  const canDelete = hasPermission('delete');
  const canApprove = hasPermission('approval');
  const [sortState, setSortState] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>(null);
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [clientFilter, setClientFilter] = useState<string | null>(null);
  const [clientSearch, setClientSearch] = useState('');

  const uniqueClients = useMemo(() => {
    const excluded = new Set(['executive engineer', 'aiims', 'ae id s pauri']);
    const divisionRegex = /\b(CD|PD|TD)\b/i;
    const set = new Set<string>();
    works.forEach(w => {
      const name = (w.client_name || '').trim();
      if (name && !excluded.has(name.toLowerCase()) && divisionRegex.test(name)) {
        const normalized = name
          .replace(/\b(EE|Executive\s+Engineer|PWD)\b/gi, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (normalized) set.add(normalized);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [works]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return uniqueClients;
    return uniqueClients.filter(c => c.toLowerCase().includes(q));
  }, [uniqueClients, clientSearch]);

  const uniqueStatuses = useMemo(() => {
    const order = ['Pipeline', 'Running R1', 'Running R2', 'Completed C1', 'Completed C2', 'Completed C1*'];
    const set = new Set<string>();
    works.forEach(w => {
      if (w.status) set.add(w.status);
    });
    return Array.from(set).sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [works]);

  const displayedWorks = useMemo(() => {
    let filtered = statusFilter ? works.filter(w => w.status === statusFilter) : works;
    if (clientFilter) {
      const tokens = clientFilter.toLowerCase().split(/\s+/).filter(Boolean);
      filtered = filtered.filter(w => {
        const name = (w.client_name || '').trim().toLowerCase();
        return tokens.every(t => name.includes(t));
      });
    }
    if (!sortState) return filtered;
    const { key, dir } = sortState;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (key === 'dos' || key === 'doc') {
        const dateStrA = key === 'dos' ? (a.start_date || a.order_date) : a.due_date;
        const dateStrB = key === 'dos' ? (b.start_date || b.order_date) : b.due_date;
        const timeA = dateStrA ? new Date(dateStrA).getTime() : 0;
        const timeB = dateStrB ? new Date(dateStrB).getTime() : 0;
        cmp = (Number.isNaN(timeA) ? 0 : timeA) - (Number.isNaN(timeB) ? 0 : timeB);
      } else if (key === 'tech_progress') {
        cmp = getTechnicalChecklistProgress(a) - getTechnicalChecklistProgress(b);
      } else if (key === 'fin_progress') {
        cmp = getFinancialProgress(a) - getFinancialProgress(b);
      } else if (key === 'ubqn') {
        const ua = (a.ubqn?.includes('-') ? a.ubqn.split('-').pop()?.trim() : a.ubqn) || '';
        const ub = (b.ubqn?.includes('-') ? b.ubqn.split('-').pop()?.trim() : b.ubqn) || '';
        cmp = ua.localeCompare(ub, undefined, { numeric: true, sensitivity: 'base' });
      } else if (key === 'client') {
        const ca = (a.client_name || '').trim();
        const cb = (b.client_name || '').trim();
        cmp = ca.localeCompare(cb, undefined, { sensitivity: 'base' });
      } else if (key === 'status') {
        const sa = (a.status || '').trim();
        const sb = (b.status || '').trim();
        cmp = sa.localeCompare(sb, undefined, { sensitivity: 'base' });
      }
      return dir === 'asc' ? cmp : -cmp;
    });
  }, [works, sortState, statusFilter, clientFilter]);

  const showDosDoc = useMemo(() => {
    const dosDocStatuses = new Set(['Running R1', 'Completed C1', 'Completed C2', 'Completed C1*']);
    return (
      (statusFilter !== null && dosDocStatuses.has(statusFilter)) ||
      (displayedWorks.length > 0 && displayedWorks.every((w) => dosDocStatuses.has(w.status)))
    );
  }, [statusFilter, displayedWorks]);

  const formatShortDate = (value?: string | null) => {
    if (!value) return '-';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const totals = useMemo(() => {
    const count = displayedWorks.length;
    const totalCost = displayedWorks.reduce((sum, w) => sum + getWorkTotalCost(w), 0);
    const totalFinReceived = displayedWorks.reduce((sum, w) => sum + (Number(w.financial_data?.amount) || 0), 0);
    const avgTechProgress = count > 0
      ? Math.round(displayedWorks.reduce((sum, w) => sum + getTechnicalChecklistProgress(w), 0) / count)
      : 0;
    return { totalCost, totalFinReceived, avgTechProgress };
  }, [displayedWorks]);

  useEffect(() => {
    onFilteredCountChange?.(displayedWorks.length);
    onDisplayedWorksChange?.(displayedWorks);
  }, [displayedWorks, onFilteredCountChange, onDisplayedWorksChange]);

  const toggleSort = (key: SortKey) => {
    setSortState(prev => {
      if (!prev || prev.key !== key) return { key, dir: 'desc' };
      if (prev.dir === 'desc') return { key, dir: 'asc' };
      return null;
    });
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortState?.key === key) {
      return sortState.dir === 'desc'
        ? <ArrowDown className="h-3.5 w-3.5 text-primary" />
        : <ArrowUp className="h-3.5 w-3.5 text-primary" />;
    }
    return <ArrowUpDown className="h-3.5 w-3.5 opacity-60" />;
  };

  if (isLoading) {
    return (
      <div className="w-full overflow-x-auto border-t [border-image:linear-gradient(to_right,transparent,hsl(var(--foreground)/0.3),transparent)1]">
        <Table>
          <TableHeader>
            <TableRow className="border-b [border-image:linear-gradient(to_right,transparent,hsl(var(--foreground)/0.3),transparent)1] bg-transparent hover:bg-transparent">
              <TableHead className="w-24 px-4 font-medium text-muted-foreground text-xs">UBQN</TableHead>
              <TableHead className="min-w-[250px] font-medium text-muted-foreground text-xs">Work Name</TableHead>
              <TableHead className="font-medium text-muted-foreground text-xs">Client</TableHead>
              <TableHead className="font-medium text-muted-foreground text-xs">Sectors</TableHead>
              <TableHead className="font-medium text-muted-foreground text-xs">
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer select-none"
                    title="Filter by Status"
                  >
                    <span className={statusFilter ? 'text-primary font-semibold' : ''}>
                      {statusFilter || 'Status'}
                    </span>
                    <ChevronDown className={`h-3.5 w-3.5 ${statusFilter ? 'text-primary' : 'opacity-60'}`} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-44">
                  <DropdownMenuItem onClick={() => setStatusFilter(null)} className="justify-between">
                    <span>All Statuses</span>
                    {!statusFilter && <Check className="h-3.5 w-3.5 text-primary" />}
                  </DropdownMenuItem>
                  {uniqueStatuses.map((status) => (
                    <DropdownMenuItem
                      key={status}
                      onClick={() => setStatusFilter(status)}
                      className="justify-between"
                    >
                      <span>{status}</span>
                      {statusFilter === status && <Check className="h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </TableHead>
              {showTechnicalProgress && (
                <TableHead className="text-right font-medium text-muted-foreground text-xs whitespace-nowrap">Tech Progress</TableHead>
              )}
              <TableHead className="text-right font-medium pr-6 text-muted-foreground text-xs">Consultancy Cost</TableHead>
            {showTechnicalProgress && (
              <TableHead className="text-right font-medium text-muted-foreground text-xs whitespace-nowrap">Fin Progress</TableHead>
            )}
              {showTechnicalProgress && (
                <TableHead className="text-right font-medium text-muted-foreground text-xs whitespace-nowrap">Fin Progress</TableHead>
              )}
              <TableHead className="w-24 text-center font-medium text-muted-foreground text-xs">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i} className="border-b [border-image:linear-gradient(to_right,transparent,hsl(var(--foreground)/0.3),transparent)1] last:border-0 hover:bg-transparent">
                <TableCell className="px-4"><Skeleton className="h-4 w-16" /></TableCell>
                <TableCell className="py-4"><Skeleton className="h-4 w-48" /></TableCell>
                <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                <TableCell><Skeleton className="h-6 w-24 rounded-full" /></TableCell>
                {showTechnicalProgress && (
                  <TableCell className="text-right"><div className="flex justify-end"><Skeleton className="h-4 w-12" /></div></TableCell>
                )}
                <TableCell className="text-right pr-6"><div className="flex justify-end"><Skeleton className="h-4 w-24" /></div></TableCell>
                {showTechnicalProgress && (
                  <TableCell className="text-right"><div className="flex justify-end"><Skeleton className="h-4 w-12" /></div></TableCell>
                )}
                <TableCell><div className="flex justify-center"><Skeleton className="h-8 w-8 rounded-md" /></div></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  if (works.length === 0) {
    return (
      <div className="table-container">
        <div className="flex h-64 flex-col items-center justify-center gap-2 text-muted-foreground">
          <p className="font-medium">No works found in the registry.</p>
          <Link to="/works/new">
            <Button variant="outline" size="sm" className="mt-2 font-bold">
              Add your first work
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto border-t [border-image:linear-gradient(to_right,transparent,hsl(var(--foreground)/0.3),transparent)1]">
      <Table>
        <TableHeader>
          <TableRow className="border-b [border-image:linear-gradient(to_right,transparent,hsl(var(--foreground)/0.3),transparent)1] bg-transparent hover:bg-transparent">
            <TableHead className="w-24 px-4 font-medium text-muted-foreground text-xs">
              <button
                type="button"
                onClick={() => toggleSort('ubqn')}
                className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer select-none"
                title="Sort by UBQN"
              >
                <span>UBQN</span>
                {renderSortIcon('ubqn')}
              </button>
            </TableHead>
            <TableHead className="min-w-[250px] font-medium text-muted-foreground text-xs">Work Name</TableHead>
            <TableHead className="font-medium text-muted-foreground text-xs">
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer select-none max-w-[180px]"
                    title="Filter by Client"
                  >
                    <span className={`truncate ${clientFilter ? 'text-primary font-semibold' : ''}`}>
                      {clientFilter || 'Client'}
                    </span>
                    <ChevronDown className={`h-3.5 w-3.5 shrink-0 ${clientFilter ? 'text-primary' : 'opacity-60'}`} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-64 p-0">
                  <div className="p-2 border-b border-border/50 sticky top-0 bg-popover z-10">
                    <input
                      type="text"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                      placeholder="Search CD / PD / TD..."
                      className="w-full rounded-md border border-border/60 bg-background px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div className="max-h-64 overflow-y-auto p-1">
                    <DropdownMenuItem onClick={() => setClientFilter(null)} className="justify-between">
                      <span>All Clients</span>
                      {!clientFilter && <Check className="h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                    {filteredClients.map((client) => (
                      <DropdownMenuItem
                        key={client}
                        onClick={() => setClientFilter(client)}
                        className="justify-between gap-2"
                      >
                        <span className="truncate">{client}</span>
                        {clientFilter === client && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                      </DropdownMenuItem>
                    ))}
                    {filteredClients.length === 0 && (
                      <div className="px-2 py-3 text-center text-xs text-muted-foreground">No matching clients</div>
                    )}
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            </TableHead>
            <TableHead className="font-medium text-muted-foreground text-xs">Sectors</TableHead>
            <TableHead className="font-medium text-muted-foreground text-xs">
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer select-none"
                    title="Filter by Status"
                  >
                    <span className={statusFilter ? 'text-primary font-semibold' : ''}>
                      {statusFilter || 'Status'}
                    </span>
                    <ChevronDown className={`h-3.5 w-3.5 ${statusFilter ? 'text-primary' : 'opacity-60'}`} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-44">
                  <DropdownMenuItem onClick={() => setStatusFilter(null)} className="justify-between">
                    <span>All Statuses</span>
                    {!statusFilter && <Check className="h-3.5 w-3.5 text-primary" />}
                  </DropdownMenuItem>
                  {uniqueStatuses.map((status) => (
                    <DropdownMenuItem
                      key={status}
                      onClick={() => setStatusFilter(status)}
                      className="justify-between"
                    >
                      <span>{status}</span>
                      {statusFilter === status && <Check className="h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </TableHead>
            {showDosDoc && (
              <>
                <TableHead className="font-medium text-muted-foreground text-xs whitespace-nowrap" title="Date of Start">
                  <button
                    type="button"
                    onClick={() => toggleSort('dos')}
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer select-none"
                    title="Sort by Date of Start"
                  >
                    <span>DOS</span>
                    {renderSortIcon('dos')}
                  </button>
                </TableHead>
                <TableHead className="font-medium text-muted-foreground text-xs whitespace-nowrap" title="Date of Completion">
                  <button
                    type="button"
                    onClick={() => toggleSort('doc')}
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer select-none"
                    title="Sort by Date of Completion"
                  >
                    <span>DOC</span>
                    {renderSortIcon('doc')}
                  </button>
                </TableHead>
              </>
            )}
            {showTechnicalProgress && (
              <TableHead className="text-right font-medium text-muted-foreground text-xs whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('tech_progress')}
                  className="inline-flex items-center justify-end gap-1 ml-auto hover:text-foreground transition-colors cursor-pointer select-none"
                  title="Sort by technical checklist progress"
                >
                  <span>Tech Progress</span>
                  {renderSortIcon('tech_progress')}
                </button>
              </TableHead>
            )}
            <TableHead className="text-right font-medium pr-6 text-muted-foreground text-xs">Consultancy Cost</TableHead>
            {showTechnicalProgress && (
              <TableHead className="text-right font-medium text-muted-foreground text-xs whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort('fin_progress')}
                  className="inline-flex items-center justify-end gap-1 ml-auto hover:text-foreground transition-colors cursor-pointer select-none"
                  title="Sort by financial progress"
                >
                  <span>Fin Progress</span>
                  {renderSortIcon('fin_progress')}
                </button>
              </TableHead>
            )}
            <TableHead className="w-24 text-center font-medium text-muted-foreground text-xs">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {displayedWorks.length > 0 && (
            <TableRow className="bg-muted/30 hover:bg-muted/30 border-b font-semibold">
              <TableCell colSpan={showDosDoc ? 7 : 5} className="px-4 py-2.5 text-xs uppercase tracking-wider text-muted-foreground">
                Total ({displayedWorks.length} {displayedWorks.length === 1 ? 'work' : 'works'})
              </TableCell>
              {showTechnicalProgress && (
                <TableCell className="text-right font-mono text-xs font-bold whitespace-nowrap py-2.5">
                  {totals.avgTechProgress}%
                </TableCell>
              )}
              <TableCell className="text-right font-mono text-sm font-black pr-6 text-primary font-heading whitespace-nowrap py-2.5">
                ₹{totals.totalCost.toLocaleString('en-IN')}
              </TableCell>
              {showTechnicalProgress && (
                <TableCell className="text-right font-mono text-xs font-bold whitespace-nowrap py-2.5 text-emerald-600 dark:text-emerald-400">
                  ₹{totals.totalFinReceived.toLocaleString('en-IN')}
                </TableCell>
              )}
              <TableCell />
            </TableRow>
          )}
          {displayedWorks.map((work, index) => {
            const displayClientName = (work.client_name || '').trim();
            const sanitizedClientName = displayClientName.toLowerCase() === 'executive engineer' ? '' : displayClientName;

            return (
              <TableRow
                key={work.id}
                className="group transition-colors hover:bg-muted/20 border-b [border-image:linear-gradient(to_right,transparent,hsl(var(--foreground)/0.3),transparent)1] last:border-0"
              >
                {/* UBQN */}
                <TableCell className="px-4 font-mono text-xs font-bold text-muted-foreground whitespace-nowrap">
                  {work.ubqn?.includes('-') ? work.ubqn.split('-').pop()?.trim() : work.ubqn}
                </TableCell>

                {/* Work Name */}
                <TableCell className="max-w-md py-4">
                  <Link
                    to={`/works/${work.id}`}
                    className="line-clamp-2 font-semibold text-foreground transition-colors hover:text-primary hover:underline"
                    title={work.work_name}
                  >
                    {work.work_name}
                  </Link>
                </TableCell>

                {/* Client */}
                <TableCell className="max-w-[220px]">
                  <div className="flex flex-col gap-1 items-start">
                    <span
                      className="text-sm text-muted-foreground font-medium whitespace-nowrap overflow-hidden text-ellipsis"
                      title={sanitizedClientName || ''}
                    >
                      {sanitizedClientName || '-'}
                    </span>
                    {(work as any).firm === 'URBANBUILD™ Pvt. Ltd.' && (
                      <span className="shrink-0 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20 text-[8px] font-black px-1.5 py-0.5 rounded-[4px] uppercase tracking-wider">
                        Pvt. Ltd.
                      </span>
                    )}
                  </div>
                </TableCell>

                <TableCell>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-tight ${
                      work.division?.code?.toUpperCase() === 'ENS'
                        ? 'bg-green-700 text-white'
                        : work.division?.code?.toUpperCase() === 'ARCH' || work.division?.code?.toUpperCase() === 'AR' || work.division?.code?.toUpperCase() === 'BTP'
                        ? 'bg-yellow-400 text-slate-900 border border-yellow-500/20'
                        : work.division?.code?.toUpperCase() === 'WRE'
                        ? 'bg-cyan-600 text-white'
                        : work.division?.code?.toUpperCase() === 'RNB'
                        ? 'text-muted-foreground'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}>
                      {work.division?.code || '-'}
                    </span>
                    {(work.subcategory === 'Road' || work.subcategory === 'Bridge') && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-tight ${work.subcategory === 'Road'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-orange-600 text-white shadow-sm'
                          }`}
                      >
                        {work.subcategory}
                      </span>
                    )}
                  </div>
                </TableCell>

                {/* Status */}
                <TableCell>
                  <StatusBadge status={work.status} pendingR2={work.pending_r2_approval} />
                </TableCell>

                {/* DOS & DOC (Running R1) */}
                {showDosDoc && (
                  <>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap font-mono">
                      {formatShortDate(work.start_date || work.order_date)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap font-mono">
                      {formatShortDate(work.due_date)}
                    </TableCell>
                  </>
                )}

                {/* Technical Checklist Progress */}
                {showTechnicalProgress && (
                  <TableCell className="text-right font-mono text-xs font-bold whitespace-nowrap">
                    {(() => {
                      const pct = getTechnicalChecklistProgress(work);
                      return (
                        <span className={
                          pct === 100
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : pct >= 50
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-muted-foreground'
                        }>
                          {pct}%
                        </span>
                      );
                    })()}
                  </TableCell>
                )}

                {/* Cost */}
                <TableCell className="text-right font-mono text-sm font-black pr-6 text-primary font-heading">
                  {typeof work.metadata?.display_total === 'string' && work.metadata.display_total.trim()
                    ? <span className="whitespace-nowrap text-xs">{work.metadata.display_total}</span>
                    : `₹${getWorkTotalCost(work).toLocaleString('en-IN')}`}
                </TableCell>

                {/* Financial Progress */}
                {showTechnicalProgress && (
                  <TableCell className="text-right font-mono text-xs font-bold whitespace-nowrap">
                    {(() => {
                      const pct = getFinancialProgress(work);
                      const received = Number(work.financial_data?.amount) || 0;
                      return (
                        <span className={
                          pct === 100
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : pct >= 50
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-muted-foreground'
                        }>
                          ₹{received.toLocaleString('en-IN')}
                        </span>
                      );
                    })()}
                  </TableCell>
                )}

                {/* Actions */}
                <TableCell>
                  <div className="flex items-center justify-center">
                    {work.pending_r2_approval && onApproveR2 && onRejectR2 && canApprove && (
                      <>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => onApproveR2(work.id, work.ubqn || '')}
                          className="h-8 w-8 text-amber-600 hover:bg-amber-500/10 hover:text-amber-700 transition-all mr-1"
                          title="Approve R2 Request"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                          <span className="sr-only">Approve</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => onRejectR2(work.id, work.ubqn || '')}
                          className="h-8 w-8 text-muted-foreground hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 transition-all mr-1"
                          title="Reject R2 Request"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                          <span className="sr-only">Reject</span>
                        </Button>
                      </>
                    )}

                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:bg-primary/10 hover:text-primary transition-all"
                      asChild
                    >
                      <Link to={`/works/${work.id}`}>
                        <Eye className="h-4 w-4" />
                        <span className="sr-only">View Details</span>
                      </Link>
                    </Button>

                    {onDelete && canDelete && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 transition-all"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span className="sr-only">Delete</span>
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete Work Order?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This will permanently delete the work order <span className="font-bold text-foreground">{work.ubqn}</span> and all associated data. This action cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => onDelete(work.id, work.ubqn || '')}
                              className="bg-red-600 hover:bg-red-700"
                            >
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}