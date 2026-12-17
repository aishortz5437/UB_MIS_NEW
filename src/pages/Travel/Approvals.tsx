import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Pencil,
  Plane,
  Search,
  User,
  XCircle,
  Check,
  X,
  Trash2,
  Receipt,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { TravelRequisition } from '@/types/travel';
import { useAuth } from '@/hooks/useAuth';
import { format } from 'date-fns';
import { toast } from 'sonner';
import {
  REQUISITION_TYPES,
  RequisitionTypeKey,
  getRequisitionTypeConfig,
  parseRequisitionPurpose,
  parseParentTag,
} from '@/lib/requisitionTypes';

type ApprovalStatusFilter = 'all' | 'pending' | 'approved' | 'rejected';

function getStatusBadge(status: string, label: string) {
  if (status === 'Approved') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3 w-3" />
        {label}: Approved
      </span>
    );
  }
  if (status === 'Rejected') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-700 dark:text-rose-400">
        <XCircle className="h-3 w-3" />
        {label}: Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
      <Clock className="h-3 w-3" />
      {label}: Pending
    </span>
  );
}

export default function Approvals() {
  const [requisitions, setRequisitions] = useState<TravelRequisition[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ApprovalStatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | RequisitionTypeKey>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const { role } = useAuth();
  const navigate = useNavigate();

  async function fetchAllRequisitions() {
    setLoading(true);
    const { data, error } = await supabase
      .from('travel_requisitions')
      .select('*, profiles(full_name)')
      .order('created_at', { ascending: false });

    if (error) {
      toast.error('Failed to load requisitions');
    } else if (data) {
      setRequisitions(data as unknown as TravelRequisition[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    fetchAllRequisitions();
  }, []);

  const canDelete = role === 'Director' || role === 'Assistant Director' || role === 'Developer';

  const canReview = (req: TravelRequisition) => {
    if (req.ad_status === 'Rejected' || req.director_status === 'Rejected') return false;
    const myStatus = role === 'Assistant Director' ? req.ad_status : req.director_status;
    return myStatus === 'Pending';
  };

  const isFullyApproved = (req: TravelRequisition) =>
    req.ad_status === 'Approved' && req.director_status === 'Approved';

  const handleDelete = async (reqId: string) => {
    if (!window.confirm('Are you sure you want to delete this requisition?')) return;
    setUpdatingId(reqId);
    try {
      const { error } = await supabase.from('travel_requisitions').delete().eq('id', reqId);
      if (error) throw error;
      toast.success('Requisition deleted');
      setRequisitions((prev) => prev.filter((item) => item.id !== reqId));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete requisition');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDecision = async (
    req: TravelRequisition,
    decision: 'Approved' | 'Rejected'
  ) => {
    setUpdatingId(req.id);
    try {
      const updatePayload =
        role === 'Assistant Director'
          ? { ad_status: decision }
          : { director_status: decision };

      const { error } = await supabase
        .from('travel_requisitions')
        .update(updatePayload)
        .eq('id', req.id);

      if (error) throw error;

      // Sync approved advance to ledger_transactions if not already recorded
      if (role !== 'Assistant Director' && decision === 'Approved' && Number(req.advance_required) > 0) {
        const { data: existingAdv } = await supabase
          .from('ledger_transactions')
          .select('id')
          .eq('requisition_id', req.id)
          .eq('transaction_type', 'Advance')
          .limit(1)
          .maybeSingle();

        if (!existingAdv?.id) {
          await supabase.from('ledger_transactions').insert({
            employee_id: req.employee_id,
            transaction_type: 'Advance',
            amount: Number(req.advance_required),
            requisition_id: req.id,
            description: `Advance approved for requisition (${req.travel_to || 'Trip'})`,
          });
        }
      }

      toast.success(`Requisition ${decision.toLowerCase()}`);
      setRequisitions((prev) =>
        prev.map((item) => (item.id === req.id ? { ...item, ...updatePayload } : item))
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setUpdatingId(null);
    }
  };

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of requisitions) {
      if (r.ad_status === 'Rejected' || r.director_status === 'Rejected') rejected++;
      else if (r.director_status === 'Approved') approved++;
      else pending++;
    }
    return { total: requisitions.length, pending, approved, rejected };
  }, [requisitions]);

  const childrenByParent = useMemo(() => {
    const map: Record<string, TravelRequisition[]> = {};
    for (const r of requisitions) {
      const { parentId } = parseParentTag(r.remarks);
      if (parentId) {
        if (!map[parentId]) map[parentId] = [];
        map[parentId].push(r);
      }
    }
    return map;
  }, [requisitions]);

  const filteredRequisitions = useMemo(() => {
    const parentIds = new Set(requisitions.map((r) => r.id));
    return requisitions.filter((req) => {
      const { parentId } = parseParentTag(req.remarks);
      if (parentId && parentIds.has(parentId)) return false;

      const { type, cleanPurpose } = parseRequisitionPurpose(req.purpose);
      if (typeFilter !== 'all' && type !== typeFilter) return false;

      const q = search.trim().toLowerCase();
      const empName = req.profiles?.full_name || '';
      const matchesSearch =
        !q ||
        cleanPurpose.toLowerCase().includes(q) ||
        empName.toLowerCase().includes(q) ||
        type.toLowerCase().includes(q) ||
        req.travel_from?.toLowerCase().includes(q) ||
        req.travel_to?.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (statusFilter === 'all') return true;
      if (statusFilter === 'rejected') {
        return req.ad_status === 'Rejected' || req.director_status === 'Rejected';
      }
      if (statusFilter === 'approved') {
        return req.director_status === 'Approved';
      }
      if (statusFilter === 'pending') {
        return (
          req.ad_status !== 'Rejected' &&
          req.director_status !== 'Rejected' &&
          req.director_status !== 'Approved'
        );
      }
      return true;
    });
  }, [requisitions, search, statusFilter, typeFilter]);

  return (
    <AppLayout>
      <div className="w-full px-4 sm:px-6 py-6 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Requisition Approvals</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Review, approve, reject, or modify requisitions raised across all employees.
            </p>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Total Requisitions
              </CardTitle>
              <div className="p-2 rounded-lg bg-primary/10 text-primary">
                <FileText className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{counts.total}</div>
              <p className="text-xs text-muted-foreground mt-1">All employee requests</p>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Pending Action
              </CardTitle>
              <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600">
                <Clock className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-600">{counts.pending}</div>
              <p className="text-xs text-muted-foreground mt-1">Awaiting approval</p>
            </CardContent>
          </Card>

          <Card className="border-emerald-500/20 bg-emerald-500/[0.03] shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Approved
              </CardTitle>
              <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-600">{counts.approved}</div>
              <p className="text-xs text-muted-foreground mt-1">Director approved</p>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Rejected
              </CardTitle>
              <div className="p-2 rounded-lg bg-rose-500/10 text-rose-600">
                <XCircle className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-rose-600">{counts.rejected}</div>
              <p className="text-xs text-muted-foreground mt-1">Needs revision</p>
            </CardContent>
          </Card>
        </div>

        {/* Requisitions List */}
        <Card className="shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <CardTitle className="text-lg">All Employee Requisitions</CardTitle>
                <CardDescription>
                  Approve, reject, or modify requests directly from each card.
                </CardDescription>
              </div>
              <div className="relative w-full md:w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search employee, purpose, or location..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'pending', label: 'Pending' },
                    { key: 'approved', label: 'Approved' },
                    { key: 'rejected', label: 'Rejected' },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.key}
                    type="button"
                    size="sm"
                    variant={statusFilter === item.key ? 'default' : 'outline'}
                    className="h-7 rounded-full px-3 text-xs"
                    onClick={() => setStatusFilter(item.key)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={typeFilter === 'all' ? 'secondary' : 'ghost'}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setTypeFilter('all')}
                >
                  All Types
                </Button>
                {REQUISITION_TYPES.map((t) => {
                  const Icon = t.icon;
                  return (
                    <Button
                      key={t.key}
                      type="button"
                      size="sm"
                      variant={typeFilter === t.key ? 'secondary' : 'ghost'}
                      className="h-7 px-2.5 text-xs gap-1"
                      onClick={() => setTypeFilter(t.key)}
                    >
                      <Icon className="h-3 w-3" />
                      {t.label}
                    </Button>
                  );
                })}
              </div>
            </div>
          </CardHeader>

          <CardContent>
            {loading ? (
              <div className="text-center py-10 text-muted-foreground animate-pulse">
                Loading requisitions...
              </div>
            ) : filteredRequisitions.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground border border-dashed rounded-xl">
                <Plane className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p className="font-medium">No requisitions match your filter</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRequisitions.map((req) => {
                  const { type, customTypeName, cleanPurpose } = parseRequisitionPurpose(req.purpose);
                  const typeCfg = getRequisitionTypeConfig(type);
                  const TypeIcon = typeCfg.icon;
                  const typeLabel = type === 'Custom' && customTypeName ? customTypeName : typeCfg.label;
                  const children = childrenByParent[req.id] || [];

                  return (
                    <div
                      key={req.id}
                      className="p-4 border rounded-xl hover:bg-accent/20 transition-colors space-y-3"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant="outline"
                              className={`text-[11px] font-semibold gap-1 ${typeCfg.badgeClass}`}
                            >
                              <TypeIcon className="h-3 w-3" />
                              {typeLabel}
                            </Badge>
                            <span className="font-semibold text-base truncate">{cleanPurpose}</span>
                            <Badge variant="secondary" className="text-[11px] gap-1">
                              <User className="h-3 w-3" />
                              Raised by: {req.profiles?.full_name || 'Employee'}
                              {req.designation ? ` · ${req.designation}` : ''}
                            </Badge>
                            <span className="text-[11px] text-muted-foreground">
                              Raised on {format(new Date(req.created_at), 'dd MMM yyyy')}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
                              <MapPin className="h-3.5 w-3.5 text-primary" />
                              {req.travel_from} <ArrowRight className="h-3 w-3" /> {req.travel_to}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5" />
                              {format(new Date(req.start_date), 'MMM d')} –{' '}
                              {format(new Date(req.end_date), 'MMM d, yyyy')}
                              {req.duration && ` (${req.duration})`}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {getStatusBadge(req.ad_status, 'AD')}
                            {getStatusBadge(req.director_status, 'Director')}
                            {req.settlement_status && req.settlement_status !== 'Not Submitted' && (
                              <Badge
                                variant="outline"
                                className={
                                  req.settlement_status === 'Settled'
                                    ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 text-[11px]'
                                    : req.settlement_status.includes('Rejected')
                                    ? 'bg-rose-500/10 text-rose-700 border-rose-500/20 text-[11px]'
                                    : 'bg-blue-500/10 text-blue-700 border-blue-500/20 text-[11px]'
                                }
                              >
                                Settlement: {req.settlement_status}
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 pt-3 lg:pt-0 border-t lg:border-t-0">
                          <div className="text-left lg:text-right">
                            <div className="text-xs text-muted-foreground">Advance Requested</div>
                            <div className="text-base font-bold text-primary">
                              ₹{Number(req.advance_required || 0).toLocaleString('en-IN')}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              Est: ₹{Number(req.total_estimated || 0).toLocaleString('en-IN')}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {canReview(req) && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs text-emerald-700 border-emerald-500/30 hover:bg-emerald-500/10"
                                  disabled={updatingId === req.id}
                                  onClick={() => handleDecision(req, 'Approved')}
                                >
                                  <Check className="w-3.5 h-3.5 mr-1" />
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs text-rose-700 border-rose-500/30 hover:bg-rose-500/10"
                                  disabled={updatingId === req.id}
                                  onClick={() => handleDecision(req, 'Rejected')}
                                >
                                  <X className="w-3.5 h-3.5 mr-1" />
                                  Reject
                                </Button>
                              </>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs text-primary border-primary/30 hover:bg-primary/10"
                              onClick={() => navigate(`/travel/expenses/view/${req.id}`)}
                            >
                              <Receipt className="w-3.5 h-3.5 mr-1" />
                              View Expenses
                            </Button>
                            {!isFullyApproved(req) && (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="h-8 text-xs"
                                onClick={() => navigate(`/travel/edit/${req.id}`)}
                              >
                                <Pencil className="w-3.5 h-3.5 mr-1" />
                                Modify
                              </Button>
                            )}
                            {canDelete && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                                disabled={updatingId === req.id}
                                onClick={() => handleDelete(req.id)}
                              >
                                <Trash2 className="w-3.5 h-3.5 mr-1" />
                                Delete
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>

                      {children.length > 0 && (
                        <div className="pt-3 border-t border-dashed space-y-2">
                          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                            Additional Requests ({children.length})
                          </div>
                          <div className="space-y-2">
                            {children.map((child) => {
                              const cParsed = parseRequisitionPurpose(child.purpose);
                              const cCfg = getRequisitionTypeConfig(cParsed.type);
                              const CIcon = cCfg.icon;
                              const cLabel =
                                cParsed.type === 'Custom' && cParsed.customTypeName
                                  ? cParsed.customTypeName
                                  : cCfg.label;

                              return (
                                <div
                                  key={child.id}
                                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs"
                                >
                                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] font-semibold gap-1 ${cCfg.badgeClass}`}
                                    >
                                      <CIcon className="h-2.5 w-2.5" />
                                      {cLabel}
                                    </Badge>
                                    <span className="font-medium text-foreground truncate">
                                      {cParsed.cleanPurpose}
                                    </span>
                                    <span className="text-muted-foreground">
                                      · {format(new Date(child.start_date), 'MMM d')}
                                      {child.duration ? ` (${child.duration})` : ''}
                                      {child.travel_to ? ` · ${child.travel_to}` : ''}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <span className="font-semibold text-primary">
                                      ₹{Number(child.advance_required || 0).toLocaleString('en-IN')}
                                    </span>
                                    {getStatusBadge(child.ad_status, 'AD')}
                                    {getStatusBadge(child.director_status, 'Dir')}
                                    {canReview(child) && (
                                      <>
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          className="h-6 px-2 text-[11px] text-emerald-700"
                                          disabled={updatingId === child.id}
                                          onClick={() => handleDecision(child, 'Approved')}
                                        >
                                          Approve
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          className="h-6 px-2 text-[11px] text-rose-700"
                                          disabled={updatingId === child.id}
                                          onClick={() => handleDecision(child, 'Rejected')}
                                        >
                                          Reject
                                        </Button>
                                      </>
                                    )}
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 px-2 text-[11px] text-primary"
                                      onClick={() => navigate(`/travel/expenses/view/${child.id}`)}
                                    >
                                      View Expenses
                                    </Button>
                                    {!isFullyApproved(child) && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 px-2 text-[11px]"
                                        onClick={() => navigate(`/travel/edit/${child.id}`)}
                                      >
                                        Modify
                                      </Button>
                                    )}
                                    {canDelete && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 px-2 text-[11px] text-rose-600"
                                        disabled={updatingId === child.id}
                                        onClick={() => handleDelete(child.id)}
                                      >
                                        Delete
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
