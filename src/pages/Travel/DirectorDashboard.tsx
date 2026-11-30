import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Users,
  IndianRupee,
  HandCoins,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  BookOpen,
  CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';

type BalanceFilter = 'all' | 'owes_company' | 'owed_to_emp' | 'settled';

interface EmployeeSummary {
  id: string;
  name: string;
  advance: number;
  expense: number;
  balance: number;
}

export default function DirectorDashboard() {
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<BalanceFilter>('all');
  const [settleDialog, setSettleDialog] = useState<{
    isOpen: boolean;
    empId: string;
    name: string;
    balance: number;
  }>({ isOpen: false, empId: '', name: '', balance: 0 });
  const [settlementDesc, setSettlementDesc] = useState('');

  async function fetchData() {
    setLoading(true);
    const { data, error } = await supabase
      .from('ledger_transactions')
      .select('*, profiles(full_name)');

    if (error) {
      toast.error('Failed to load ledger data');
    } else {
      setTransactions(data || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    fetchData();
  }, []);

  const totalAdvances = useMemo(
    () =>
      transactions
        .filter((t) => t.transaction_type === 'Advance')
        .reduce((sum, t) => sum + Number(t.amount), 0),
    [transactions]
  );

  const totalExpenses = useMemo(
    () =>
      transactions
        .filter((t) => t.transaction_type === 'Expense')
        .reduce((sum, t) => sum + Math.abs(Number(t.amount)), 0),
    [transactions]
  );

  const employeeList = useMemo(() => {
    const grouped = transactions.reduce((acc, curr) => {
      const empId = curr.employee_id;
      if (!acc[empId]) {
        acc[empId] = {
          id: empId,
          name: curr.profiles?.full_name || 'Unknown',
          advance: 0,
          expense: 0,
          balance: 0,
        };
      }

      if (curr.transaction_type === 'Advance') {
        acc[empId].advance += Number(curr.amount);
        acc[empId].balance += Number(curr.amount);
      } else {
        acc[empId].expense += Math.abs(Number(curr.amount));
        acc[empId].balance -= Math.abs(Number(curr.amount));
      }

      return acc;
    }, {} as Record<string, EmployeeSummary>);

    return Object.values(grouped).sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
  }, [transactions]);

  const filteredEmployees = useMemo(() => {
    return employeeList.filter((emp) => {
      const q = search.trim().toLowerCase();
      if (q && !emp.name.toLowerCase().includes(q)) return false;

      if (balanceFilter === 'owes_company') return emp.balance > 0.01;
      if (balanceFilter === 'owed_to_emp') return emp.balance < -0.01;
      if (balanceFilter === 'settled') return Math.abs(emp.balance) <= 0.01;
      return true;
    });
  }, [employeeList, search, balanceFilter]);

  const activeEmployees = employeeList.length;
  const totalOutstanding = totalAdvances - totalExpenses;

  const handleManualSettlement = async () => {
    if (!settleDialog.empId) return;

    try {
      const isReimbursement = settleDialog.balance < 0;
      const transactionType = isReimbursement ? 'Advance' : 'Expense';
      const amount = Math.abs(settleDialog.balance);

      const { error } = await supabase.from('ledger_transactions').insert({
        employee_id: settleDialog.empId,
        transaction_type: transactionType,
        amount: isReimbursement ? amount : -amount,
        description:
          settlementDesc ||
          (isReimbursement ? 'Manual Reimbursement Payment' : 'Manual Refund Collection'),
      });

      if (error) throw error;
      toast.success('Manual settlement recorded successfully');
      setSettleDialog({ isOpen: false, empId: '', name: '', balance: 0 });
      setSettlementDesc('');
      fetchData();
    } catch (error: any) {
      toast.error(error.message || 'Failed to record settlement');
    }
  };

  return (
    <AppLayout>
      <div className="relative isolate min-h-screen">
          <div className="page-shell space-y-6 p-6 pb-12">
            {/* Header */}
            <div className="page-header flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b pb-4">
              <div className="space-y-1">
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                  Travel & Ledger Overview
                </h1>
                <p className="text-sm text-muted-foreground">
                  Global view of all employee travel advances, expenses, and outstanding balances.
                </p>
              </div>
            </div>

        {/* Cards of Totals */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="border-emerald-500/25 bg-emerald-500/[0.04] shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Net Outstanding
              </CardTitle>
              <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600">
                <IndianRupee className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div
                className={`text-2xl font-bold tabular-nums ${
                  totalOutstanding >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                ₹{totalOutstanding.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Company-wide net balance</p>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Total Advances
              </CardTitle>
              <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600">
                <ArrowDownLeft className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums text-emerald-600">
                +₹{totalAdvances.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Total funds issued</p>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Total Expenses
              </CardTitle>
              <div className="p-2 rounded-lg bg-rose-500/10 text-rose-600">
                <ArrowUpRight className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums text-rose-600">
                -₹{totalExpenses.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Total settled & logged</p>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Active Accounts
              </CardTitle>
              <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600">
                <Users className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums">{activeEmployees}</div>
              <p className="text-xs text-muted-foreground mt-1">Employees with ledger entries</p>
            </CardContent>
          </Card>
        </div>

        {/* Global Employee Ledger Table */}
        <Card className="shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <CardTitle className="text-lg">Employee Ledger Balances</CardTitle>
                <CardDescription>
                  Employee-wise advances, expenses, and settlement status.
                </CardDescription>
              </div>

              <div className="relative w-full md:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search employee..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap gap-2 pt-3">
              {(
                [
                  { key: 'all', label: 'All Employees' },
                  { key: 'owes_company', label: 'Owes Company' },
                  { key: 'owed_to_emp', label: 'Reimburse Employee' },
                  { key: 'settled', label: 'Settled (₹0)' },
                ] as const
              ).map((item) => (
                <Button
                  key={item.key}
                  type="button"
                  size="sm"
                  variant={balanceFilter === item.key ? 'default' : 'outline'}
                  className="h-7 rounded-full px-3 text-xs"
                  onClick={() => setBalanceFilter(item.key)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </CardHeader>

          <CardContent>
            {loading ? (
              <div className="text-center py-12 text-muted-foreground animate-pulse">
                Loading global ledger...
              </div>
            ) : filteredEmployees.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground border border-dashed rounded-xl">
                <Users className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p className="font-medium">No employee ledger accounts match your filter</p>
              </div>
            ) : (
              <div className="rounded-xl border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                      <TableHead className="w-12 text-center text-xs font-semibold uppercase tracking-wider">
                        #
                      </TableHead>
                      <TableHead className="text-xs font-semibold uppercase tracking-wider">
                        Employee
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold uppercase tracking-wider">
                        Advances
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold uppercase tracking-wider">
                        Expenses
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold uppercase tracking-wider">
                        Net Balance
                      </TableHead>
                      <TableHead className="text-center text-xs font-semibold uppercase tracking-wider">
                        Status
                      </TableHead>
                      <TableHead className="text-right text-xs font-semibold uppercase tracking-wider pr-4">
                        Action
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredEmployees.map((emp, idx) => {
                      const isSettled = Math.abs(emp.balance) <= 0.01;
                      const owesCompany = emp.balance > 0.01;

                      return (
                        <TableRow key={emp.id} className="hover:bg-muted/30">
                          <TableCell className="text-center font-mono text-xs text-muted-foreground">
                            {idx + 1}
                          </TableCell>
                          <TableCell className="font-medium text-foreground">{emp.name}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-emerald-600 whitespace-nowrap">
                            ₹{emp.advance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-rose-600 whitespace-nowrap">
                            ₹{emp.expense.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </TableCell>
                          <TableCell
                            className={`text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                              isSettled
                                ? 'text-muted-foreground'
                                : owesCompany
                                ? 'text-emerald-600'
                                : 'text-rose-600'
                            }`}
                          >
                            ₹{emp.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </TableCell>
                          <TableCell className="text-center">
                            {isSettled ? (
                              <Badge
                                variant="secondary"
                                className="bg-emerald-500/10 text-emerald-700 text-[11px]"
                              >
                                <CheckCircle2 className="h-3 w-3 mr-1" /> Settled
                              </Badge>
                            ) : owesCompany ? (
                              <Badge
                                variant="outline"
                                className="border-amber-500/30 bg-amber-500/10 text-amber-700 text-[11px]"
                              >
                                Owes Company
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-rose-500/30 bg-rose-500/10 text-rose-700 text-[11px]"
                              >
                                Reimburse
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right pr-4">
                            {!isSettled ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() =>
                                  setSettleDialog({
                                    isOpen: true,
                                    empId: emp.id,
                                    name: emp.name,
                                    balance: emp.balance,
                                  })
                                }
                              >
                                <HandCoins className="w-3.5 h-3.5 mr-1.5" />
                                Settle
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground italic">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="bg-muted/50 font-semibold">
                      <TableCell colSpan={2} className="text-right uppercase text-xs tracking-wider">
                        Global Totals
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-emerald-600 whitespace-nowrap">
                        ₹{totalAdvances.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-rose-600 whitespace-nowrap">
                        ₹{totalExpenses.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums font-bold whitespace-nowrap">
                        ₹{totalOutstanding.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </TableCell>
                      <TableCell colSpan={2} />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
          </div>
        </div>

      {/* Manual Settlement Dialog */}
      <Dialog
        open={settleDialog.isOpen}
        onOpenChange={(open) => setSettleDialog((prev) => ({ ...prev, isOpen: open }))}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Manual Settlement</DialogTitle>
            <DialogDescription>
              Clear outstanding balance for <strong>{settleDialog.name}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="p-3 rounded-lg bg-muted/60 text-sm flex items-center justify-between">
              <span className="text-muted-foreground">
                {settleDialog.balance > 0 ? 'Refund from Employee:' : 'Reimbursement to Employee:'}
              </span>
              <span className="font-bold font-mono">
                ₹{Math.abs(settleDialog.balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="space-y-2">
              <Label htmlFor="settlement-desc">Settlement Note / Reference</Label>
              <Input
                id="settlement-desc"
                placeholder="e.g. Cash received / Bank transfer ref..."
                value={settlementDesc}
                onChange={(e) => setSettlementDesc(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSettleDialog((prev) => ({ ...prev, isOpen: false }))}
            >
              Cancel
            </Button>
            <Button onClick={handleManualSettlement}>Confirm Settlement</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
