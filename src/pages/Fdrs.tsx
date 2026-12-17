import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/hooks/useAuth';
import { compressFdrAttachment } from '@/lib/fdrCompression';
import { toast } from 'sonner';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChevronDown } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  Plus,
  Search,
  Download,
  FileText,
  Eye,
  Pencil,
  Trash2,
  Upload,
  HardDrive,
  Paperclip,
} from 'lucide-react';

export interface FdrRecord {
  id: string;
  entity: string;
  fdr_date: string | null;
  account_id: string;
  ref_id: string | null;
  amount: number;
  current_value: number | null;
  status: 'PLEDGED' | 'SELF' | 'CLOSED' | 'DISSOLVED' | 'LOST';
  currently_pledged_to: string | null;
  previously_pledged_to: string | null;
  usage_status: 'USED' | 'UNUSED';
  branch: string | null;
  tender_no: string | null;
  remarks: string | null;
  close_date: string | null;
  interest_earned: number | null;
  dissolved_amount: number | null;
  attachment_url: string | null;
  attachment_name: string | null;
  attachment_size_kb: number | null;
  created_at: string;
}

const STORAGE_LIMIT_KB = 50 * 1024; // 50 MB

const EMPTY_FORM: Partial<FdrRecord> = {
  entity: 'UB',
  fdr_date: '',
  account_id: '',
  ref_id: '',
  amount: 0,
  current_value: null,
  status: 'PLEDGED',
  currently_pledged_to: '',
  previously_pledged_to: '',
  usage_status: 'UNUSED',
  branch: '',
  tender_no: '',
  remarks: '',
  close_date: '',
  interest_earned: null,
  dissolved_amount: null,
};

const formatCurrency = (val: number | null | undefined) => {
  if (val == null || Number.isNaN(Number(val))) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(val));
};

export default function Fdrs() {
  const navigate = useNavigate();
  const { user, isDeveloper } = useAuth();
  const [fdrs, setFdrs] = useState<FdrRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [entityFilter, setEntityFilter] = useState<'ALL' | 'UB' | 'HCA'>('ALL');
  const [activeTab, setActiveTab] = useState<'ALL' | 'PLEDGED' | 'SELF' | 'CLOSED' | 'DIVISION'>('ALL');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [pledgedFilter, setPledgedFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [scanFilter, setScanFilter] = useState<'ALL' | 'WITH_SCAN' | 'NO_SCAN'>('ALL');
  const [usageFilter, setUsageFilter] = useState<'ALL' | 'USED' | 'UNUSED'>('ALL');

  // Form modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<FdrRecord>>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Attachment upload state
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [compressionInfo, setCompressionInfo] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);

  // Viewer modal state
  const [viewerRecord, setViewerRecord] = useState<FdrRecord | null>(null);

  const fetchFdrs = async () => {
    setLoading(true);
    const { data, error } = await (supabase as any)
      .from('fdrs')
      .select('*')
      .order('fdr_date', { ascending: false });

    if (error) {
      toast.error('Failed to load FDRs: ' + error.message);
    } else {
      setFdrs((data || []) as FdrRecord[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchFdrs();
  }, []);

  const entityScoped = useMemo(() => {
    if (entityFilter === 'ALL') return fdrs;
    return fdrs.filter((f) => f.entity === entityFilter);
  }, [fdrs, entityFilter]);

  const stats = useMemo(() => {
    const active = entityScoped.filter((f) => f.status === 'PLEDGED' || f.status === 'SELF');
    const pledged = entityScoped.filter((f) => f.status === 'PLEDGED');
    const self = entityScoped.filter((f) => f.status === 'SELF');
    const closed = entityScoped.filter((f) => f.status === 'CLOSED' || f.status === 'DISSOLVED');
    const totalStorageKb = fdrs.reduce((sum, f) => sum + (f.attachment_size_kb || 0), 0);

    return {
      totalCount: active.length,
      totalAmount: active.reduce((s, f) => s + Number(f.amount || 0), 0),
      pledgedCount: pledged.length,
      pledgedAmount: pledged.reduce((s, f) => s + Number(f.amount || 0), 0),
      selfCount: self.length,
      selfAmount: self.reduce((s, f) => s + Number(f.amount || 0), 0),
      closedCount: closed.length,
      closedAmount: closed.reduce((s, f) => s + Number(f.amount || 0), 0),
      totalStorageKb,
    };
  }, [entityScoped, fdrs]);

  const pledgedOptions = useMemo(
    () =>
      Array.from(
        new Set(entityScoped.map((f) => (f.currently_pledged_to || '').trim()).filter(Boolean))
      ).sort(),
    [entityScoped]
  );

  const branchOptions = useMemo(
    () =>
      Array.from(
        new Set(entityScoped.map((f) => (f.branch || '').trim()).filter(Boolean))
      ).sort(),
    [entityScoped]
  );

  const filteredFdrs = useMemo(() => {
    let list = entityScoped;
    if (activeTab === 'PLEDGED') list = list.filter((f) => f.status === 'PLEDGED');
    else if (activeTab === 'SELF') list = list.filter((f) => f.status === 'SELF');
    else if (activeTab === 'CLOSED')
      list = list.filter((f) => f.status === 'CLOSED' || f.status === 'DISSOLVED' || f.status === 'LOST');

    if (statusFilter !== 'ALL') list = list.filter((f) => f.status === statusFilter);
    if (pledgedFilter !== 'ALL')
      list = list.filter((f) => (f.currently_pledged_to || '').trim() === pledgedFilter);
    if (branchFilter !== 'ALL')
      list = list.filter((f) => (f.branch || '').trim() === branchFilter);
    if (scanFilter === 'WITH_SCAN') list = list.filter((f) => Boolean(f.original_fdr_url));
    else if (scanFilter === 'NO_SCAN') list = list.filter((f) => !f.original_fdr_url);

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (f) =>
          f.account_id.toLowerCase().includes(q) ||
          (f.ref_id || '').toLowerCase().includes(q) ||
          (f.currently_pledged_to || '').toLowerCase().includes(q) ||
          (f.branch || '').toLowerCase().includes(q) ||
          (f.tender_no || '').toLowerCase().includes(q) ||
          (f.remarks || '').toLowerCase().includes(q)
      );
    }
    if (usageFilter === 'USED') {
      list = list.filter((f) => Boolean((f.previously_pledged_to || '').trim()) || f.status === 'PLEDGED');
    } else if (usageFilter === 'UNUSED') {
      list = list.filter((f) => !(f.previously_pledged_to || '').trim() && f.status !== 'PLEDGED');
    }
    return list;
  }, [entityScoped, activeTab, search, statusFilter, pledgedFilter, branchFilter, scanFilter, usageFilter]);

  const divisionGroups = useMemo(() => {
    const map = new Map<string, { division: string; items: FdrRecord[]; total: number }>();
    for (const f of filteredFdrs) {
      const div = (f.currently_pledged_to || 'UNASSIGNED').trim();
      if (!map.has(div)) map.set(div, { division: div, items: [], total: 0 });
      const group = map.get(div)!;
      group.items.push(f);
      group.total += Number(f.amount || 0);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredFdrs]);

  const openNewForm = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, entity: entityFilter === 'ALL' ? 'UB' : entityFilter });
    setPendingFile(null);
    setCompressionInfo(null);
    setIsFormOpen(true);
  };

  const openEditForm = (record: FdrRecord) => {
    setEditingId(record.id);
    setForm({ ...record });
    setPendingFile(null);
    setCompressionInfo(
      record.attachment_size_kb ? `Current scan: ${record.attachment_size_kb} KB` : null
    );
    setIsFormOpen(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCompressing(true);
    try {
      const result = await compressFdrAttachment(file, { grayscale: true });
      setPendingFile(result.file);
      if (result.originalSizeKb !== result.compressedSizeKb) {
        setCompressionInfo(
          `Compressed: ${result.originalSizeKb} KB → ${result.compressedSizeKb} KB (WebP)`
        );
      } else {
        setCompressionInfo(`Ready: ${result.compressedSizeKb} KB`);
      }
    } catch {
      toast.error('Could not process image. Using original file.');
      setPendingFile(file);
      setCompressionInfo(`Original: ${Math.round(file.size / 1024)} KB`);
    } finally {
      setCompressing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.account_id?.trim()) {
      toast.error('A/C ID is required');
      return;
    }

    setSaving(true);
    try {
      let attachment_url = form.attachment_url || null;
      let attachment_name = form.attachment_name || null;
      let attachment_size_kb = form.attachment_size_kb || null;

      if (pendingFile) {
        const sizeKb = Math.max(1, Math.round(pendingFile.size / 1024));
        if (stats.totalStorageKb + sizeKb > STORAGE_LIMIT_KB) {
          toast.error('50 MB FDR storage limit reached. Delete old scans or compress further.');
          setSaving(false);
          return;
        }

        const safeAcct = form.account_id.replace(/[^a-zA-Z0-9_-]/g, '_');
        const filePath = `${form.entity || 'UB'}/${safeAcct}_${Date.now()}_${pendingFile.name}`;

        const { error: uploadErr } = await supabase.storage
          .from('fdr-documents')
          .upload(filePath, pendingFile, { upsert: true });

        if (uploadErr) throw uploadErr;

        const { data: pubData } = supabase.storage
          .from('fdr-documents')
          .getPublicUrl(filePath);

        attachment_url = pubData.publicUrl;
        attachment_name = pendingFile.name;
        attachment_size_kb = sizeKb;
      }

      const payload = {
        entity: form.entity || 'UB',
        fdr_date: form.fdr_date || null,
        account_id: form.account_id.trim(),
        ref_id: form.ref_id?.trim() || null,
        amount: Number(form.amount || 0),
        current_value: form.current_value ? Number(form.current_value) : null,
        status: form.status || 'PLEDGED',
        currently_pledged_to: form.currently_pledged_to?.trim() || null,
        previously_pledged_to: form.previously_pledged_to?.trim() || null,
        usage_status: form.usage_status || 'UNUSED',
        branch: form.branch?.trim() || null,
        tender_no: form.tender_no?.trim() || null,
        remarks: form.remarks?.trim() || null,
        close_date: form.close_date || null,
        interest_earned: form.interest_earned ? Number(form.interest_earned) : null,
        dissolved_amount: form.dissolved_amount ? Number(form.dissolved_amount) : null,
        attachment_url,
        attachment_name,
        attachment_size_kb,
        updated_at: new Date().toISOString(),
      };

      if (editingId) {
        const { error } = await (supabase as any)
          .from('fdrs')
          .update(payload)
          .eq('id', editingId);
        if (error) throw error;
        toast.success('FDR record updated');
      } else {
        const { error } = await (supabase as any)
          .from('fdrs')
          .insert({ ...payload, created_by: user?.id || null });
        if (error) throw error;
        toast.success('FDR record added');
      }

      setIsFormOpen(false);
      fetchFdrs();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save FDR');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this FDR record?')) return;
    const { error } = await (supabase as any).from('fdrs').delete().eq('id', id);
    if (error) {
      toast.error('Failed to delete: ' + error.message);
    } else {
      toast.success('FDR deleted');
      fetchFdrs();
    }
  };

  const handleExportExcel = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('FDR Register');

    ws.columns = [
      { header: 'S.NO.', key: 'sno', width: 8 },
      { header: 'ENTITY', key: 'entity', width: 10 },
      { header: 'DATE', key: 'fdr_date', width: 14 },
      { header: 'A/C ID', key: 'account_id', width: 22 },
      { header: 'REF. ID.', key: 'ref_id', width: 22 },
      { header: 'AMOUNT', key: 'amount', width: 14 },
      { header: 'CURRENT VALUE', key: 'current_value', width: 15 },
      { header: 'STATUS', key: 'status', width: 12 },
      { header: 'CURRENTLY PLEDGED TO', key: 'currently_pledged_to', width: 28 },
      { header: 'PREVIOUSLY PLEDGED TO', key: 'previously_pledged_to', width: 24 },
      { header: 'USED/UNUSED', key: 'usage_status', width: 14 },
      { header: 'BRANCH', key: 'branch', width: 16 },
      { header: 'TENDER NO.', key: 'tender_no', width: 14 },
      { header: 'REMARKS', key: 'remarks', width: 30 },
      { header: 'ORIGINAL SCAN', key: 'attachment_url', width: 35 },
    ];

    filteredFdrs.forEach((f, idx) => {
      ws.addRow({
        sno: idx + 1,
        entity: f.entity,
        fdr_date: f.fdr_date || '',
        account_id: f.account_id,
        ref_id: f.ref_id || '',
        amount: Number(f.amount || 0),
        current_value: f.current_value ? Number(f.current_value) : '',
        status: f.status,
        currently_pledged_to: f.currently_pledged_to || '',
        previously_pledged_to: f.previously_pledged_to || '',
        usage_status: f.usage_status,
        branch: f.branch || '',
        tender_no: f.tender_no || '',
        remarks: f.remarks || '',
        attachment_url: f.attachment_url || '',
      });
    });

    ws.getRow(1).font = { bold: true };
    const buffer = await wb.xlsx.writeBuffer();
    saveAs(new Blob([buffer]), `FDR_Register_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const storagePercent = Math.min(100, Math.round((stats.totalStorageKb / STORAGE_LIMIT_KB) * 100));

  return (
    <AppLayout>
      <div className="relative isolate min-h-screen">
        <div className="page-shell space-y-6 p-6 pb-12">
          <div className="page-header flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b pb-4">
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                FDR Record Keeping
              </h1>
              <p className="text-sm text-muted-foreground">
                Centralized register for UB &amp; HCA Fixed Deposit Receipts with compressed original scans
              </p>
            </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={entityFilter} onValueChange={(v: any) => setEntityFilter(v)}>
            <SelectTrigger className="w-[120px]">
              <SelectValue placeholder="Entity" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Entities</SelectItem>
              <SelectItem value="UB">UB FDRs</SelectItem>
              <SelectItem value="HCA">HCA FDRs</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={handleExportExcel}>
            <Download className="w-4 h-4 mr-2" />
            Export Excel
          </Button>
          <Button onClick={openNewForm}>
            <Plus className="w-4 h-4 mr-2" />
            Add FDR
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${isDeveloper ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-4`}>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">ACTIVE TOTAL FDR</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(stats.totalAmount)}</div>
            <p className="text-xs text-muted-foreground">{stats.totalCount} active receipts</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">PLEDGED FDR</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">{formatCurrency(stats.pledgedAmount)}</div>
            <p className="text-xs text-muted-foreground">{stats.pledgedCount} receipts</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">SELF FDR</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{formatCurrency(stats.selfAmount)}</div>
            <p className="text-xs text-muted-foreground">{stats.selfCount} receipts</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">CLOSED / DISSOLVED</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-muted-foreground">{formatCurrency(stats.closedAmount)}</div>
            <p className="text-xs text-muted-foreground">{stats.closedCount} receipts</p>
          </CardContent>
        </Card>
        {isDeveloper && (
          <Card>
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-xs font-medium text-muted-foreground">SCAN STORAGE (50 MB)</CardTitle>
              <HardDrive className="w-4 h-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-lg font-bold">
                {(stats.totalStorageKb / 1024).toFixed(2)} MB <span className="text-xs font-normal text-muted-foreground">/ 50 MB</span>
              </div>
              <div className="w-full bg-muted h-2 rounded-full mt-2 overflow-hidden">
                <div
                  className="bg-primary h-full transition-all"
                  style={{ width: `${storagePercent}%` }}
                />
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <Tabs value={activeTab} onValueChange={(v: any) => setActiveTab(v)}>
          <TabsList>
            <TabsTrigger value="ALL">All</TabsTrigger>
            <TabsTrigger value="PLEDGED">Pledged</TabsTrigger>
            <TabsTrigger value="SELF">Self</TabsTrigger>
            <TabsTrigger value="CLOSED">Closed / Dissolved</TabsTrigger>
            <TabsTrigger value="DIVISION">Division-Wise</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
          <Input
            placeholder="Search A/C ID, Ref ID, Division, Branch..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Loading FDR records...</div>
      ) : activeTab === 'DIVISION' ? (
        <div className="space-y-4">
          {divisionGroups.map((group) => (
            <Card key={group.division}>
              <CardHeader className="py-3 bg-muted/40 flex flex-row items-center justify-between">
                <CardTitle className="text-base">{group.division}</CardTitle>
                <Badge variant="secondary">
                  {group.items.length} FDRs • {formatCurrency(group.total)}
                </Badge>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>A/C ID</TableHead>
                      <TableHead>Ref ID</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>
                    <DropdownMenu>
                      <DropdownMenuTrigger className="inline-flex items-center gap-1 hover:text-foreground">
                        Usage{usageFilter !== 'ALL' ? ` (${usageFilter === 'USED' ? 'Used' : 'Unused'})` : ''}
                        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        <DropdownMenuItem onClick={() => setUsageFilter('ALL')}>All</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setUsageFilter('USED')}>Used</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setUsageFilter('UNUSED')}>Unused</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableHead>
                      <TableHead>Branch</TableHead>
                      <TableHead>Scan</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.items.map((f) => (
                      <TableRow key={f.id}>
                        <TableCell className="whitespace-nowrap">{f.fdr_date || '—'}</TableCell>
                        <TableCell className="font-mono text-xs">{f.account_id}</TableCell>
                        <TableCell className="font-mono text-xs">{f.ref_id || '—'}</TableCell>
                        <TableCell className="font-medium">{formatCurrency(f.amount)}</TableCell>
                        <TableCell>
                          <Badge variant={f.usage_status === 'USED' ? 'default' : 'outline'}>
                            {f.usage_status}
                          </Badge>
                        </TableCell>
                        <TableCell>{f.branch || '—'}</TableCell>
                        <TableCell>
                          {f.attachment_url ? (
                            <Button size="sm" variant="ghost" onClick={() => setViewerRecord(f)}>
                              <Eye className="w-4 h-4 mr-1" /> View
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">Missing</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead>#</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>A/C ID</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>
                    <DropdownMenu>
                      <DropdownMenuTrigger className="inline-flex items-center gap-1 hover:text-foreground">
                        Status{statusFilter !== 'ALL' ? ` (${statusFilter})` : ''}
                        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        {['ALL', 'PLEDGED', 'SELF', 'CLOSED', 'DISSOLVED', 'LOST'].map((st) => (
                          <DropdownMenuItem key={st} onClick={() => setStatusFilter(st)}>
                            {st === 'ALL' ? 'All Statuses' : st}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableHead>
                  <TableHead>
                    <DropdownMenu>
                      <DropdownMenuTrigger className="inline-flex items-center gap-1 hover:text-foreground">
                        Pledged To{pledgedFilter !== 'ALL' ? ` (${pledgedFilter})` : ''}
                        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="max-h-64 overflow-y-auto">
                        <DropdownMenuItem onClick={() => setPledgedFilter('ALL')}>
                          All Pledged To
                        </DropdownMenuItem>
                        {pledgedOptions.map((opt) => (
                          <DropdownMenuItem key={opt} onClick={() => setPledgedFilter(opt)}>
                            {opt}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableHead>
                  <TableHead>
                    <DropdownMenu>
                      <DropdownMenuTrigger className="inline-flex items-center gap-1 hover:text-foreground">
                        Usage{usageFilter !== 'ALL' ? ` (${usageFilter === 'USED' ? 'Used' : 'Unused'})` : ''}
                        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        <DropdownMenuItem onClick={() => setUsageFilter('ALL')}>All</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setUsageFilter('USED')}>Used</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setUsageFilter('UNUSED')}>Unused</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredFdrs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={12} className="text-center py-8 text-muted-foreground">
                      No FDR records found. Click &ldquo;Add FDR&rdquo; to create one.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredFdrs.map((f, idx) => (
                    <TableRow key={f.id}>
                      <TableCell>{idx + 1}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{f.entity}</Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{f.fdr_date || '—'}</TableCell>
                      <TableCell className="font-mono text-xs">{f.account_id}</TableCell>
                      <TableCell className="font-medium">{formatCurrency(f.amount)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            f.status === 'PLEDGED'
                              ? 'default'
                              : f.status === 'SELF'
                              ? 'secondary'
                              : 'outline'
                          }
                        >
                          {f.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate" title={f.currently_pledged_to || ''}>
                        {f.currently_pledged_to || '—'}
                      </TableCell>
                      <TableCell>
                        <Badge variant={f.usage_status === 'USED' ? 'default' : 'outline'}>
                          {f.usage_status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button
                          size="icon"
                          variant="ghost"
                          title="View Details"
                          onClick={() => navigate(`/fdrs/${f.id}`)}
                        >
                          <Eye className="w-4 h-4 text-primary" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => openEditForm(f)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => handleDelete(f.id)}>
                          <Trash2 className="w-4 h-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Add / Edit Dialog */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Edit FDR Record' : 'Add New FDR Record'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <Label>Entity</Label>
                <Select
                  value={form.entity || 'UB'}
                  onValueChange={(v) => setForm({ ...form, entity: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UB">UB</SelectItem>
                    <SelectItem value="HCA">HCA</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>FDR Date</Label>
                <Input
                  type="date"
                  value={form.fdr_date || ''}
                  onChange={(e) => setForm({ ...form, fdr_date: e.target.value })}
                />
              </div>
              <div>
                <Label>Status</Label>
                <Select
                  value={form.status || 'PLEDGED'}
                  onValueChange={(v: any) => setForm({ ...form, status: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PLEDGED">Pledged</SelectItem>
                    <SelectItem value="SELF">Self</SelectItem>
                    <SelectItem value="CLOSED">Closed</SelectItem>
                    <SelectItem value="DISSOLVED">Dissolved</SelectItem>
                    <SelectItem value="LOST">Lost</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>A/C ID *</Label>
                <Input
                  required
                  placeholder="e.g. 250304000002954"
                  value={form.account_id || ''}
                  onChange={(e) => setForm({ ...form, account_id: e.target.value })}
                />
              </div>
              <div>
                <Label>REF. ID.</Label>
                <Input
                  placeholder="e.g. 2025/NDRA 0566811"
                  value={form.ref_id || ''}
                  onChange={(e) => setForm({ ...form, ref_id: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <Label>Principal Amount (₹) *</Label>
                <Input
                  type="number"
                  required
                  value={form.amount ?? 0}
                  onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                />
              </div>
              <div>
                <Label>Current Value (₹)</Label>
                <Input
                  type="number"
                  value={form.current_value ?? ''}
                  onChange={(e) =>
                    setForm({ ...form, current_value: e.target.value ? Number(e.target.value) : null })
                  }
                />
              </div>
              <div>
                <Label>Used / Unused</Label>
                <Select
                  value={form.usage_status || 'UNUSED'}
                  onValueChange={(v: any) => setForm({ ...form, usage_status: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USED">USED</SelectItem>
                    <SelectItem value="UNUSED">UNUSED</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>Currently Pledged To</Label>
                <Input
                  placeholder="e.g. EE CD PWD Nainital or SELF"
                  value={form.currently_pledged_to || ''}
                  onChange={(e) => setForm({ ...form, currently_pledged_to: e.target.value })}
                />
              </div>
              <div>
                <Label>Previously Pledged To</Label>
                <Input
                  placeholder="e.g. Self"
                  value={form.previously_pledged_to || ''}
                  onChange={(e) => setForm({ ...form, previously_pledged_to: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>Bank Branch</Label>
                <Input
                  placeholder="e.g. Bhaniyawala, Sahastradhara"
                  value={form.branch || ''}
                  onChange={(e) => setForm({ ...form, branch: e.target.value })}
                />
              </div>
              <div>
                <Label>Tender No.</Label>
                <Input
                  placeholder="e.g. 446"
                  value={form.tender_no || ''}
                  onChange={(e) => setForm({ ...form, tender_no: e.target.value })}
                />
              </div>
            </div>

            {(form.status === 'CLOSED' || form.status === 'DISSOLVED') && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-3 bg-muted/40 rounded-md">
                <div>
                  <Label>Close Date</Label>
                  <Input
                    type="date"
                    value={form.close_date || ''}
                    onChange={(e) => setForm({ ...form, close_date: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Interest Earned (₹)</Label>
                  <Input
                    type="number"
                    value={form.interest_earned ?? ''}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        interest_earned: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  />
                </div>
                <div>
                  <Label>Dissolved Amount (₹)</Label>
                  <Input
                    type="number"
                    value={form.dissolved_amount ?? ''}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        dissolved_amount: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  />
                </div>
              </div>
            )}

            <div>
              <Label>Remarks</Label>
              <Textarea
                rows={2}
                placeholder="e.g. For Bridge Tender, Release from PD Bageshwar..."
                value={form.remarks || ''}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              />
            </div>

            {/* Original FDR Attachment */}
            <div className="border rounded-md p-4 space-y-2 bg-muted/20">
              <Label className="flex items-center gap-2">
                <Upload className="w-4 h-4" />
                Original FDR Scan (Auto-compressed to ~10 KB WebP)
              </Label>
              <Input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleFileChange}
                disabled={compressing}
              />
              {compressing && (
                <p className="text-xs text-muted-foreground">Compressing scan for crisp text...</p>
              )}
              {compressionInfo && (
                <p className="text-xs text-green-600 font-medium">{compressionInfo}</p>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || compressing}>
                {saving ? 'Saving...' : editingId ? 'Update FDR' : 'Save FDR'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Original FDR Viewer Modal */}
      <Dialog open={!!viewerRecord} onOpenChange={() => setViewerRecord(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="w-5 h-5" />
              Original FDR — {viewerRecord?.account_id}
            </DialogTitle>
          </DialogHeader>
          {viewerRecord?.attachment_url && (
            <div className="space-y-4">
              {viewerRecord.attachment_name?.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  src={viewerRecord.attachment_url}
                  className="w-full h-[65vh] border rounded"
                  title="FDR PDF"
                />
              ) : (
                <div className="max-h-[65vh] overflow-auto border rounded bg-black/5 flex items-center justify-center p-2">
                  <img
                    src={viewerRecord.attachment_url}
                    alt={`FDR ${viewerRecord.account_id}`}
                    className="max-w-full h-auto"
                  />
                </div>
              )}
              <div className="flex justify-between items-center text-xs text-muted-foreground">
                <span>
                  {viewerRecord.attachment_name} ({viewerRecord.attachment_size_kb || '?'} KB)
                </span>
                <Button asChild size="sm" variant="outline">
                  <a href={viewerRecord.attachment_url} target="_blank" rel="noreferrer" download>
                    <Download className="w-4 h-4 mr-1" /> Download
                  </a>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
        </div>
      </div>
    </AppLayout>
  );
}
