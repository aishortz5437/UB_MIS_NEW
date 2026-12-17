import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import {
  Plus,
  ArrowRight,
  Plane,
  Calculator,
  CheckCircle2,
  Search,
  MapPin,
  Calendar,
  Clock,
  Pencil,
  XCircle,
  BookOpen,
  FileText,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { TravelRequisition } from '@/types/travel';
import { useAuth } from '@/hooks/useAuth';
import { format } from 'date-fns';
import {
  REQUISITION_TYPES,
  RequisitionTypeKey,
  getRequisitionTypeConfig,
  parseRequisitionPurpose,
  parseParentTag,
} from '@/lib/requisitionTypes';

type ReqStatusFilter = 'all' | 'pending' | 'approved' | 'rejected' | 'settled';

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

export default function EmployeeDashboard() {
  const [requisitions, setRequisitions] = useState<TravelRequisition[]>([]);
  const [loading, setLoading] = useState(true);
  const [reqSearch, setReqSearch] = useState('');
  const [reqFilter, setReqFilter] = useState<ReqStatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | RequisitionTypeKey>('all');

  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    async function fetchData() {
      if (!user) return;

      const { data } = await supabase
        .from('travel_requisitions')
        .select('*')
        .eq('employee_id', user.id)
        .order('created_at', { ascending: false });

      if (data) setRequisitions(data as TravelRequisition[]);
      setLoading(false);
    }
    fetchData();
  }, [user]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let settled = 0;
    for (const r of requisitions) {
      if (r.ad_status === 'Rejected' || r.director_status === 'Rejected') continue;
      if (r.director_status === 'Approved') {
        if (r.settlement_status === 'Settled') settled++;
        else approved++;
      } else {
        pending++;
      }
    }
    return { total: requisitions.length, pending, approved, settled };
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

      const q = reqSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        cleanPurpose.toLowerCase().includes(q) ||
        type.toLowerCase().includes(q) ||
        req.travel_from?.toLowerCase().includes(q) ||
        req.travel_to?.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (reqFilter === 'all') return true;
      if (reqFilter === 'rejected') {
        return req.ad_status === 'Rejected' || req.director_status === 'Rejected';
      }
      if (reqFilter === 'settled') {
        return req.director_status === 'Approved' && req.settlement_status === 'Settled';
      }
      if (reqFilter === 'approved') {
        return req.director_status === 'Approved' && req.settlement_status !== 'Settled';
      }
      if (reqFilter === 'pending') {
        return (
          req.ad_status !== 'Rejected' &&
          req.director_status !== 'Rejected' &&
          req.director_status !== 'Approved'
        );
      }
      return true;
    });
  }, [requisitions, reqSearch, reqFilter, typeFilter]);

  return (
    <AppLayout>
      <div className="w-full px-4 sm:px-6 py-6 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Requisitions</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Lodge travel, site expense, purchase, or equipment requisitions and track approvals.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <Button asChild variant="outline" className="shadow-sm">
              <Link to="/travel/ledger">
                <BookOpen className="mr-2 h-4 w-4" /> Ledger Book
              </Link>
            </Button>
            <Button asChild className="shadow-sm">
              <Link to="/travel/new">
                <Plus className="mr-2 h-4 w-4" /> New Requisition
              </Link>
            </Button>
          </div>
        </div>

        {/* Requisition Summary Cards */}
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
              <p className="text-xs text-muted-foreground mt-1">All submitted trips</p>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Pending Approval
              </CardTitle>
              <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600">
                <Clock className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-600">{counts.pending}</div>
              <p className="text-xs text-muted-foreground mt-1">Awaiting AD / Director</p>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Ready to Settle
              </CardTitle>
              <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600">
                <Calculator className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-blue-600">{counts.approved}</div>
              <p className="text-xs text-muted-foreground mt-1">Approved & open</p>
            </CardContent>
          </Card>

          <Card className="border-emerald-500/20 bg-emerald-500/[0.03] shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Settled Trips
              </CardTitle>
              <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-600">{counts.settled}</div>
              <p className="text-xs text-muted-foreground mt-1">Completed & closed</p>
            </CardContent>
          </Card>
        </div>

        {/* Requisitions List */}
        <Card className="shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <CardTitle className="text-lg">Your Requisitions</CardTitle>
                <CardDescription>
                  Track trip requests, approvals, and post-travel settlements.
                </CardDescription>
              </div>
              <div className="relative w-full md:w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search purpose or destination..."
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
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
                    { key: 'settled', label: 'Settled' },
                    { key: 'rejected', label: 'Rejected' },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.key}
                    type="button"
                    size="sm"
                    variant={reqFilter === item.key ? 'default' : 'outline'}
                    className="h-7 rounded-full px-3 text-xs"
                    onClick={() => setReqFilter(item.key)}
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
                <p className="text-xs mt-1">
                  Try clearing your search or create a new travel requisition.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRequisitions.map((req) => {
                  const isRejected =
                    req.ad_status === 'Rejected' || req.director_status === 'Rejected';
                  const isApproved = req.director_status === 'Approved';
                  const isSettled = isApproved && req.settlement_status === 'Settled';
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
                          {req.settlement_status && req.settlement_status !== 'Not Submitted' && (
                            <Badge variant="secondary" className="text-[11px] font-medium">
                              Settlement: {req.settlement_status}
                            </Badge>
                          )}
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
                        </div>
                      </div>

                      <div className="flex items-center justify-between lg:justify-end gap-6 pt-3 lg:pt-0 border-t lg:border-t-0">
                        <div className="text-left lg:text-right">
                          <div className="text-xs text-muted-foreground">Advance Requested</div>
                          <div className="text-base font-bold text-primary">
                            ₹{Number(req.advance_required || 0).toLocaleString('en-IN')}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Est: ₹{Number(req.total_estimated || 0).toLocaleString('en-IN')}
                          </div>
                        </div>

                        <div className="shrink-0 flex flex-wrap items-center gap-2">
                          {isRejected ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs font-semibold"
                              onClick={() => navigate(`/travel/edit/${req.id}`)}
                            >
                              <Pencil className="w-3.5 h-3.5 mr-1.5" />
                              Revise Request
                            </Button>
                          ) : isApproved && !isSettled ? (
                            <>
                              <Button
                                size="sm"
                                variant="default"
                                className="text-xs font-semibold"
                                onClick={() => navigate(`/travel/expenses/${req.id}`)}
                              >
                                <Calculator className="w-3.5 h-3.5 mr-1.5" />
                                {req.settlement_status === 'Submitted' ||
                                req.settlement_status === 'AD Approved'
                                  ? 'View Expenses'
                                  : req.settlement_status?.endsWith('Rejected')
                                  ? 'Revise Expenses'
                                  : 'Expenses'}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-xs font-semibold"
                                onClick={() => navigate(`/travel/new?parent=${req.id}`)}
                              >
                                <Plus className="w-3.5 h-3.5 mr-1.5" />
                                Raise Additional
                              </Button>
                            </>
                          ) : isSettled ? (
                            <span className="inline-flex items-center text-xs font-semibold text-emerald-700 bg-emerald-500/10 px-3 py-1.5 rounded-lg">
                              <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                              Settled
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground italic px-2">
                              Awaiting Approval
                            </span>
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
                              const cRejected =
                                child.ad_status === 'Rejected' ||
                                child.director_status === 'Rejected';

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
                                  <div className="flex items-center gap-3 shrink-0">
                                    <span className="font-semibold text-primary">
                                      ₹{Number(child.advance_required || 0).toLocaleString('en-IN')}
                                    </span>
                                    {getStatusBadge(child.ad_status, 'AD')}
                                    {getStatusBadge(child.director_status, 'Dir')}
                                    {cRejected && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 px-2 text-[11px]"
                                        onClick={() => navigate(`/travel/edit/${child.id}`)}
                                      >
                                        Revise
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
