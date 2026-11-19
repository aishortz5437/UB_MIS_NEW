import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, FileText, FileCheck2, Receipt, ChevronDown, Download } from 'lucide-react';
import ExcelJS from 'exceljs';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { WorksTable } from '@/components/works/WorksTable';
import { WorkFilters } from '@/components/works/WorkFilters';
import type { Work, Division } from '@/types/database';
import { format, parseISO } from 'date-fns';
import { useAuth } from '@/hooks/useAuth';
import { getReadableError } from '@/lib/errorHandler';
import { ensureWreDivision, getFinancialProgress, getWorkTotalCost } from '@/lib/utils';
import { getTechnicalChecklistProgress } from '@/lib/checklist';
import { PageTransition } from '@/components/layout/PageTransition';
import { motion } from 'framer-motion';

export default function Works() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [works, setWorks] = useState<Work[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [loading, setLoading] = useState(true);
  const { role, hasPermission } = useAuth();
  const canDelete = hasPermission('delete');
  const canApprove = hasPermission('approval');

  // Filter state - Preserved in sessionStorage
  const [search, setSearch] = useState(() => sessionStorage.getItem('works_search') || '');

  const [divisionFilter, setDivisionFilter] = useState(() => 
    searchParams.get('division') || sessionStorage.getItem('works_division') || 'all'
  );
  const [statusFilter, setStatusFilter] = useState(() => sessionStorage.getItem('works_status') || 'all');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(() => 
    (sessionStorage.getItem('works_sort') as 'asc' | 'desc') || 'desc'
  );
  const [pvtLtdOnly, setPvtLtdOnly] = useState(() => sessionStorage.getItem('works_pvtLtd') === 'true');

  useEffect(() => {
    sessionStorage.setItem('works_search', search);
    sessionStorage.setItem('works_division', divisionFilter);
    sessionStorage.setItem('works_status', statusFilter);
    sessionStorage.setItem('works_sort', sortOrder);
    sessionStorage.setItem('works_pvtLtd', pvtLtdOnly.toString());
  }, [search, divisionFilter, statusFilter, sortOrder, pvtLtdOnly]);

  useEffect(() => {
    async function fetchData() {
      // Simplified fetch: Removed employees lookup
      const [worksRes, divisionsRes] = await Promise.all([
        supabase
          .from('works')
          .select('*, division:divisions(*)')
          .order('created_at', { ascending: false }),
        supabase.from('divisions').select('*'),
      ]);

      setWorks(((worksRes.data || []) as unknown) as Work[]);
      const ensuredDivisions = await ensureWreDivision(divisionsRes.data, supabase);
      setDivisions(ensuredDivisions);
      setLoading(false);
    }

    fetchData();
  }, []);

  // Filter works logic updated for the new schema (ubqn and consultancy_cost)
  const filteredWorks = works.filter((work) => {
    // Apply Pvt Ltd filter if enabled
    if (pvtLtdOnly && (work as any).firm !== 'URBANBUILD™ Pvt. Ltd.') {
      return false;
    }
    const searchLower = search.toLowerCase();

    // Search logic updated: Uses 'ubqn' instead of 'sn_no' or 'qtn_no'
    if (search) {
      const matchesWorkName = work.work_name?.toLowerCase().includes(searchLower);
      const matchesUBQN = work.ubqn?.toLowerCase().includes(searchLower);
      const matchesClient = work.client_name?.toLowerCase().includes(searchLower);

      if (!matchesWorkName && !matchesUBQN && !matchesClient) {
        return false;
      }
    }

    if (divisionFilter !== 'all') {
      if (divisionFilter === 'RnB-Road') {
        if (work.division?.code !== 'RnB' || work.subcategory !== 'Road') return false;
      } else if (divisionFilter === 'RnB-Bridge') {
        if (work.division?.code !== 'RnB' || work.subcategory !== 'Bridge') return false;
      } else if (divisionFilter === 'Arch' || divisionFilter === 'BTP') {
        if (work.division?.code !== 'Arch' && work.division?.code !== 'BTP') return false;
      } else if (work.division?.code !== divisionFilter) {
        return false;
      }
    }

    // Status is now case-sensitive 'Pipeline', 'Completed', etc.
    if (statusFilter !== 'all') {
      if (work.status !== statusFilter) return false;
    }

    return true;
  }).sort((a, b) => {
    // Sort by latest added by default
    const dateA = new Date(a.created_at || 0).getTime();
    const dateB = new Date(b.created_at || 0).getTime();

    const comparison = dateA - dateB;

    return sortOrder === 'asc' ? comparison : -comparison;
  });

  const hasFilters =
    search !== '' ||
    divisionFilter !== 'all' ||
    statusFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setDivisionFilter('all');
    setStatusFilter('all');
    setSearchParams({});
  };

  const deleteWorkWithRelations = async (id: string) => {
    // First delete quotation_items linked to any quotations for this work (quotation_items references quotation_id, not work_id)
    try {
      const { data: workQuotations } = await supabase
        .from('quotations')
        .select('id')
        .eq('work_id', id);

      if (workQuotations && workQuotations.length > 0) {
        const quoteIds = workQuotations.map(q => q.id);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase.from('quotation_items' as any) as any)
          .delete()
          .in('quotation_id', quoteIds);
      }
    } catch (err) {
      console.warn('Error cleaning up quotation_items for work:', err);
    }

    const relatedTables = [
      'attachments',
      'quotations',
      'forwarding_letters',
      'invoices',
      'remarks',
      'tasks',
      'tenders',
      'hand_receipts',
      'travel_requisitions',
    ] as const;

    for (const tableName of relatedTables) {
      try {
        const { error } = await (supabase.from(tableName as any) as any).delete().eq('work_id', id);

        if (error) {
          const lowerMessage = error.message.toLowerCase();
          const isMissingRelation =
            lowerMessage.includes('does not exist') ||
            lowerMessage.includes('column "work_id" does not exist') ||
            lowerMessage.includes('could not find the table');

          if (!isMissingRelation) {
            throw error;
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const lowerMessage = message.toLowerCase();
        const isMissingRelation =
          lowerMessage.includes('does not exist') ||
          lowerMessage.includes('column "work_id" does not exist') ||
          lowerMessage.includes('could not find the table');

        if (!isMissingRelation) {
          throw error;
        }
      }
    }

    const { error: workDeleteError } = await supabase.from('works').delete().eq('id', id);
    if (workDeleteError) {
      throw workDeleteError;
    }
  };

  const [exporting, setExporting] = useState(false);
  const [tableFilteredCount, setTableFilteredCount] = useState<number | null>(null);
  const [displayedTableWorks, setDisplayedTableWorks] = useState<Work[] | null>(null);

  const handleExportExcel = async () => {
    const worksToExport = displayedTableWorks ?? filteredWorks;
    if (worksToExport.length === 0) {
      toast.error('No works to export');
      return;
    }
    try {
      setExporting(true);
      const WorkbookClass = ExcelJS.Workbook || (ExcelJS as any).default?.Workbook;
      const workbook = new WorkbookClass();
      const sheet = workbook.addWorksheet('Works', {
        views: [{ state: 'frozen', ySplit: 4 }],
      });

      const columns = [
        { header: 'UBQN', key: 'ubqn', width: 16 },
        { header: 'Work Name', key: 'work_name', width: 44 },
        { header: 'Client', key: 'client', width: 28 },
        { header: 'Sector', key: 'sector', width: 12 },
        { header: 'Subcategory', key: 'subcategory', width: 14 },
        { header: 'Status', key: 'status', width: 16 },
        { header: 'Tech Progress', key: 'tech_progress', width: 15 },
        { header: 'Consultancy Cost', key: 'consultancy_cost', width: 20 },
        { header: 'Fin Progress', key: 'fin_progress', width: 15 },
        { header: 'Quotation', key: 'quotation', width: 22 },
      ];
      sheet.columns = columns.map(({ key, width }) => ({ key, width }));

      // Fetch latest linked quotation per work (matching by work_id, full ubqn, or short ubqn)
      const { data: allQuotations } = await supabase
        .from('quotations')
        .select('id, work_id, ubqn, reference_no, created_at')
        .order('created_at', { ascending: false });

      const extractShortUbqn = (val?: string | null) =>
        (val || '').split('-').pop()?.split('/').pop()?.trim().toLowerCase() || '';

      const quotationByWorkId = new Map<string, { id: string; label: string }>();
      const quotationByUbqn = new Map<string, { id: string; label: string }>();
      const quotationByShortUbqn = new Map<string, { id: string; label: string }>();

      (allQuotations || []).forEach((q: any) => {
        const entry = {
          id: q.id,
          label: q.reference_no || q.ubqn || 'View Quotation',
        };
        if (q.work_id && !quotationByWorkId.has(q.work_id)) {
          quotationByWorkId.set(q.work_id, entry);
        }
        if (q.ubqn && !quotationByUbqn.has(q.ubqn)) {
          quotationByUbqn.set(q.ubqn, entry);
        }
        const short = extractShortUbqn(q.ubqn);
        if (short && !quotationByShortUbqn.has(short)) {
          quotationByShortUbqn.set(short, entry);
        }
      });

      // Row 1: Title Heading (reflecting active filters)
      const activeDivisionLabel =
        divisionFilter !== 'all'
          ? divisions.find((d) => d.id === divisionFilter)?.code ||
            divisions.find((d) => d.id === divisionFilter)?.name ||
            divisionFilter
          : '';
      const uniqueTableStatuses = Array.from(new Set(worksToExport.map((w) => w.status).filter(Boolean)));
      const activeStatusLabel =
        statusFilter !== 'all'
          ? statusFilter
          : uniqueTableStatuses.length === 1 && worksToExport.length < works.length
          ? uniqueTableStatuses[0]
          : '';
      const headingParts = [
        activeDivisionLabel,
        activeStatusLabel,
        pvtLtdOnly ? 'PVT. LTD.' : '',
      ]
        .map((p) => p.trim().toUpperCase())
        .filter(Boolean);

      sheet.mergeCells('A1:J1');
      const titleCell = sheet.getCell('A1');
      titleCell.value = headingParts.length > 0
        ? `URBANBUILD™ — ${headingParts.join(' ')} WORKS REPORT`
        : 'URBANBUILD™ — WORKS REPORT';
      titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
      sheet.getRow(1).height = 30;

      // Row 2: Export Metadata
      sheet.mergeCells('A2:J2');
      const metaCell = sheet.getCell('A2');
      metaCell.value = `Exported on ${format(new Date(), 'dd MMM yyyy, hh:mm a')}  •  Total Works: ${worksToExport.length}`;
      metaCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
      metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      metaCell.alignment = { vertical: 'middle', horizontal: 'center' };
      sheet.getRow(2).height = 20;

      // Row 3: Spacer
      sheet.getRow(3).height = 8;

      // Row 4: Table Headers
      const headerRow = sheet.getRow(4);
      headerRow.values = columns.map((c) => c.header);
      headerRow.height = 24;
      headerRow.eachCell((cell: any, colNumber: number) => {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber >= 7 ? 'right' : colNumber === 4 || colNumber === 5 || colNumber === 6 ? 'center' : 'left',
          wrapText: true,
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF0F172A' } },
          bottom: { style: 'medium', color: { argb: 'FF334155' } },
          left: { style: 'thin', color: { argb: 'FF334155' } },
          right: { style: 'thin', color: { argb: 'FF334155' } },
        };
      });

      const thinBorder = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      let totalCostSum = 0;

      worksToExport.forEach((work, idx) => {
        const client = (work.client_name || '').trim();
        const sanitizedClient = client.toLowerCase() === 'executive engineer' ? '' : client;
        const techPct = getTechnicalChecklistProgress(work);
        const finPct = getFinancialProgress(work);
        const cost = getWorkTotalCost(work);
        totalCostSum += cost;

        const row = sheet.addRow({
          ubqn: work.ubqn?.includes('-') ? work.ubqn.split('-').pop()?.trim() : work.ubqn || '',
          work_name: work.work_name || '',
          client: sanitizedClient || '-',
          sector: work.division?.code || '-',
          subcategory: work.subcategory || '-',
          status: work.status || '',
          tech_progress: techPct / 100,
          consultancy_cost: cost,
          fin_progress: finPct / 100,
          quotation: '-',
        });

        const linkedQuote =
          quotationByWorkId.get(work.id) ||
          (work.ubqn ? quotationByUbqn.get(work.ubqn) : undefined) ||
          quotationByShortUbqn.get(extractShortUbqn(work.ubqn));
        if (linkedQuote) {
          const qCell = row.getCell('quotation');
          qCell.value = {
            text: linkedQuote.label,
            hyperlink: `${window.location.origin}/quotations/view/${linkedQuote.id}`,
          };
        }

        const isEven = idx % 2 === 1;
        const rowBg = isEven ? 'FFF8FAFC' : 'FFFFFFFF';

        row.eachCell((cell: any, colNumber: number) => {
          cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
          cell.border = thinBorder;
          cell.alignment = {
            vertical: 'middle',
            horizontal: colNumber >= 7 ? 'right' : colNumber === 4 || colNumber === 5 || colNumber === 6 ? 'center' : 'left',
            wrapText: colNumber === 2 || colNumber === 3,
          };

          if (colNumber === 1) {
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF334155' } };
          } else if (colNumber === 7 || colNumber === 9) {
            const pct = colNumber === 7 ? techPct : finPct;
            cell.numFmt = '0%';
            cell.font = {
              name: 'Calibri',
              size: 10,
              bold: true,
              color: { argb: pct === 100 ? 'FF059669' : pct >= 50 ? 'FF2563EB' : pct === 0 ? 'FFDC2626' : 'FF64748B' },
            };
          } else if (colNumber === 8) {
            cell.numFmt = '₹#,##0';
            cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
          } else if (colNumber === 10) {
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
            if (linkedQuote) {
              cell.font = { name: 'Calibri', size: 10, underline: true, color: { argb: 'FF2563EB' } };
            } else {
              cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF94A3B8' } };
            }
          }
        });
      });

      // Summary Total Row
      const totalRow = sheet.addRow({
        ubqn: 'TOTAL',
        work_name: `${worksToExport.length} Works`,
        client: '',
        sector: '',
        subcategory: '',
        status: '',
        tech_progress: '',
        consultancy_cost: totalCostSum,
        fin_progress: '',
        quotation: '',
      });
      totalRow.height = 24;
      totalRow.eachCell((cell: any, colNumber: number) => {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.border = {
          top: { style: 'medium', color: { argb: 'FF94A3B8' } },
          bottom: { style: 'medium', color: { argb: 'FF94A3B8' } },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 8 ? 'right' : 'left',
        };
        if (colNumber === 8) {
          cell.numFmt = '₹#,##0';
        }
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `works-export-${format(new Date(), 'yyyy-MM-dd')}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${worksToExport.length} works to Excel`);
    } catch (error) {
      console.error('Export error:', error);
      toast.error('Failed to export works to Excel');
    } finally {
      setExporting(false);
    }
  };

  return (
    <AppLayout>
      <PageTransition>
        <div className="relative isolate min-h-screen">
          <div className="page-shell space-y-6 p-6 pb-12">
            {/* Header */}
            <motion.div
              className="page-header flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b pb-4"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
            >
              <div className="space-y-1">
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">Works</h1>
                <p className="text-sm text-muted-foreground">
                  Manage all running works and projects
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportExcel}
                disabled={loading || exporting || filteredWorks.length === 0}
                className="gap-2 self-start sm:self-auto"
              >
                <Download className="h-4 w-4" />
                {exporting ? 'Exporting...' : 'Export Excel'}
              </Button>
            </motion.div>

          {/* Filters - Simplified by removing assignedTo options */}
          <WorkFilters
            search={search}
            onSearchChange={setSearch}
            division={divisionFilter}
            onDivisionChange={setDivisionFilter}
            status={statusFilter}
            onStatusChange={setStatusFilter}
            divisions={divisions}
            onClearFilters={clearFilters}
            hasFilters={hasFilters}
            sortOrder={sortOrder}
            onSortChange={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
            pvtLtdOnly={pvtLtdOnly}
            onPvtLtdChange={setPvtLtdOnly}
          />

          <div className="text-sm text-muted-foreground font-medium pb-2">
            Showing {tableFilteredCount ?? filteredWorks.length} of {works.length} works
          </div>

          <div className="overflow-x-auto w-full pb-4 -mt-2">
            {/* Table - Fully updated for ubqn/consultancy_cost */}
            <WorksTable
              works={filteredWorks}
              isLoading={loading}
              showTechnicalProgress
              onFilteredCountChange={setTableFilteredCount}
              onDisplayedWorksChange={setDisplayedTableWorks}
              onDelete={canDelete ? async (id, ubqn) => {
                try {
                  await deleteWorkWithRelations(id);

                  setWorks(works.filter(w => w.id !== id));
                  toast.success(`Work order ${ubqn} deleted successfully`);
                } catch (error) {
                  console.error('Error deleting work:', error);
                  toast.error(getReadableError(error));
                }
              } : undefined}
              onApproveR2={canApprove ? async (id, ubqn) => {
                try {
                  const { error } = await supabase
                    .from('works')
                    .update({ status: 'Running R2', pending_r2_approval: false } as any)
                    .eq('id', id);
                  
                  if (error) throw error;
                  setWorks(works.map(w => w.id === id ? { ...w, status: 'Running R2', pending_r2_approval: false } as any : w));
                  toast.success(`R2 request for ${ubqn} approved`);
                } catch (error) {
                  console.error(error);
                  toast.error(`Unable to approve request. ${getReadableError(error)}`);
                }
              } : undefined}
              onRejectR2={canApprove ? async (id, ubqn) => {
                try {
                  const { error } = await supabase
                    .from('works')
                    .update({ pending_r2_approval: false } as any)
                    .eq('id', id);
                  
                  if (error) throw error;
                  setWorks(works.map(w => w.id === id ? { ...w, pending_r2_approval: false } as any : w));
                  toast.success(`R2 request for ${ubqn} rejected`);
                } catch (error) {
                  console.error(error);
                  toast.error(`Unable to reject request. ${getReadableError(error)}`);
                }
              } : undefined}
            />
          </div>
        </div>
        </div>
      </PageTransition>
    </AppLayout>
  );
}
