import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
  FileText,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { LedgerTransaction } from '@/types/travel';
import { useAuth } from '@/hooks/useAuth';
import { format } from 'date-fns';

type LedgerTypeFilter = 'all' | 'Advance' | 'Expense';

export default function LedgerPage() {
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<LedgerTransaction | null>(null);
  const [txForm, setTxForm] = useState({
    transaction_type: 'Advance',
    amount: '',
    description: '',
  });
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<LedgerTypeFilter>('all');

  const { user } = useAuth();

  useEffect(() => {
    async function fetchLedger() {
      if (!user) return;
      const { data } = await supabase
        .from('ledger_transactions')
        .select('*')
        .eq('employee_id', user.id)
        .order('created_at', { ascending: false });

      if (data) setTransactions(data as LedgerTransaction[]);
      setLoading(false);
    }
    fetchLedger();
  }, [user]);

  const handleSaveTransaction = async () => {
    if (!txForm.amount || isNaN(Number(txForm.amount))) {
      toast.error('Please enter a valid amount');
      return;
    }
    try {
      if (editingTx) {
        const { error } = await supabase
          .from('ledger_transactions')
          .update({
            transaction_type: txForm.transaction_type,
            amount: Number(txForm.amount),
            description: txForm.description,
          })
          .eq('id', editingTx.id);
        if (error) throw error;
        toast.success('Ledger entry updated');
      } else {
        const { error } = await supabase.from('ledger_transactions').insert({
          employee_id: user?.id,
          transaction_type: txForm.transaction_type,
          amount: Number(txForm.amount),
          description: txForm.description,
        });
        if (error) throw error;
        toast.success('Ledger entry added');
      }
      setIsDialogOpen(false);
      setEditingTx(null);
      setTxForm({ transaction_type: 'Advance', amount: '', description: '' });

      const { data } = await supabase
        .from('ledger_transactions')
        .select('*')
        .eq('employee_id', user?.id)
        .order('created_at', { ascending: false });
      if (data) setTransactions(data as LedgerTransaction[]);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save entry');
    }
  };

  const handleDeleteTx = async (id: string) => {
    try {
      const { error } = await supabase.from('ledger_transactions').delete().eq('id', id);
      if (error) throw error;
      toast.success('Entry deleted');
      setTransactions((prev) => prev.filter((t) => t.id !== id));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete');
    }
  };

  const totalAdvance = useMemo(
    () =>
      transactions
        .filter((t) => t.transaction_type === 'Advance')
        .reduce((sum, t) => sum + Number(t.amount), 0),
    [transactions]
  );

  const totalExpense = useMemo(
    () =>
      transactions
        .filter((t) => t.transaction_type === 'Expense')
        .reduce((sum, t) => sum + Math.abs(Number(t.amount)), 0),
    [transactions]
  );

  const currentBalance = totalAdvance - totalExpense;

  const autoCount = useMemo(
    () => transactions.filter((t) => Boolean(t.requisition_id)).length,
    [transactions]
  );

  const txWithBalance = useMemo(() => {
    return [...transactions]
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .reduce<(LedgerTransaction & { runningBalance: number })[]>((acc, tx) => {
        const prevBalance = acc.length > 0 ? acc[acc.length - 1].runningBalance : 0;
        const amt = Number(tx.amount);
        const newBalance =
          tx.transaction_type === 'Advance' ? prevBalance + amt : prevBalance - Math.abs(amt);
        acc.push({ ...tx, runningBalance: newBalance });
        return acc;
      }, [])
      .reverse();
  }, [transactions]);

  const filteredLedger = useMemo(() => {
    return txWithBalance.filter((tx) => {
      const q = search.trim().toLowerCase();
      const matchesSearch = !q || (tx.description || '').toLowerCase().includes(q);
      const matchesType = typeFilter === 'all' || tx.transaction_type === typeFilter;
      return matchesSearch && matchesType;
    });
  }, [txWithBalance, search, typeFilter]);

  return (
    <AppLayout>
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-in fade-in duration-300">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button asChild variant="ghost" size="icon" className="shrink-0">
              <Link to="/travel">
                <ArrowLeft className="h-5 w-5" />
              </Link>
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <BookOpen className="h-6 w-6 text-amber-700 dark:text-amber-400" />
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Personal Ledger Book</h1>
              </div>
              <p className="text-sm text-muted-foreground mt-0.5">
                Your chronological cashbook of travel advances, expenses, and running balance.
              </p>
            </div>
          </div>

          <Dialog
            open={isDialogOpen}
            onOpenChange={(open) => {
              setIsDialogOpen(open);
              if (!open) {
                setEditingTx(null);
                setTxForm({ transaction_type: 'Advance', amount: '', description: '' });
              }
            }}
          >
            <DialogTrigger asChild>
              <Button className="bg-emerald-600 hover:bg-emerald-700 shadow-sm self-start sm:self-auto">
                <Plus className="w-4 h-4 mr-1.5" /> New Ledger Entry
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editingTx ? 'Edit Ledger Entry' : 'New Ledger Entry'}</DialogTitle>
                <DialogDescription>
                  Manually record funds received (Credit) or expenses spent (Debit).
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Transaction Type</Label>
                  <Select
                    value={txForm.transaction_type}
                    onValueChange={(val) => setTxForm({ ...txForm, transaction_type: val })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Advance">Credit — Received Funds (Advance)</SelectItem>
                      <SelectItem value="Expense">Debit — Spent Funds (Expense)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Amount (₹)</Label>
                  <Input
                    type="number"
                    placeholder="0.00"
                    value={txForm.amount}
                    onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Particulars / Description</Label>
                  <Input
                    placeholder="Enter details..."
                    value={txForm.description}
                    onChange={(e) => setTxForm({ ...txForm, description: e.target.value })}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleSaveTransaction}>Save Entry</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        {/* Cards of Totals */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="border-emerald-500/25 bg-emerald-500/[0.04] shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Closing Balance
              </CardTitle>
              <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600">
                <Wallet className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div
                className={`text-2xl font-bold tabular-nums ${
                  currentBalance >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                ₹{currentBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {currentBalance >= 0 ? 'Net advance in hand' : 'Net amount owed to you'}
              </p>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Total Credits (Advances)
              </CardTitle>
              <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600">
                <ArrowDownLeft className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums text-emerald-600">
                +₹{totalAdvance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Total funds received</p>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Total Debits (Expenses)
              </CardTitle>
              <div className="p-2 rounded-lg bg-rose-500/10 text-rose-600">
                <ArrowUpRight className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums text-rose-600">
                -₹{totalExpense.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Total expenses logged</p>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Ledger Entries
              </CardTitle>
              <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600">
                <FileText className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums">{transactions.length}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {autoCount} auto · {transactions.length - autoCount} manual
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Book-Style Ledger Container */}
        <div className="relative rounded-xl border-2 border-amber-900/15 dark:border-border bg-[#fcfaf5] dark:bg-card shadow-md overflow-hidden">
          {/* Subtle Book Spine Accent */}
          <div className="absolute left-0 top-0 bottom-0 w-2 bg-gradient-to-b from-amber-800/70 via-amber-700/50 to-amber-900/70" />

          <div className="pl-4 sm:pl-6 pr-4 sm:pr-6 py-5 space-y-4">
            {/* Book Header & Filters */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b-2 border-amber-900/15 dark:border-border">
              <div>
                <h2 className="text-lg font-serif font-bold tracking-wide text-amber-950 dark:text-foreground">
                  CASHBOOK / ACCOUNT LEDGER
                </h2>
                <p className="text-xs text-muted-foreground">
                  Double-entry style record · All amounts in INR (₹)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-60">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search particulars..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-9 h-9 bg-background/80"
                  />
                </div>
                <Select
                  value={typeFilter}
                  onValueChange={(v) => setTypeFilter(v as LedgerTypeFilter)}
                >
                  <SelectTrigger className="w-36 h-9 bg-background/80">
                    <SelectValue placeholder="Filter" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Entries</SelectItem>
                    <SelectItem value="Advance">Credits (Advance)</SelectItem>
                    <SelectItem value="Expense">Debits (Expense)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Book Table */}
            {loading ? (
              <div className="text-center py-12 text-muted-foreground animate-pulse">
                Opening ledger book...
              </div>
            ) : filteredLedger.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground border border-dashed rounded-lg">
                <BookOpen className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p className="font-medium">No entries found in ledger</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b-2 border-amber-900/20 dark:border-border text-xs uppercase tracking-wider text-amber-950/70 dark:text-muted-foreground">
                      <th className="py-2.5 px-3 text-center w-12 font-semibold">No.</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Date</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Particulars</th>
                      <th className="py-2.5 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                        Credit (₹)
                      </th>
                      <th className="py-2.5 px-3 text-right font-semibold text-rose-700 dark:text-rose-400">
                        Debit (₹)
                      </th>
                      <th className="py-2.5 px-3 text-right font-semibold">Balance (₹)</th>
                      <th className="py-2.5 px-3 text-right font-semibold w-24">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-900/10 dark:divide-border/60">
                    {filteredLedger.map((tx, idx) => {
                      const isCredit = tx.transaction_type === 'Advance';
                      const amt = Math.abs(Number(tx.amount));
                      return (
                        <tr
                          key={tx.id}
                          className="hover:bg-amber-500/[0.04] transition-colors"
                        >
                          <td className="py-3 px-3 text-center font-mono text-xs text-muted-foreground">
                            {filteredLedger.length - idx}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-medium text-foreground">
                              {format(new Date(tx.created_at), 'dd MMM yyyy')}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {format(new Date(tx.created_at), 'h:mm a')}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-foreground">
                                {tx.description || '—'}
                              </span>
                              {tx.requisition_id && (
                                <Badge variant="secondary" className="text-[10px] font-normal">
                                  Auto
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {isCredit
                              ? `₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
                            {!isCredit
                              ? `₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                            ₹
                            {tx.runningBalance.toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                            })}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {!tx.requisition_id ? (
                              <div className="flex justify-end gap-1">
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 text-muted-foreground hover:text-primary"
                                  onClick={() => {
                                    setEditingTx(tx);
                                    setTxForm({
                                      transaction_type: tx.transaction_type,
                                      amount: Math.abs(Number(tx.amount)).toString(),
                                      description: tx.description || '',
                                    });
                                    setIsDialogOpen(true);
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 text-rose-500 hover:text-rose-700 hover:bg-rose-50"
                                  onClick={() => handleDeleteTx(tx.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-muted-foreground italic">Locked</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-b-4 border-double border-amber-900/30 dark:border-border bg-amber-900/[0.04] font-semibold">
                      <td colSpan={3} className="py-3 px-3 text-right uppercase text-xs tracking-wider">
                        Book Totals
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        ₹{totalAdvance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                        ₹{totalExpense.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                        ₹{currentBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
