import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { TravelRequisition, TravelExpense } from '@/types/travel';
import { format } from 'date-fns';
import { ArrowLeft, Plus, Trash2, Send, Wallet, Receipt, Scale, Upload, ExternalLink, CheckCircle2, User, Eye } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { getRequisitionTypeConfig, parseRequisitionPurpose } from '@/lib/requisitionTypes';

async function compressImageUnder10KB(file: File): Promise<Blob> {
  if (file.size <= 10 * 1024 && file.type === 'image/jpeg') return file;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = URL.createObjectURL(file);
  });

  const maxDim = 800;
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx?.drawImage(img, 0, 0, width, height);
  URL.revokeObjectURL(img.src);

  let quality = 0.7;
  let blob: Blob | null = null;
  while (quality >= 0.08) {
    blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality));
    if (blob && blob.size <= 10 * 1024) break;
    quality -= 0.1;
  }
  return blob || file;
}

function parseExpenseDescription(description?: string | null) {
  const raw = description || '';
  const billMatch = raw.match(/Bill:\s*(https?:\/\/\S+)/i);
  const cleanDesc = raw
    .replace(/\|\s*Bill:\s*https?:\/\/\S+/i, '')
    .replace(/Bill:\s*https?:\/\/\S+/i, '')
    .trim();
  return {
    billUrl: billMatch ? billMatch[1] : null,
    cleanDesc,
  };
}

export default function ExpenseRegister() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isApproverView = location.pathname.includes('/travel/expenses/view/');
  const { user, role } = useAuth();
  
  const [requisition, setRequisition] = useState<TravelRequisition | null>(null);
  const [employeeProfile, setEmployeeProfile] = useState<{ full_name: string | null; role: string | null } | null>(null);
  const [settlementTxDesc, setSettlementTxDesc] = useState<string | null>(null);
  const [expenses, setExpenses] = useState<TravelExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [settling, setSettling] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>('');
  const [settlementNote, setSettlementNote] = useState<string>('');
  const [previewBill, setPreviewBill] = useState<{
    url: string;
    category: string;
    date: string;
    amount: number;
    description: string;
  } | null>(null);
  
  const [newExpense, setNewExpense] = useState({
    expense_date: new Date().toISOString().split('T')[0],
    category: '',
    amount: '',
    description: ''
  });
  const [billFile, setBillFile] = useState<Blob | null>(null);
  const [billInfo, setBillInfo] = useState<string>('');
  const [customCategory, setCustomCategory] = useState('');

  const fetchData = useCallback(async () => {
    if (!id || !user) return;
    try {
      // Fetch Requisition
      const { data: reqData, error: reqError } = await supabase
        .from('travel_requisitions')
        .select('*')
        .eq('id', id)
        .single();
        
      if (reqError) throw reqError;
      setRequisition(reqData as unknown as TravelRequisition);

      if (reqData?.employee_id) {
        const { data: profData } = await supabase
          .from('profiles')
          .select('full_name, role')
          .eq('id', reqData.employee_id)
          .maybeSingle();
        if (profData) setEmployeeProfile(profData);
      }

      const { data: ledgerData } = await supabase
        .from('ledger_transactions')
        .select('description, transaction_type')
        .eq('requisition_id', id)
        .eq('transaction_type', 'Expense')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setSettlementTxDesc(ledgerData?.description || null);

      // Fetch Expenses
      const { data: expData, error: expError } = await supabase
        .from('travel_expenses')
        .select('*')
        .eq('requisition_id', id)
        .order('expense_date', { ascending: true });
        
      if (expError) throw expError;
      setExpenses((expData || []) as TravelExpense[]);
    } catch (err: unknown) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : 'Failed to load expense data.');
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !user) return;
    if (!newExpense.category || !newExpense.amount || !newExpense.expense_date) {
      toast.error('Please fill all required fields');
      return;
    }

    try {
      let finalDescription = newExpense.description;
      if (billFile) {
        const path = `${user.id}/bills/${id}_${Date.now()}.jpg`;
        const { error: upErr } = await supabase.storage
          .from('avatars')
          .upload(path, billFile, { contentType: 'image/jpeg', upsert: true });
        if (upErr) {
          toast.error(`Failed to upload bill: ${upErr.message}`);
          return;
        }
        const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
        finalDescription = `${finalDescription ? `${finalDescription} | ` : ''}Bill: ${urlData.publicUrl}`;
      }

      const finalCategory =
        newExpense.category === 'Custom'
          ? customCategory.trim() || 'Custom'
          : newExpense.category;

      const { error } = await supabase.from('travel_expenses').insert({
        requisition_id: id,
        employee_id: user.id,
        expense_date: newExpense.expense_date,
        category: finalCategory,
        amount: Number(newExpense.amount),
        description: finalDescription
      });

      if (error) throw error;
      
      toast.success('Expense added');
      setNewExpense({
        expense_date: new Date().toISOString().split('T')[0],
        category: '',
        amount: '',
        description: '',
      });
      setCustomCategory('');
      setBillFile(null);
      setBillInfo('');
      fetchData(); // Refresh list
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to add expense');
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    try {
      const { error } = await supabase.from('travel_expenses').delete().eq('id', expenseId);
      if (error) throw error;
      toast.success('Expense deleted');
      fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete expense');
    }
  };

  const handleSubmitSettlement = async () => {
    if (!id) return;
    
    if (expenses.length === 0) {
      toast.error("Please add at least one expense before submitting.");
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('travel_submit_settlement', {
        _requisition_id: id
      });

      if (error) throw error;
      toast.success('Settlement submitted for approval!');
      navigate('/travel');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to submit settlement');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectorSettle = async () => {
    if (!id || !requisition) return;
    if (!paymentMethod) {
      toast.error('Please select a payment method.');
      return;
    }

    setSettling(true);
    try {
      const { error: updateError } = await supabase
        .from('travel_requisitions')
        .update({ settlement_status: 'Settled' })
        .eq('id', id);

      if (updateError) throw updateError;

      const { data: existingExpenseTx } = await supabase
        .from('ledger_transactions')
        .select('id')
        .eq('requisition_id', id)
        .eq('transaction_type', 'Expense')
        .limit(1)
        .maybeSingle();

      const desc = `Settlement via ${paymentMethod}${settlementNote.trim() ? ` — ${settlementNote.trim()}` : ''}`;

      if (existingExpenseTx?.id) {
        await supabase
          .from('ledger_transactions')
          .update({ description: desc })
          .eq('id', existingExpenseTx.id);
      } else {
        const totalExp = expenses.reduce((sum, exp) => sum + Number(exp.amount), 0);
        const { error: ledgerError } = await supabase.from('ledger_transactions').insert({
          employee_id: requisition.employee_id,
          transaction_type: 'Expense',
          amount: -totalExp,
          requisition_id: requisition.id,
          description: desc,
        });
        if (ledgerError) throw ledgerError;
      }

      toast.success(`Requisition settled via ${paymentMethod}`);
      setPaymentMethod('');
      setSettlementNote('');
      await fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to settle requisition');
    } finally {
      setSettling(false);
    }
  };

  if (loading) {
    return <AppLayout><div className="p-8 text-center animate-pulse">Loading...</div></AppLayout>;
  }

  if (!requisition) {
    return <AppLayout><div className="p-8 text-center text-red-500">Requisition not found.</div></AppLayout>;
  }

  const isOwner = user?.id === requisition.employee_id;
  const isDirector = role === 'Director';
  const canSubmitSettlement = requisition.director_status === 'Approved';
  const isEditable = !isApproverView && isOwner && canSubmitSettlement && [
    'Not Submitted',
    'AD Rejected',
    'Director Rejected',
    'Rejected'
  ].includes(requisition.settlement_status || 'Not Submitted');
  const totalExpenses = expenses.reduce((sum, exp) => sum + Number(exp.amount), 0);
  const netBalance = Number(requisition.advance_required) - totalExpenses; // Positive = Employee owes company, Negative = Company owes employee

  return (
    <AppLayout>
      <div className="w-full px-4 sm:px-6 py-6 animate-in fade-in duration-300 space-y-6">
        
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate(isApproverView ? '/travel/approvals' : -1)}
              className="shrink-0"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  {isApproverView ? 'Employee Expenses & Settlement' : 'Expense Register'}
                </h1>
                {isApproverView && (
                  <Badge variant="outline" className="text-xs bg-purple-500/10 text-purple-700 border-purple-500/20">
                    Approver View
                  </Badge>
                )}
                {(() => {
                  const parsed = parseRequisitionPurpose(requisition.purpose);
                  const cfg = getRequisitionTypeConfig(parsed.type);
                  const Icon = cfg.icon;
                  return (
                    <Badge variant="outline" className={`text-xs gap-1 ${cfg.badgeClass}`}>
                      <Icon className="h-3 w-3" />
                      {parsed.type === 'Custom' && parsed.customTypeName
                        ? parsed.customTypeName
                        : cfg.label}
                    </Badge>
                  );
                })()}
              </div>
              <p className="text-sm text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {employeeProfile?.full_name && (
                  <span className="inline-flex items-center gap-1 font-medium text-foreground">
                    <User className="h-3.5 w-3.5 text-muted-foreground" />
                    {employeeProfile.full_name}
                    {employeeProfile.role ? ` (${employeeProfile.role})` : ''}
                    <span className="text-muted-foreground">·</span>
                  </span>
                )}
                <span>
                  {requisition.travel_from} → {requisition.travel_to} ·{' '}
                  {parseRequisitionPurpose(requisition.purpose).cleanPurpose}
                </span>
              </p>
            </div>
          </div>
        </div>

        {!canSubmitSettlement && (
          <Card>
            <CardContent className="py-6 text-sm text-muted-foreground">
              Expense registration opens after the Director approves this travel requisition.
            </CardContent>
          </Card>
        )}

        {/* 3-Card KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Advance Received
              </CardTitle>
              <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600">
                <Wallet className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums text-emerald-600">
                ₹{Number(requisition.advance_required).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Total Actual Expenses
              </CardTitle>
              <div className="p-2 rounded-lg bg-rose-500/10 text-rose-600">
                <Receipt className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums text-rose-600">
                ₹{totalExpenses.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">{expenses.length} entries logged</p>
            </CardContent>
          </Card>

          <Card className="border-primary/20 bg-primary/[0.03] shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Net Balance
              </CardTitle>
              <div className="p-2 rounded-lg bg-primary/10 text-primary">
                <Scale className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div
                className={`text-2xl font-bold tabular-nums ${
                  netBalance > 0
                    ? 'text-emerald-600'
                    : netBalance < 0
                    ? 'text-rose-600'
                    : 'text-foreground'
                }`}
              >
                ₹{Math.abs(netBalance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {netBalance > 0
                  ? isOwner ? 'You owe the company' : 'Employee owes company'
                  : netBalance < 0
                  ? isOwner ? 'Company owes you' : 'Company owes employee'
                  : 'Fully settled'}
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Summary Card (Right, 1 col) */}
          <Card className="lg:col-span-1 border-t-4 border-t-primary shadow-sm lg:sticky lg:top-6 order-2">
            <CardHeader className="pb-4">
              <CardTitle>Settlement Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between border-b pb-2">
                <span className="text-muted-foreground">Advance Received:</span>
                <span className="font-semibold text-emerald-600">₹{Number(requisition.advance_required).toLocaleString()}</span>
              </div>
              <div className="flex justify-between border-b pb-2">
                <span className="text-muted-foreground">Total Actual Expenses:</span>
                <span className="font-semibold text-rose-600">₹{totalExpenses.toLocaleString()}</span>
              </div>
              
              <div className="pt-2 rounded-md">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-bold text-lg">Net Balance:</span>
                  <span className={`font-bold text-xl ${netBalance > 0 ? 'text-emerald-600' : netBalance < 0 ? 'text-rose-600' : 'text-gray-600'}`}>
                    ₹{Math.abs(netBalance).toLocaleString()}
                  </span>
                </div>
                <p className="text-xs text-right text-muted-foreground italic">
                  {netBalance > 0 
                    ? isOwner ? "(You owe the company)" : "(Employee owes company)"
                    : netBalance < 0 
                      ? isOwner ? "(Company owes you)" : "(Company owes employee)"
                      : "(Fully settled)"}
                </p>
              </div>

              <div className="pt-4">
                <div className="text-sm font-medium mb-2">Status: <span className="text-primary bg-primary/10 px-2 py-1 rounded-full ml-1">{requisition.settlement_status || 'Not Submitted'}</span></div>
                
                {isEditable && (
                  <Button 
                    onClick={handleSubmitSettlement} 
                    disabled={submitting || expenses.length === 0} 
                    className="w-full mt-4"
                  >
                    <Send className="w-4 h-4 mr-2" />
                    Submit Settlement
                  </Button>
                )}
                {requisition.settlement_status === 'Submitted' || requisition.settlement_status === 'AD Approved' ? (
                  <p className="text-xs text-muted-foreground mt-2">
                    {isOwner
                      ? 'This settlement is under review. You can make changes if it is returned.'
                      : 'Submitted by employee and awaiting settlement.'}
                  </p>
                ) : null}

                {requisition.settlement_status === 'Settled' && (
                  <div className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-800 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      Settled
                    </div>
                    {settlementTxDesc && (
                      <p className="text-emerald-700/90">{settlementTxDesc}</p>
                    )}
                  </div>
                )}

                {isApproverView && isDirector && canSubmitSettlement && requisition.settlement_status !== 'Settled' && (
                  <div className="mt-5 pt-4 border-t space-y-3">
                    <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Director Settlement
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Payment Method *</Label>
                      <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                        <SelectTrigger className="h-9">
                          <SelectValue placeholder="Select payment method..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Cash">Cash</SelectItem>
                          <SelectItem value="UPI">UPI</SelectItem>
                          <SelectItem value="Bank Transfer (NEFT/IMPS/RTGS)">Bank Transfer (NEFT / IMPS / RTGS)</SelectItem>
                          <SelectItem value="Cheque">Cheque</SelectItem>
                          <SelectItem value="Card">Card</SelectItem>
                          <SelectItem value="Ledger Adjustment">Ledger Adjustment</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Reference / Note (Optional)</Label>
                      <Input
                        value={settlementNote}
                        onChange={(e) => setSettlementNote(e.target.value)}
                        placeholder="e.g., UTR / Cheque No. / Remarks"
                        className="h-9 text-xs"
                      />
                    </div>
                    <Button
                      onClick={handleDirectorSettle}
                      disabled={settling || !paymentMethod}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                      {settling ? 'Settling...' : 'Settle Expenses'}
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Expenses List & Form (Left, 2 cols) */}
          <div className="lg:col-span-2 space-y-6 order-1">
            
            {/* Add Expense Form */}
            {isEditable && (
              <Card className="shadow-sm">
                <CardHeader className="pb-3 border-b">
                  <CardTitle className="text-lg">Add New Expense</CardTitle>
                </CardHeader>
                <CardContent className="pt-4">
                  <form onSubmit={handleAddExpense} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
                    <div className="space-y-2 lg:col-span-1">
                      <Label className="text-xs">Date</Label>
                      <Input type="date" required value={newExpense.expense_date} onChange={e => setNewExpense({...newExpense, expense_date: e.target.value})} className="h-9" />
                    </div>
                    <div className="space-y-2 lg:col-span-1">
                      <Label className="text-xs">Category</Label>
                      <Select value={newExpense.category} onValueChange={v => setNewExpense({...newExpense, category: v})} required>
                        <SelectTrigger className="h-9"><SelectValue placeholder="Select..." /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Transport">Transport (Bus / Train / Flight)</SelectItem>
                          <SelectItem value="Local">Local Conveyance (Auto / Taxi)</SelectItem>
                          <SelectItem value="Fuel">Fuel / Own Vehicle</SelectItem>
                          <SelectItem value="Food">Food & Meals</SelectItem>
                          <SelectItem value="Accommodation">Accommodation / Stay</SelectItem>
                          <SelectItem value="Driver">Driver Charge</SelectItem>
                          <SelectItem value="Pantry">Pantry / Refreshments</SelectItem>
                          <SelectItem value="Stationary">Office / Stationery</SelectItem>
                          <SelectItem value="Housekeeping">Housekeeping</SelectItem>
                          <SelectItem value="Dispatch">Dispatch / Courier</SelectItem>
                          <SelectItem value="Site Expense">Site Expense</SelectItem>
                          <SelectItem value="Custom">Custom Category</SelectItem>
                        </SelectContent>
                      </Select>
                      {newExpense.category === 'Custom' && (
                        <Input
                          required
                          value={customCategory}
                          onChange={(e) => setCustomCategory(e.target.value)}
                          placeholder="Enter custom category..."
                          className="h-8 text-xs mt-1.5"
                        />
                      )}
                    </div>
                    <div className="space-y-2 lg:col-span-1">
                      <Label className="text-xs">Amount (₹)</Label>
                      <Input type="number" min="1" required value={newExpense.amount} onChange={e => setNewExpense({...newExpense, amount: e.target.value})} className="h-9" placeholder="0" />
                    </div>
                    <div className="space-y-2 lg:col-span-2 flex gap-2">
                      <div className="flex-1 space-y-2">
                        <Label className="text-xs">Description</Label>
                        <Input value={newExpense.description} onChange={e => setNewExpense({...newExpense, description: e.target.value})} className="h-9" placeholder="Brief details..." />
                      </div>
                      <Button type="submit" className="h-9 mt-auto shrink-0 gap-1.5">
                        <Plus className="h-4 w-4" />
                        Add
                      </Button>
                    </div>
                    <div className="space-y-1.5 md:col-span-2 lg:col-span-5">
                      <Label className="text-xs flex items-center gap-1.5">
                        <Upload className="h-3.5 w-3.5 text-muted-foreground" />
                        Attach Bill / Receipt
                      </Label>
                      <div className="flex flex-wrap items-center gap-3">
                        <Input
                          type="file"
                          accept="image/*"
                          className="h-9 max-w-xs text-xs"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) {
                              setBillFile(null);
                              setBillInfo('');
                              return;
                            }
                            try {
                              const compressed = await compressImageUnder10KB(file);
                              setBillFile(compressed);
                              setBillInfo(
                                `${file.name} (${(compressed.size / 1024).toFixed(1)} KB)`
                              );
                            } catch {
                              toast.error('Could not compress image');
                            }
                          }}
                        />
                        {billInfo && (
                          <span className="text-xs text-emerald-600 font-medium">{billInfo}</span>
                        )}
                      </div>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Expenses Table */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3 border-b">
                <CardTitle className="text-lg">Logged Expenses</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {expenses.length === 0 ? (
                  <div className="p-8 text-center text-muted-foreground italic">
                    No expenses logged yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="px-4 py-3 font-medium">Date</th>
                          <th className="px-4 py-3 font-medium">Category</th>
                          <th className="px-4 py-3 font-medium">Description</th>
                          <th className="px-4 py-3 font-medium">Bill / Receipt</th>
                          <th className="px-4 py-3 font-medium text-right">Amount</th>
                          {isEditable && <th className="px-4 py-3 w-[50px]"></th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {expenses.map(exp => {
                          const { billUrl, cleanDesc } = parseExpenseDescription(exp.description);
                          return (
                          <tr key={exp.id} className="hover:bg-muted/30">
                            <td className="px-4 py-3 whitespace-nowrap">{format(new Date(exp.expense_date), 'MMM d, yyyy')}</td>
                            <td className="px-4 py-3">
                              <span className="bg-secondary/20 text-secondary-foreground px-2 py-0.5 rounded text-xs font-medium border border-secondary/30">
                                {exp.category}
                              </span>
                            </td>
                            <td className="px-4 py-3 max-w-[260px]">
                              <span className="truncate block">{cleanDesc || '—'}</span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              {billUrl ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2.5 text-xs gap-1.5 text-primary border-primary/30 hover:bg-primary/10"
                                  onClick={() =>
                                    setPreviewBill({
                                      url: billUrl,
                                      category: exp.category,
                                      date: format(new Date(exp.expense_date), 'MMM d, yyyy'),
                                      amount: Number(exp.amount),
                                      description: cleanDesc,
                                    })
                                  }
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  View Bill
                                </Button>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-semibold">₹{Number(exp.amount).toLocaleString()}</td>
                            {isEditable && (
                              <td className="px-4 py-3 text-center">
                                <button onClick={() => handleDeleteExpense(exp.id)} className="text-red-400 hover:text-red-600 transition-colors" title="Delete">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            )}
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Uploaded Bills Gallery */}
            {(() => {
              const billItems = expenses
                .map((exp) => ({ exp, ...parseExpenseDescription(exp.description) }))
                .filter((item) => Boolean(item.billUrl));
              if (billItems.length === 0) return null;
              return (
                <Card className="shadow-sm">
                  <CardHeader className="pb-3 border-b">
                    <CardTitle className="text-lg">Uploaded Bills ({billItems.length})</CardTitle>
                    <CardDescription>Click any receipt to preview full size.</CardDescription>
                  </CardHeader>
                  <CardContent className="pt-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {billItems.map(({ exp, billUrl, cleanDesc }) => (
                        <button
                          key={exp.id}
                          type="button"
                          onClick={() =>
                            setPreviewBill({
                              url: billUrl!,
                              category: exp.category,
                              date: format(new Date(exp.expense_date), 'MMM d, yyyy'),
                              amount: Number(exp.amount),
                              description: cleanDesc,
                            })
                          }
                          className="group text-left rounded-lg border bg-card overflow-hidden hover:border-primary/50 hover:shadow-sm transition-all"
                        >
                          <div className="aspect-[4/3] bg-muted overflow-hidden">
                            <img
                              src={billUrl!}
                              alt={`${exp.category} bill`}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                          </div>
                          <div className="p-2 space-y-0.5">
                            <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                              <span className="truncate">{exp.category}</span>
                              <span className="text-primary shrink-0">₹{Number(exp.amount).toLocaleString()}</span>
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {format(new Date(exp.expense_date), 'MMM d, yyyy')}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              );
            })()}

          </div>
        </div>
      </div>

      {/* Bill Preview Modal */}
      <Dialog open={Boolean(previewBill)} onOpenChange={(open) => { if (!open) setPreviewBill(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 pr-6">
              <span>
                {previewBill?.category} Bill — ₹{previewBill?.amount.toLocaleString()}
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                {previewBill?.date}
              </span>
            </DialogTitle>
          </DialogHeader>
          {previewBill && (
            <div className="space-y-3">
              {previewBill.description && (
                <p className="text-sm text-muted-foreground">{previewBill.description}</p>
              )}
              <div className="rounded-lg border bg-muted/30 overflow-hidden flex items-center justify-center max-h-[65vh]">
                <img
                  src={previewBill.url}
                  alt="Uploaded bill receipt"
                  className="max-h-[65vh] w-auto object-contain"
                />
              </div>
              <div className="flex justify-end">
                <a
                  href={previewBill.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Original in New Tab
                </a>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
