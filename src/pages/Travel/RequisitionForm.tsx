import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { useNavigate, useParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { ArrowLeft, Calculator, MapPin, User } from 'lucide-react';

export default function RequisitionForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, role } = useAuth();
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(!!id);
  const [reqType, setReqType] = useState<'travel' | 'general'>('travel');
  const [resubmittingRejected, setResubmittingRejected] = useState(false);
  const [employeeDetails, setEmployeeDetails] = useState({ name: '', id: '', emp_id_string: '', designation: '', department: '', division: '' });

  const [formData, setFormData] = useState({
    travel_from: '',
    travel_to: '',
    purpose: '',
    duration: '',
    start_date: '',
    end_date: '',
    expense_transport: '',
    expense_local: '',
    expense_food: '',
    expense_driver: '',
    expense_accommodation: '',
    expense_misc: '',
    advance_required: '',
    remarks: ''
  });

  useEffect(() => {
    async function fetchEmployeeData() {
      if (!user) return;
      try {
        let currentEmpId = user.id;

        if (id) {
        // If editing, fetch the requisition first
        const { data: reqData, error: reqError } = await supabase
          .from('travel_requisitions')
          .select('*')
          .eq('id', id)
          .single();

        if (reqError) throw reqError;
        if (reqData) {
          currentEmpId = reqData.employee_id;
          setResubmittingRejected(reqData.director_status === 'Rejected');
          setFormData({
            travel_from: reqData.travel_from || '',
            travel_to: reqData.travel_to || '',
            purpose: reqData.purpose || '',
            duration: reqData.duration || '',
            start_date: reqData.start_date || '',
            end_date: reqData.end_date || '',
            expense_transport: String(reqData.expense_transport) || '',
            expense_local: String(reqData.expense_local) || '',
            expense_food: String(reqData.expense_food) || '',
            expense_driver: String(reqData.expense_driver) || '',
            expense_accommodation: String(reqData.expense_accommodation) || '',
            expense_misc: String(reqData.expense_misc) || '',
            advance_required: String(reqData.advance_required) || '',
            remarks: reqData.remarks || ''
          });
          setEmployeeDetails({
            name: '', // will fetch below
            id: reqData.employee_id,
            designation: reqData.designation || '',
            department: reqData.department || '',
            division: reqData.division_project || ''
          });
        }
        }

        // Fetch profile name
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', currentEmpId)
          .single();

        if (error) throw error;
        if (data) {
          setEmployeeDetails(prev => ({
            ...prev,
            name: data.full_name || '',
            id: currentEmpId,
            emp_id_string: data.employee_id || '',
            designation: data.designation || prev.designation
          }));
        }
      } catch (error: unknown) {
        console.error(error);
        toast.error(error instanceof Error ? error.message : 'Failed to load travel requisition details');
      } finally {
        setFetching(false);
      }
    }
    fetchEmployeeData();
  }, [user, id]);

  // Auto calculate duration when start_date or end_date changes
  useEffect(() => {
    if (formData.start_date && formData.end_date) {
      const start = new Date(formData.start_date);
      const end = new Date(formData.end_date);
      if (end >= start) {
        const diffTime = end.getTime() - start.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1; // Inclusive of start day
        const nights = diffDays - 1;
        let durationStr = `${diffDays} Day${diffDays > 1 ? 's' : ''}`;
        if (nights > 0) {
          durationStr += `, ${nights} Night${nights > 1 ? 's' : ''}`;
        }
        
        // Only override if the user hasn't heavily customized it or it's currently empty/matches a previous auto-calc format
        setFormData(prev => ({ ...prev, duration: durationStr }));
      }
    }
  }, [formData.start_date, formData.end_date]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleEmpChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setEmployeeDetails(prev => ({ ...prev, [name]: value }));
  };

  const handleEmpIdBlur = async () => {
    if (role !== 'Admin' || !employeeDetails.emp_id_string) return;
    
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, employee_id')
        .ilike('employee_id', employeeDetails.emp_id_string.trim())
        .limit(1)
        .maybeSingle();
        
      if (data) {
        setEmployeeDetails(prev => ({
          ...prev,
          name: data.full_name || prev.name,
          id: data.id
        }));
        toast.success(`Employee loaded successfully`);
      } else {
        toast.error(`Employee ID not found: ${error?.message || 'No data'}`);
      }
    } catch (err: unknown) {
      toast.error(`Error searching: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  const calculateTotal = () => {
    return (
      (Number(formData.expense_transport) || 0) + 
      (Number(formData.expense_local) || 0) + 
      (Number(formData.expense_food) || 0) + 
      (Number(formData.expense_driver) || 0) +
      (Number(formData.expense_accommodation) || 0) +
      (Number(formData.expense_misc) || 0)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    if (reqType === 'travel' && formData.end_date < formData.start_date) {
      toast.error('Expected return date must be on or after the departure date');
      return;
    }

    const expenseValues = [
      formData.expense_transport,
      formData.expense_local,
      formData.expense_food,
      formData.expense_driver,
      formData.expense_accommodation,
      formData.expense_misc,
      formData.advance_required
    ];
    if (expenseValues.some(value => value !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0))) {
      toast.error('Expense and advance amounts must be valid non-negative numbers');
      return;
    }
    
    setLoading(true);
    
    try {
      const payload = {
        employee_id: employeeDetails.id, // maintain original employee id
        department: employeeDetails.department,
        designation: employeeDetails.designation,
        division_project: employeeDetails.division,
        travel_from: reqType === 'general' ? 'Office' : formData.travel_from,
        travel_to: reqType === 'general' ? 'General / Official' : formData.travel_to,
        purpose: formData.purpose,
        duration: reqType === 'general' ? '1 Day' : formData.duration,
        start_date: formData.start_date,
        end_date: reqType === 'general' ? formData.start_date : formData.end_date,
        expense_transport: Number(formData.expense_transport) || 0,
        expense_local: Number(formData.expense_local) || 0,
        expense_food: Number(formData.expense_food) || 0,
        expense_driver: Number(formData.expense_driver) || 0,
        expense_accommodation: Number(formData.expense_accommodation) || 0,
        expense_misc: Number(formData.expense_misc) || 0,
        total_estimated: calculateTotal(),
        advance_required: Number(formData.advance_required) || 0,
        remarks: formData.remarks,
        ...(resubmittingRejected ? {
          ad_status: 'Pending',
          director_status: 'Pending'
        } : {})
      };

      if (id) {
        const { error } = await supabase.from('travel_requisitions').update(payload).eq('id', id);
        if (error) throw error;
        toast.success('Travel requisition updated successfully');
        navigate(role === 'Director' || role === 'Assistant Director' ? '/travel/approvals' : '/travel');
      } else {
        const { error } = await supabase.from('travel_requisitions').insert(payload);
        if (error) throw error;
        toast.success('Travel requisition submitted successfully');
        navigate('/travel');
      }
    } catch (error: unknown) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Failed to submit requisition');
    } finally {
      setLoading(false);
    }
  };

  const totalEstimated = calculateTotal();

  if (fetching) {
    return (
      <AppLayout>
        <div className="p-8 text-center text-muted-foreground animate-pulse">
          Loading requisition details...
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-in fade-in duration-300">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => navigate(-1)}
              className="shrink-0"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                {id ? 'Revise Travel Requisition' : 'New Travel Requisition'}
              </h1>
              <p className="text-sm text-muted-foreground">
                Fill in your trip details and estimated expenses for approval.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left Column: Main Form Sections */}
          <div className="lg:col-span-2 space-y-6">
            {/* Employee Details */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base">Employee Details</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="name" className="text-xs text-muted-foreground">
                    Employee Name
                  </Label>
                  <Input
                    id="name"
                    name="name"
                    value={employeeDetails.name}
                    onChange={handleEmpChange}
                    readOnly={role !== 'Admin'}
                    className={role !== 'Admin' ? 'bg-muted/50' : ''}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="emp_id_string" className="text-xs text-muted-foreground">
                    Employee ID
                  </Label>
                  <Input
                    id="emp_id_string"
                    name="emp_id_string"
                    value={employeeDetails.emp_id_string || ''}
                    onChange={handleEmpChange}
                    onBlur={handleEmpIdBlur}
                    readOnly={role !== 'Admin'}
                    className={role !== 'Admin' ? 'bg-muted/50 font-mono' : 'font-mono'}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="designation" className="text-xs text-muted-foreground">
                    Designation
                  </Label>
                  <Input
                    id="designation"
                    name="designation"
                    value={employeeDetails.designation}
                    onChange={handleEmpChange}
                    placeholder="e.g. Junior Engineer"
                    readOnly={role !== 'Admin'}
                    className={role !== 'Admin' ? 'bg-muted/50' : ''}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="department" className="text-xs text-muted-foreground">
                    Department
                  </Label>
                  <Input
                    id="department"
                    name="department"
                    value={employeeDetails.department}
                    onChange={handleEmpChange}
                    placeholder="e.g. Engineering"
                    readOnly={role !== 'Admin'}
                    className={role !== 'Admin' ? 'bg-muted/50' : ''}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="division" className="text-xs text-muted-foreground">
                    Division / Project Name
                  </Label>
                  <Input
                    id="division"
                    name="division"
                    value={employeeDetails.division}
                    onChange={handleEmpChange}
                    placeholder="e.g. Road Construction Project A"
                  />
                </div>
              </CardContent>
            </Card>

            {/* Trip & Schedule */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base">Trip & Schedule</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Requisition Type</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={reqType === 'travel' ? 'default' : 'outline'}
                      className="h-9 text-xs"
                      onClick={() => setReqType('travel')}
                    >
                      Travel Requisition
                    </Button>
                    <Button
                      type="button"
                      variant={reqType === 'general' ? 'default' : 'outline'}
                      className="h-9 text-xs"
                      onClick={() => setReqType('general')}
                    >
                      General / Official (Bonds, Fees)
                    </Button>
                  </div>
                </div>
                {reqType === 'travel' && (
                  <>
                <div className="space-y-1.5">
                  <Label htmlFor="travel_from">Travel From *</Label>
                  <Input
                    id="travel_from"
                    name="travel_from"
                    required
                    value={formData.travel_from}
                    onChange={handleChange}
                    placeholder="Origin City, State"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="travel_to">Travel To *</Label>
                  <Input
                    id="travel_to"
                    name="travel_to"
                    required
                    value={formData.travel_to}
                    onChange={handleChange}
                    placeholder="Destination City, State"
                  />
                </div>
                  </>
                )}
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="purpose">
                    {reqType === 'general' ? 'Purpose / Item *' : 'Travel Purpose *'}
                  </Label>
                  <Input
                    id="purpose"
                    name="purpose"
                    required
                    value={formData.purpose}
                    onChange={handleChange}
                    placeholder={
                      reqType === 'general'
                        ? 'e.g. Sign in Bonds (₹3,600), Official Fees'
                        : 'e.g. Site Inspection and Client Meeting'
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="start_date">
                    {reqType === 'general' ? 'Date Needed *' : 'Departure Date *'}
                  </Label>
                  <Input
                    type="date"
                    id="start_date"
                    name="start_date"
                    required
                    value={formData.start_date}
                    onChange={handleChange}
                  />
                </div>
                {reqType === 'travel' && (
                <div className="space-y-1.5">
                  <Label htmlFor="end_date">Expected Return Date *</Label>
                  <Input
                    type="date"
                    id="end_date"
                    name="end_date"
                    required
                    value={formData.end_date}
                    onChange={handleChange}
                  />
                </div>
                )}
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="duration">Duration (auto-calculated)</Label>
                  <Input
                    id="duration"
                    name="duration"
                    value={formData.duration}
                    onChange={handleChange}
                    placeholder="e.g. 3 Days, 2 Nights"
                  />
                </div>
              </CardContent>
            </Card>

            {/* Estimated Expenses */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base">Estimated Expenses</CardTitle>
                </div>
                <CardDescription>
                  Enter expected costs per category (leave blank if not applicable).
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  { id: 'expense_transport', label: 'Bus / Train' },
                  { id: 'expense_local', label: 'Local Conveyance' },
                  { id: 'expense_food', label: 'Food & Meals' },
                  { id: 'expense_driver', label: 'Driver Charge' },
                  { id: 'expense_accommodation', label: 'Accommodation' },
                  { id: 'expense_misc', label: 'Miscellaneous' },
                ].map((field) => (
                  <div key={field.id} className="space-y-1.5">
                    <Label htmlFor={field.id} className="text-xs font-medium">
                      {field.label}
                    </Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                        ₹
                      </span>
                      <Input
                        type="number"
                        id={field.id}
                        name={field.id}
                        min="0"
                        step="0.01"
                        value={formData[field.id as keyof typeof formData]}
                        onChange={handleChange}
                        placeholder="0.00"
                        className="pl-7"
                      />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Sticky Summary & Submit */}
          <div className="lg:sticky lg:top-6 space-y-6">
            <Card className="shadow-sm border-t-4 border-t-primary">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Estimate & Advance</CardTitle>
                <CardDescription>Review totals before submitting.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="p-4 rounded-xl bg-muted/60 space-y-1">
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Total Estimated Cost
                  </div>
                  <div className="text-2xl font-bold text-primary">
                    ₹{totalEstimated.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="advance_required" className="text-emerald-700 font-semibold">
                      Advance Required *
                    </Label>
                    {totalEstimated > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs text-primary"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            advance_required: String(totalEstimated),
                          }))
                        }
                      >
                        Match Total
                      </Button>
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-emerald-700 font-medium">
                      ₹
                    </span>
                    <Input
                      type="number"
                      id="advance_required"
                      name="advance_required"
                      required
                      min="0"
                      step="0.01"
                      value={formData.advance_required}
                      onChange={handleChange}
                      placeholder="0.00"
                      className="pl-7 border-emerald-500/40 focus-visible:ring-emerald-500 font-semibold"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="remarks">Additional Remarks</Label>
                  <Textarea
                    id="remarks"
                    name="remarks"
                    rows={3}
                    value={formData.remarks}
                    onChange={handleChange}
                    placeholder="Any specific requirements or notes..."
                  />
                </div>

                <div className="flex flex-col gap-2 pt-2">
                  <Button type="submit" disabled={loading} className="w-full shadow-sm">
                    {loading
                      ? id
                        ? 'Updating...'
                        : 'Submitting...'
                      : id
                      ? 'Save & Resubmit'
                      : 'Submit Requisition'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate(-1)}
                    className="w-full"
                  >
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </form>
      </div>
    </AppLayout>
  );
}
