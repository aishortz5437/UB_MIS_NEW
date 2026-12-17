import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { ArrowLeft, BedDouble, Calculator, Lock, MapPin, Plus, Printer, Trash2, Utensils } from 'lucide-react';
import { TravelRequisitionFields } from '../requisition/forms/TravelRequisitionFields';
import { DispatchRequisitionFields, RequisitionItemRow } from '../requisition/forms/DispatchRequisitionFields';
import { ItemsRequisitionFields } from '../requisition/forms/ItemsRequisitionFields';
import { ModeOfTransportCard } from '../requisition/forms/ModeOfTransportCard';
import {
  TransportLeg,
  emptyLeg,
  getFuelPrice,
  legAmount,
  legBucket,
  summarizeLegs,
  parseTransportLegsFromSummary,
} from '@/lib/travelConfig';
import {
  REQUISITION_TYPES,
  RequisitionTypeKey,
  formatRequisitionPurpose,
  parseRequisitionPurpose,
  formatParentTag,
  parseParentTag,
} from '@/lib/requisitionTypes';

const ACCOMMODATION_NIGHTLY_CAP = 750;
const FOOD_DAILY_CAP = 350;

export default function RequisitionForm() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const parentId = searchParams.get('parent');
  const navigate = useNavigate();
  const { user, role } = useAuth();
  const hasAccommodationCap = role === 'Junior Engineer' || role === 'Co-ordinator';
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(!!id);
  const [resubmittingRejected, setResubmittingRejected] = useState(false);
  const [loadedParentId, setLoadedParentId] = useState<string | null>(null);
  const effectiveParentId = parentId || loadedParentId;
  const [reqType, setReqType] = useState<RequisitionTypeKey>('General');
  const [customTypeName, setCustomTypeName] = useState('');
  const [additionalTime, setAdditionalTime] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [transportLegs, setTransportLegs] = useState<TransportLeg[]>([emptyLeg()]);
  const [fuelPrice, setFuelPriceState] = useState<number>(() => getFuelPrice());
  const canEditRates = role === 'Admin' || role === 'Director' || role === 'Assistant Director';
  type ItemRow = {
    description: string;
    qty: string;
    location: string;
    amount: string;
    remarks: string;
  };
  const emptyRow = (): ItemRow => ({
    description: '',
    qty: '',
    location: '',
    amount: '',
    remarks: '',
  });
  const [itemsByType, setItemsByType] = useState<Partial<Record<RequisitionTypeKey, ItemRow[]>>>({});
  const items = itemsByType[reqType] ?? [emptyRow()];
  const setItems = (updater: (prev: ItemRow[]) => ItemRow[]) => {
    setItemsByType((prev) => ({
      ...prev,
      [reqType]: updater(prev[reqType] ?? [emptyRow()]),
    }));
  };
  const [employeeDetails, setEmployeeDetails] = useState({ name: '', id: '', emp_id_string: '', designation: '', department: '', division: '' });
  const [previousBalance, setPreviousBalance] = useState<number>(0);
  const [stayType, setStayType] = useState<'Hotel' | 'Govt Guest House' | 'Custom'>('Hotel');
  const [customStayName, setCustomStayName] = useState<string>('');
  const [stayNights, setStayNights] = useState<string>('0');
  const [stayRooms, setStayRooms] = useState<string>('1');
  const [stayRatePerNight, setStayRatePerNight] = useState<string>(() =>
    hasAccommodationCap ? String(ACCOMMODATION_NIGHTLY_CAP) : ''
  );
  const [foodDays, setFoodDays] = useState<string>('1');
  const [foodRatePerDay, setFoodRatePerDay] = useState<string>(() =>
    hasAccommodationCap ? String(FOOD_DAILY_CAP) : ''
  );

  const loadPreviousBalance = async (empId: string, excludeReqId?: string) => {
    const [ledgerRes, reqsRes, expRes] = await Promise.all([
      supabase
        .from('ledger_transactions')
        .select('transaction_type, amount, requisition_id')
        .eq('employee_id', empId),
      supabase
        .from('travel_requisitions')
        .select('id, advance_required, director_status')
        .eq('employee_id', empId)
        .eq('director_status', 'Approved'),
      supabase
        .from('travel_expenses')
        .select('requisition_id, amount')
        .eq('employee_id', empId),
    ]);

    const ledgerRows = ledgerRes.data || [];
    const approvedReqs = (reqsRes.data || []).filter((r) => !excludeReqId || r.id !== excludeReqId);
    const expenseRows = expRes.data || [];

    const ledgerAdvByReq = new Map<string, number>();
    const ledgerExpByReq = new Map<string, number>();
    let totalAdv = 0;
    let totalExp = 0;

    for (const tx of ledgerRows) {
      if (excludeReqId && tx.requisition_id === excludeReqId) continue;
      if (!tx.requisition_id) {
        if (tx.transaction_type === 'Advance') totalAdv += Number(tx.amount) || 0;
        else if (tx.transaction_type === 'Expense') totalExp += Math.abs(Number(tx.amount) || 0);
      } else if (tx.transaction_type === 'Advance') {
        ledgerAdvByReq.set(
          tx.requisition_id,
          (ledgerAdvByReq.get(tx.requisition_id) || 0) + (Number(tx.amount) || 0)
        );
      } else if (tx.transaction_type === 'Expense') {
        ledgerExpByReq.set(
          tx.requisition_id,
          (ledgerExpByReq.get(tx.requisition_id) || 0) + Math.abs(Number(tx.amount) || 0)
        );
      }
    }

    const expensesByReq = new Map<string, number>();
    for (const exp of expenseRows) {
      expensesByReq.set(
        exp.requisition_id,
        (expensesByReq.get(exp.requisition_id) || 0) + (Number(exp.amount) || 0)
      );
    }

    const approvedIds = new Set<string>();
    for (const req of approvedReqs) {
      approvedIds.add(req.id);
      totalAdv += ledgerAdvByReq.has(req.id)
        ? ledgerAdvByReq.get(req.id)!
        : Number(req.advance_required) || 0;
      totalExp += ledgerExpByReq.has(req.id)
        ? ledgerExpByReq.get(req.id)!
        : expensesByReq.get(req.id) || 0;
    }

    // Include any ledger entries linked to requisitions not in approvedReqs
    for (const [reqId, amt] of ledgerAdvByReq) {
      if (!approvedIds.has(reqId)) totalAdv += amt;
    }
    for (const [reqId, amt] of ledgerExpByReq) {
      if (!approvedIds.has(reqId)) totalExp += amt;
    }

    setPreviousBalance(Math.round((totalAdv - totalExp) * 100) / 100);
  };

  useEffect(() => {
    if (!hasAccommodationCap) return;
    setStayRatePerNight(String(ACCOMMODATION_NIGHTLY_CAP));
    setFoodRatePerDay(String(FOOD_DAILY_CAP));
    if (!id) {
      const foodTotal = (Number(foodDays) || 0) * FOOD_DAILY_CAP;
      const accTotal =
        stayType === 'Hotel'
          ? (Number(stayNights) || 0) * (Number(stayRooms) || 1) * ACCOMMODATION_NIGHTLY_CAP
          : 0;
      setFormData((prev) => ({
        ...prev,
        expense_food: foodTotal > 0 ? String(foodTotal) : '',
        ...(stayType === 'Hotel'
          ? { expense_accommodation: accTotal > 0 ? String(accTotal) : '' }
          : {}),
      }));
    }
  }, [hasAccommodationCap]);

  const [formData, setFormData] = useState({
    travel_from: 'Office',
    travel_to: id || parentId ? '' : 'UB Office',
    purpose: id || parentId ? '' : 'General Office Requisition',
    duration: '',
    start_date: id || parentId ? '' : new Date().toISOString().split('T')[0],
    end_date: id || parentId ? '' : new Date().toISOString().split('T')[0],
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
          const parsed = parseRequisitionPurpose(reqData.purpose);
          setReqType(parsed.type);
          if (parsed.customTypeName) setCustomTypeName(parsed.customTypeName);

          const { parentId: parsedParentId, cleanRemarks } = parseParentTag(reqData.remarks);
          if (parsedParentId) setLoadedParentId(parsedParentId);
          let cleanDuration = reqData.duration || '';
          const timeMatch = cleanDuration.match(/\s*\(([^)→]+?)\s*→\s*([^)]+?)\)\s*$/);
          if (timeMatch) {
            setStartTime(timeMatch[1].trim() === '—' ? '' : timeMatch[1].trim());
            setEndTime(timeMatch[2].trim() === '—' ? '' : timeMatch[2].trim());
            cleanDuration = cleanDuration.replace(timeMatch[0], '').trim();
          } else if (/^Time:\s*/i.test(cleanDuration)) {
            setAdditionalTime(cleanDuration.replace(/^Time:\s*/i, '').trim());
          }

          let finalRemarks = cleanRemarks;
          if (parsed.type === 'Travel') {
            const { legs, note } = parseTransportLegsFromSummary(cleanRemarks);
            if (legs.length > 0) setTransportLegs(legs);
            finalRemarks = note;
          } else if (cleanRemarks) {
            const parts = cleanRemarks.split(/\s*\|\s*/).filter(Boolean);
            const parsedItems: ItemRow[] = [];
            const notes: string[] = [];
            for (const part of parts) {
              if (/^Note:\s*/i.test(part)) {
                notes.push(part.replace(/^Note:\s*/i, '').trim());
                continue;
              }
              const m = part.match(
                /^\d+\.\s+(.+?)(?:\s+\(([^)]+)\))?(?:\s+@\s+(.+?))?\s+-\s+₹([\d.]+)(?:\s+\[([^\]]+)\])?$/
              );
              if (m) {
                parsedItems.push({
                  description: m[1].trim(),
                  qty: m[2]?.trim() || '',
                  location: m[3]?.trim() || '',
                  amount: m[4] || '',
                  remarks: m[5]?.trim() || '',
                });
              } else {
                notes.push(part);
              }
            }
            if (parsedItems.length > 0) {
              setItemsByType((prev) => ({ ...prev, [parsed.type]: parsedItems }));
              finalRemarks = notes.join(' | ');
            }
          }

          // Prefill food & accommodation calculators from saved dates and amounts
          if (reqData.start_date && reqData.end_date) {
            const sDate = new Date(reqData.start_date);
            const eDate = new Date(reqData.end_date);
            if (eDate >= sDate) {
              const days = Math.max(1, Math.ceil((eDate.getTime() - sDate.getTime()) / (1000 * 60 * 60 * 24)) + 1);
              const nights = Math.max(0, days - 1);
              setFoodDays(String(days));
              setStayNights(String(nights));
              if (!hasAccommodationCap && Number(reqData.expense_food) > 0) {
                setFoodRatePerDay(String(Math.round((Number(reqData.expense_food) / days) * 100) / 100));
              }
              if (Number(reqData.expense_accommodation) > 0) {
                setStayType('Hotel');
                if (!hasAccommodationCap) {
                  setStayRatePerNight(
                    String(Math.round((Number(reqData.expense_accommodation) / Math.max(1, nights || 1)) * 100) / 100)
                  );
                }
              } else if (parsed.type === 'Travel' && nights > 0) {
                setStayType('Govt Guest House');
              }
            }
          }

          setFormData({
            travel_from: reqData.travel_from || '',
            travel_to: reqData.travel_to || '',
            purpose: parsed.cleanPurpose,
            duration: cleanDuration,
            start_date: reqData.start_date || '',
            end_date: reqData.end_date || '',
            expense_transport: reqData.expense_transport ? String(reqData.expense_transport) : '',
            expense_local: reqData.expense_local ? String(reqData.expense_local) : '',
            expense_food: reqData.expense_food ? String(reqData.expense_food) : '',
            expense_driver: reqData.expense_driver ? String(reqData.expense_driver) : '',
            expense_accommodation: reqData.expense_accommodation ? String(reqData.expense_accommodation) : '',
            expense_misc: reqData.expense_misc ? String(reqData.expense_misc) : '',
            advance_required: reqData.advance_required ? String(reqData.advance_required) : '',
            remarks: finalRemarks
          });
          setEmployeeDetails({
            name: '', // will fetch below
            id: reqData.employee_id,
            designation: reqData.designation || '',
            department: reqData.department || '',
            division: reqData.division_project || ''
          });
        }
        } else if (parentId) {
          const { data: parentData } = await supabase
            .from('travel_requisitions')
            .select('*')
            .eq('id', parentId)
            .maybeSingle();

          if (parentData) {
            const parsed = parseRequisitionPurpose(parentData.purpose);
            setReqType(parsed.type);
            setFormData((prev) => ({
              ...prev,
              travel_from: parentData.travel_from || 'Office',
              travel_to: '',
              purpose: '',
              duration: '',
              start_date: new Date().toISOString().split('T')[0],
              end_date: new Date().toISOString().split('T')[0],
              remarks: 'Additional / urgent requisition for approved trip',
            }));
            setEmployeeDetails((prev) => ({
              ...prev,
              division: parentData.division_project || prev.division,
            }));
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

        await loadPreviousBalance(currentEmpId, id);
      } catch (error: unknown) {
        console.error(error);
        toast.error(error instanceof Error ? error.message : 'Failed to load travel requisition details');
      } finally {
        setFetching(false);
      }
    }
    fetchEmployeeData();
  }, [user, id]);

  // Auto-sync Mode of Transport legs into Bus/Train and Local Conveyance
  useEffect(() => {
    if (reqType !== 'Travel') return;
    if (!transportLegs.some((l) => legAmount(l, fuelPrice) > 0 || (l.mode === 'Car' && Number(l.driverCharge) > 0))) return;

    const transportSum = transportLegs
      .filter((l) => legBucket(l) === 'transport')
      .reduce((s, l) => s + legAmount(l, fuelPrice), 0);
    const localSum = transportLegs
      .filter((l) => legBucket(l) === 'local')
      .reduce((s, l) => s + legAmount(l, fuelPrice), 0);
    const driverSum = transportLegs
      .filter((l) => l.mode === 'Car')
      .reduce((s, l) => s + (Number(l.driverCharge) || 0), 0);

    setFormData((prev) => ({
      ...prev,
      expense_transport: transportSum > 0 ? String(Math.round(transportSum * 100) / 100) : '',
      expense_local: localSum > 0 ? String(Math.round(localSum * 100) / 100) : '',
      expense_driver: driverSum > 0 ? String(Math.round(driverSum * 100) / 100) : '',
    }));
  }, [transportLegs, fuelPrice, reqType]);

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
        const nextNights = String(Math.max(0, nights));
        setStayNights(nextNights);
        const nextDays = String(Math.max(1, diffDays));
        setFoodDays(nextDays);
        setFormData(prev => {
          const patch: Partial<typeof prev> = {};
          if (stayType === 'Hotel' && Number(stayRatePerNight) > 0) {
            const accTotal = Math.max(0, nights) * (Number(stayRooms) || 1) * (Number(stayRatePerNight) || 0);
            patch.expense_accommodation = accTotal > 0 ? String(Math.round(accTotal * 100) / 100) : '';
          }
          if (Number(foodRatePerDay) > 0) {
            const foodTotal = Math.max(1, diffDays) * (Number(foodRatePerDay) || 0);
            patch.expense_food = foodTotal > 0 ? String(Math.round(foodTotal * 100) / 100) : '';
          }
          return Object.keys(patch).length > 0 ? { ...prev, ...patch } : prev;
        });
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
        await loadPreviousBalance(data.id, id);
        toast.success(`Employee loaded successfully`);
      } else {
        toast.error(`Employee ID not found: ${error?.message || 'No data'}`);
      }
    } catch (err: unknown) {
      toast.error(`Error searching: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  const itemsSubtotal = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const itemsGrandTotal = itemsSubtotal;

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

    if (reqType === 'Travel' && formData.end_date < formData.start_date) {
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
        travel_from: formData.travel_from || (reqType === 'Travel' ? '' : 'Office'),
        travel_to: formData.travel_to || (reqType === 'Travel' ? '' : 'Site / Vendor'),
        purpose: formatRequisitionPurpose(
          reqType,
          formData.purpose ||
            (reqType !== 'Travel'
              ? items.find((i) => i.description.trim())?.description || reqType
              : ''),
          customTypeName
        ),
        duration: (() => {
          const baseDuration = formData.duration || (reqType === 'Travel' ? '' : '1 Day');
          if (reqType === 'Travel' && (startTime || endTime)) {
            const timeTag = `(${startTime || '—'} → ${endTime || '—'})`;
            return baseDuration ? `${baseDuration} ${timeTag}` : timeTag;
          }
          return baseDuration;
        })(),
        start_date: formData.start_date,
        end_date: formData.end_date || formData.start_date,
        expense_transport: Number(formData.expense_transport) || 0,
        expense_local: Number(formData.expense_local) || 0,
        expense_food: Number(formData.expense_food) || 0,
        expense_driver: Number(formData.expense_driver) || 0,
        expense_accommodation: Number(formData.expense_accommodation) || 0,
        expense_misc: Number(formData.expense_misc) || 0,
        total_estimated:
          reqType !== 'Travel'
            ? itemsGrandTotal || Number(formData.advance_required) || 0
            : calculateTotal(),
        advance_required: Number(formData.advance_required) || 0,
        remarks: formatParentTag(
          effectiveParentId,
          reqType !== 'Travel' && items.some((i) => i.description.trim())
            ? `${items
                .filter((i) => i.description.trim())
                .map(
                  (i, idx) =>
                    `${idx + 1}. ${i.description}${i.qty ? ` (${i.qty})` : ''}${
                      i.location ? ` @ ${i.location}` : ''
                    } - ₹${Number(i.amount) || 0}${i.remarks ? ` [${i.remarks}]` : ''}`
                )
                .join(' | ')}${formData.remarks ? ` | Note: ${formData.remarks}` : ''}`
            : reqType === 'Travel' && summarizeLegs(transportLegs, fuelPrice)
            ? `${summarizeLegs(transportLegs, fuelPrice)}${
                formData.remarks ? ` | Note: ${formData.remarks}` : ''
              }`
            : formData.remarks
        ),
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
      {/* Printable Formal Requisition Sheet (like Quotation) */}
      <div className="hidden print:block p-8 max-w-4xl mx-auto text-black bg-white space-y-6">
        <div className="text-center border-b-2 border-black pb-3 space-y-1">
          <h1 className="text-2xl font-bold tracking-wide uppercase">URBANBUILD</h1>
          <h2 className="text-base font-semibold uppercase tracking-wider">
            {reqType === 'Custom' && customTypeName.trim()
              ? `${customTypeName.trim()} Requisition Form`
              : `${reqType} Requisition Form`}
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-y-2 gap-x-8 text-sm border-b pb-4">
          <div>
            <span className="font-semibold">Requested By:</span>{' '}
            {employeeDetails.name || '—'}
          </div>
          <div>
            <span className="font-semibold">Date:</span>{' '}
            {formData.start_date || new Date().toISOString().split('T')[0]}
          </div>
          <div>
            <span className="font-semibold">Designation:</span>{' '}
            {employeeDetails.designation || '—'}
          </div>
          <div>
            <span className="font-semibold">Department:</span>{' '}
            {employeeDetails.department || '—'}
          </div>
          <div className="col-span-2">
            <span className="font-semibold">Purpose / Subject:</span>{' '}
            {formData.purpose || '—'}
          </div>
          {formData.travel_to && (
            <div className="col-span-2">
              <span className="font-semibold">Location / Destination:</span>{' '}
              {reqType === 'Travel' && formData.travel_from
                ? `${formData.travel_from} → ${formData.travel_to}`
                : formData.travel_to}
            </div>
          )}
        </div>

        {reqType !== 'Travel' ? (
          <div>
            <h3 className="text-sm font-bold uppercase mb-2">
              {reqType === 'Dispatch' ? 'Dispatches / Parcels' : 'Items Required'}
            </h3>
            <table className="w-full text-sm border-collapse border border-black">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-black px-2 py-1.5 text-center w-12">S.No</th>
                  <th className="border border-black px-2 py-1.5 text-left">
                    {reqType === 'Dispatch' ? 'Parcel / Document' : 'Item Description'}
                  </th>
                  <th className="border border-black px-2 py-1.5 text-left w-28">
                    {reqType === 'Dispatch' ? 'Qty / Weight' : 'Req. Qty'}
                  </th>
                  {reqType === 'Dispatch' && (
                    <th className="border border-black px-2 py-1.5 text-left w-28">Location</th>
                  )}
                  <th className="border border-black px-2 py-1.5 text-right w-28">Amount (₹)</th>
                  <th className="border border-black px-2 py-1.5 text-left">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row, idx) => (
                  <tr key={idx}>
                    <td className="border border-black px-2 py-1.5 text-center">{idx + 1}</td>
                    <td className="border border-black px-2 py-1.5">{row.description || '—'}</td>
                    <td className="border border-black px-2 py-1.5">{row.qty || '—'}</td>
                    {reqType === 'Dispatch' && (
                      <td className="border border-black px-2 py-1.5">{row.location || '—'}</td>
                    )}
                    <td className="border border-black px-2 py-1.5 text-right">
                      ₹{(Number(row.amount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="border border-black px-2 py-1.5">{row.remarks || ''}</td>
                  </tr>
                ))}
                <tr className="font-bold bg-gray-50">
                  <td
                    colSpan={reqType === 'Dispatch' ? 4 : 3}
                    className="border border-black px-2 py-1.5 text-right"
                  >
                    Grand Total
                  </td>
                  <td className="border border-black px-2 py-1.5 text-right">
                    ₹{itemsGrandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="border border-black px-2 py-1.5" />
                </tr>
              </tbody>
            </table>
          </div>
        ) : reqType === 'Travel' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-4 text-sm border border-black p-2.5">
              <div>
                <span className="font-semibold">Departure:</span>{' '}
                {formData.start_date || '—'}
                {startTime ? ` · ${startTime}` : ''}
              </div>
              <div>
                <span className="font-semibold">Return:</span>{' '}
                {formData.end_date || '—'}
                {endTime ? ` · ${endTime}` : ''}
              </div>
              <div>
                <span className="font-semibold">Duration:</span> {formData.duration || '—'}
              </div>
            </div>

            {transportLegs.some((l) => legAmount(l, fuelPrice) > 0 || l.from || l.to) && (
              <div>
                <h3 className="text-sm font-bold uppercase mb-2">Mode of Transport</h3>
                <table className="w-full text-sm border-collapse border border-black">
                  <thead>
                    <tr className="bg-gray-100">
                      <th className="border border-black px-2 py-1.5 text-center w-12">Leg</th>
                      <th className="border border-black px-2 py-1.5 text-left">Mode</th>
                      <th className="border border-black px-2 py-1.5 text-left">Route</th>
                      <th className="border border-black px-2 py-1.5 text-left">Details</th>
                      <th className="border border-black px-2 py-1.5 text-right w-28">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transportLegs
                      .filter((l) => legAmount(l, fuelPrice) > 0 || l.from || l.to)
                      .map((l, idx) => {
                        const isOwn = l.ownVehicle && (l.mode === 'Bike' || l.mode === 'Car');
                        const km = (Number(l.distanceKm) || 0) * (l.roundTrip ? 2 : 1);
                        return (
                          <tr key={idx}>
                            <td className="border border-black px-2 py-1.5 text-center">{idx + 1}</td>
                            <td className="border border-black px-2 py-1.5">
                              {l.mode === 'Custom' ? l.customMode || 'Custom' : l.mode}
                            </td>
                            <td className="border border-black px-2 py-1.5">
                              {l.from || '—'} → {l.to || '—'}
                            </td>
                            <td className="border border-black px-2 py-1.5">
                              {isOwn ? `Own vehicle (${km} km @ ₹${fuelPrice}/L)` : 'Ticket / Fare'}
                            </td>
                            <td className="border border-black px-2 py-1.5 text-right">
                              ₹{legAmount(l, fuelPrice).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}

            {Number(formData.expense_driver) > 0 && (
              <div className="border border-black p-2.5 text-sm flex justify-between items-center">
                <span className="font-semibold">Driver Charge:</span>
                <span className="font-bold">
                  ₹{Number(formData.expense_driver).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
            )}

            {Number(formData.expense_food) > 0 && (
              <div className="border border-black p-2.5 text-sm flex justify-between items-center">
                <span className="font-semibold">
                  Food Expenses
                  {Number(foodRatePerDay) > 0
                    ? ` (${Number(foodDays) || 1} Day(s) @ ₹${Number(foodRatePerDay).toLocaleString('en-IN')})`
                    : ''}
                  :
                </span>
                <span className="font-bold">
                  ₹{Number(formData.expense_food).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
            )}

            {(stayType === 'Govt Guest House' || Number(formData.expense_accommodation) > 0) && (
              <div className="border border-black p-2.5 text-sm flex justify-between items-center">
                <span className="font-semibold">
                  Accommodation ({stayType === 'Custom' ? customStayName.trim() || 'Custom' : stayType}
                  {stayType === 'Hotel' && Number(stayRatePerNight) > 0
                    ? ` · ${Number(stayNights) || 0} Night(s) × ${Number(stayRooms) || 1} Room(s) @ ₹${Number(stayRatePerNight).toLocaleString('en-IN')}`
                    : ''}
                  ):
                </span>
                <span className="font-bold">
                  ₹{(stayType === 'Govt Guest House' ? 0 : Number(formData.expense_accommodation) || 0).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
            )}

            <div className="border border-black p-2.5 text-sm flex justify-between items-center font-bold">
              <span>Advance Required:</span>
              <span>
                ₹{(Number(formData.advance_required) || 0).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                })}
              </span>
            </div>

            <div className="border border-black p-2.5 text-sm flex justify-between items-center">
              <span className="font-semibold">Previous Balance / Outstanding:</span>
              <span className="font-bold">
                ₹{Math.abs(previousBalance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}{' '}
                <span className="font-normal text-xs">
                  ({previousBalance > 0 ? 'Advance Outstanding' : previousBalance < 0 ? 'Reimbursement Due' : 'Nil'})
                </span>
              </span>
            </div>

            {formData.remarks && (
              <div className="border border-black p-2.5 text-sm">
                <span className="font-semibold">Remarks:</span> {formData.remarks}
              </div>
            )}
          </div>
        ) : (
          <div className="border border-black p-3 text-sm space-y-1">
            <div className="flex justify-between">
              <span className="font-semibold">Amount / Advance Required:</span>
              <span className="font-bold">
                ₹{(Number(formData.advance_required) || 0).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold">Previous Balance / Outstanding:</span>
              <span className="font-bold">
                ₹{Math.abs(previousBalance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}{' '}
                <span className="font-normal text-xs">
                  ({previousBalance > 0 ? 'Advance Outstanding' : previousBalance < 0 ? 'Reimbursement Due' : 'Nil'})
                </span>
              </span>
            </div>
            {formData.remarks && (
              <div>
                <span className="font-semibold">Remarks:</span> {formData.remarks}
              </div>
            )}
          </div>
        )}

        <div className="pt-8 grid grid-cols-3 gap-8 text-sm">
          <div className="space-y-8">
            <div className="font-semibold">Requested By:</div>
            <div className="border-t border-black pt-1 text-xs">
              {employeeDetails.name || 'Signature'}
            </div>
          </div>
          <div className="space-y-8">
            <div className="font-semibold">Checked By :-</div>
            <div className="border-t border-black pt-1 text-xs">&nbsp;</div>
          </div>
          <div className="space-y-8">
            <div className="font-semibold">Approved By:</div>
            <div className="border-t border-black pt-1 text-xs">&nbsp;</div>
          </div>
        </div>
      </div>

      <div className="print:hidden w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-in fade-in duration-300">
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
                {id
                  ? 'Revise Requisition'
                  : parentId
                  ? 'Raise Additional Requisition'
                  : 'New Requisition'}
              </h1>
              <p className="text-sm text-muted-foreground">
                {parentId
                  ? 'Pre-filled from your approved trip. Enter the urgent/additional expense details.'
                  : 'Select a requisition type, fill in the details, and submit for approval.'}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="print:hidden gap-1.5 shrink-0"
          >
            <Printer className="h-4 w-4" />
            Print
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Full-Width Single-Line Requisition Type Selector */}
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Requisition Type</CardTitle>
              <CardDescription>Choose the category that best matches your request.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                {REQUISITION_TYPES.map((t) => {
                  const Icon = t.icon;
                  const active = reqType === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => {
                        setReqType(t.key);
                        const defaultPurposes: Partial<Record<RequisitionTypeKey, string>> = {
                          'House Keeping': 'Housekeeping & Cleaning Supplies',
                          Pantry: 'Pantry Stock & Refreshments',
                          Stationary: 'Office Stationery Supplies',
                          'Office Expense': 'Office Expense & Supplies',
                          Dispatch: 'Document / Parcel Dispatch',
                          General: 'General Office Requisition',
                        };
                        if (t.key === 'Travel') {
                          setFormData((prev) => ({
                            ...prev,
                            purpose: Object.values(defaultPurposes).includes(prev.purpose)
                              ? ''
                              : prev.purpose,
                            travel_from: prev.travel_from === 'Office' ? '' : prev.travel_from,
                            travel_to:
                              prev.travel_to === 'UB Office' || prev.travel_to === 'Site'
                                ? ''
                                : prev.travel_to,
                          }));
                        } else {
                          const today = new Date().toISOString().split('T')[0];
                          setFormData((prev) => {
                            const isAutoOrEmpty =
                              !prev.purpose ||
                              Object.values(defaultPurposes).includes(prev.purpose);
                            return {
                              ...prev,
                              purpose: isAutoOrEmpty
                                ? defaultPurposes[t.key] || ''
                                : prev.purpose,
                              travel_from: prev.travel_from || 'Office',
                              travel_to: prev.travel_to || 'UB Office',
                              start_date: prev.start_date || today,
                              end_date: prev.end_date || today,
                            };
                          });
                        }
                      }}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center transition-all ${
                        active
                          ? 'border-primary bg-primary/5 ring-2 ring-primary/20 font-semibold text-primary'
                          : 'border-border hover:bg-muted/50 text-muted-foreground'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="text-[11px] leading-tight whitespace-nowrap">{t.label}</span>
                    </button>
                  );
                })}
              </div>
              {reqType === 'Custom' && (
                <div className="space-y-1.5 pt-1">
                  <Label htmlFor="custom_type_name">Custom Type Name *</Label>
                  <Input
                    id="custom_type_name"
                    required
                    value={customTypeName}
                    onChange={(e) => setCustomTypeName(e.target.value)}
                    placeholder="e.g. Client Hospitality, Office Event, Urgent Courier"
                  />
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left Column: Main Form Sections */}
          <div className="lg:col-span-2 space-y-6">
            {reqType === 'Travel' ? (
              <>
            {/* Trip & Schedule */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base">Trip & Schedule</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                    {reqType === 'general' ? 'Date Needed *' : 'Departure Date & Time *'}
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      id="start_date"
                      name="start_date"
                      required
                      value={formData.start_date}
                      onChange={handleChange}
                    />
                    <Input
                      type="time"
                      id="start_time"
                      aria-label="Departure Time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="end_date">Expected Return Date &amp; Time *</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      id="end_date"
                      name="end_date"
                      required
                      value={formData.end_date}
                      onChange={handleChange}
                    />
                    <Input
                      type="time"
                      id="end_time"
                      aria-label="Return Time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                    />
                  </div>
                </div>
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

            <ModeOfTransportCard
              legs={transportLegs}
              onChange={setTransportLegs}
              fuelPrice={fuelPrice}
              onFuelPriceChange={setFuelPriceState}
              canEditRates={canEditRates}
            />

            {/* Food Expenses */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <Utensils className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base">Food Expenses</CardTitle>
                </div>
                <CardDescription>
                  {hasAccommodationCap
                    ? `Capped at ₹${FOOD_DAILY_CAP}/day for your role (Days × Rate). Leave blank if not applicable.`
                    : 'Enter trip days and daily meal allowance (Days × Rate). Leave blank if not applicable.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end max-w-md">
                  <div className="space-y-1.5">
                    <Label htmlFor="food_days" className="text-xs font-medium">
                      Days (auto)
                    </Label>
                    <Input
                      id="food_days"
                      type="number"
                      min="0"
                      value={foodDays}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFoodDays(val);
                        const total = (Number(val) || 0) * (Number(foodRatePerDay) || 0);
                        setFormData((prev) => ({
                          ...prev,
                          expense_food:
                            total > 0 ? String(Math.round(total * 100) / 100) : '',
                        }));
                      }}
                      placeholder="1"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="food_rate" className="text-xs font-medium flex items-center gap-1">
                      {hasAccommodationCap ? (
                        <>
                          <Lock className="h-3 w-3 text-muted-foreground" />
                          Rate per Day (₹{FOOD_DAILY_CAP} fixed)
                        </>
                      ) : (
                        'Rate per Day (₹)'
                      )}
                    </Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                        ₹
                      </span>
                      <Input
                        id="food_rate"
                        type="number"
                        min="0"
                        max={hasAccommodationCap ? FOOD_DAILY_CAP : undefined}
                        step="0.01"
                        disabled={hasAccommodationCap}
                        value={foodRatePerDay}
                        onChange={(e) => {
                          if (hasAccommodationCap) return;
                          const val = e.target.value;
                          setFoodRatePerDay(val);
                          const total = (Number(foodDays) || 0) * (Number(val) || 0);
                          setFormData((prev) => ({
                            ...prev,
                            expense_food:
                              total > 0 ? String(Math.round(total * 100) / 100) : '',
                          }));
                        }}
                        placeholder="0.00"
                        className={`pl-7 h-9 text-xs ${hasAccommodationCap ? 'bg-muted/60 cursor-not-allowed font-semibold' : ''}`}
                      />
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-xs">
                  <span className="text-muted-foreground">
                    {Number(foodDays) || 0} Day(s) × ₹{(Number(foodRatePerDay) || 0).toLocaleString('en-IN')}
                  </span>
                  <span className="font-bold text-primary">
                    Food Total: ₹
                    {(Number(formData.expense_food) || 0).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                    })}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Accommodation */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <BedDouble className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base">Accommodation</CardTitle>
                </div>
                <CardDescription>
                  Select stay type. Govt Guest House costs ₹0;{' '}
                  {hasAccommodationCap
                    ? `Hotel is capped at ₹${ACCOMMODATION_NIGHTLY_CAP}/night (Nights × Rooms × Rate).`
                    : 'Hotel auto-calculates Nights × Rooms × Rate.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Stay Type</Label>
                    <Select
                      value={stayType}
                      onValueChange={(val: 'Hotel' | 'Govt Guest House' | 'Custom') => {
                        setStayType(val);
                        if (val === 'Govt Guest House') {
                          setFormData((prev) => ({ ...prev, expense_accommodation: '0' }));
                        } else if (val === 'Hotel') {
                          const total =
                            (Number(stayNights) || 0) *
                            (Number(stayRooms) || 1) *
                            (Number(stayRatePerNight) || 0);
                          setFormData((prev) => ({
                            ...prev,
                            expense_accommodation:
                              total > 0 ? String(Math.round(total * 100) / 100) : '',
                          }));
                        } else if (formData.expense_accommodation === '0') {
                          setFormData((prev) => ({ ...prev, expense_accommodation: '' }));
                        }
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Hotel">Hotel</SelectItem>
                        <SelectItem value="Govt Guest House">Govt Guest House (₹0)</SelectItem>
                        <SelectItem value="Custom">Custom</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {stayType === 'Hotel' ? (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="stay_nights" className="text-xs font-medium">
                          Nights (auto)
                        </Label>
                        <Input
                          id="stay_nights"
                          type="number"
                          min="0"
                          value={stayNights}
                          onChange={(e) => {
                            const val = e.target.value;
                            setStayNights(val);
                            const total =
                              (Number(val) || 0) *
                              (Number(stayRooms) || 1) *
                              (Number(stayRatePerNight) || 0);
                            setFormData((prev) => ({
                              ...prev,
                              expense_accommodation:
                                total > 0 ? String(Math.round(total * 100) / 100) : '',
                            }));
                          }}
                          placeholder="0"
                          className="h-9 text-xs"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="stay_rooms" className="text-xs font-medium">
                          No. of Rooms
                        </Label>
                        <Input
                          id="stay_rooms"
                          type="number"
                          min="1"
                          value={stayRooms}
                          onChange={(e) => {
                            const val = e.target.value;
                            setStayRooms(val);
                            const total =
                              (Number(stayNights) || 0) *
                              (Number(val) || 1) *
                              (Number(stayRatePerNight) || 0);
                            setFormData((prev) => ({
                              ...prev,
                              expense_accommodation:
                                total > 0 ? String(Math.round(total * 100) / 100) : '',
                            }));
                          }}
                          placeholder="1"
                          className="h-9 text-xs"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="stay_rate" className="text-xs font-medium flex items-center gap-1">
                          {hasAccommodationCap ? (
                            <>
                              <Lock className="h-3 w-3 text-muted-foreground" />
                              Rate per Night (₹{ACCOMMODATION_NIGHTLY_CAP} fixed)
                            </>
                          ) : (
                            'Rate per Night (₹)'
                          )}
                        </Label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                            ₹
                          </span>
                          <Input
                            id="stay_rate"
                            type="number"
                            min="0"
                            max={hasAccommodationCap ? ACCOMMODATION_NIGHTLY_CAP : undefined}
                            step="0.01"
                            disabled={hasAccommodationCap}
                            value={stayRatePerNight}
                            onChange={(e) => {
                              if (hasAccommodationCap) return;
                              const val = e.target.value;
                              setStayRatePerNight(val);
                              const total =
                                (Number(stayNights) || 0) *
                                (Number(stayRooms) || 1) *
                                (Number(val) || 0);
                              setFormData((prev) => ({
                                ...prev,
                                expense_accommodation:
                                  total > 0 ? String(Math.round(total * 100) / 100) : '',
                              }));
                            }}
                            placeholder="0.00"
                            className={`pl-7 h-9 text-xs ${hasAccommodationCap ? 'bg-muted/60 cursor-not-allowed font-semibold' : ''}`}
                          />
                        </div>
                      </div>
                    </>
                  ) : stayType === 'Govt Guest House' ? (
                    <div className="sm:col-span-1 lg:col-span-3 rounded-lg border bg-emerald-50/60 border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-center justify-between">
                      <span>Govt Guest House selected — no lodging charge.</span>
                      <span className="font-bold">₹0.00</span>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5 lg:col-span-2">
                        <Label htmlFor="custom_stay_name" className="text-xs font-medium">
                          Stay Details (Optional)
                        </Label>
                        <Input
                          id="custom_stay_name"
                          value={customStayName}
                          onChange={(e) => setCustomStayName(e.target.value)}
                          placeholder="e.g. Homestay, Lodge, Camp"
                          className="h-9 text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="expense_accommodation_custom" className="text-xs font-medium">
                          Amount (₹)
                        </Label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                            ₹
                          </span>
                          <Input
                            id="expense_accommodation_custom"
                            name="expense_accommodation"
                            type="number"
                            min="0"
                            step="0.01"
                            value={formData.expense_accommodation}
                            onChange={handleChange}
                            placeholder="0.00"
                            className="pl-7 h-9 text-xs"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {stayType === 'Hotel' && (
                  <div className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-xs">
                    <span className="text-muted-foreground">
                      {Number(stayNights) || 0} Night(s) × {Number(stayRooms) || 1} Room(s) × ₹
                      {(Number(stayRatePerNight) || 0).toLocaleString('en-IN')}
                    </span>
                    <span className="font-bold text-primary">
                      Accommodation Total: ₹
                      {(Number(formData.expense_accommodation) || 0).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
              </>
            ) : (
              <>
              <Card className="shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      {reqType === 'Custom' && customTypeName.trim()
                        ? `${customTypeName.trim()} Details`
                        : `${reqType} Details`}
                    </CardTitle>
                    <CardDescription>
                      Enter what is needed, the required date, and location or vendor.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="purpose">Item / Purpose *</Label>
                      <Input
                        id="purpose"
                        name="purpose"
                        required
                        value={formData.purpose}
                        onChange={handleChange}
                        placeholder={
                          reqType === 'Pantry'
                            ? 'e.g. Tea, coffee, milk & snacks for office'
                            : reqType === 'Stationary'
                            ? 'e.g. A4 paper reams, pens & folders'
                            : reqType === 'House Keeping'
                            ? 'e.g. Cleaning supplies & floor disinfectant'
                            : 'Describe what is required'
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="start_date">
                        {reqType === 'Dispatch' ? 'Dispatch Date *' : 'Required Date *'}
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
                    {reqType !== 'Dispatch' && (
                      <div className="space-y-1.5">
                        <Label htmlFor="travel_to">Location / Vendor</Label>
                        <Input
                          id="travel_to"
                          name="travel_to"
                          value={formData.travel_to}
                          onChange={handleChange}
                          placeholder="e.g. Head Office / Site A"
                        />
                      </div>
                    )}
                  </CardContent>
                </Card>

              {/* Items / Dispatches Table */}
              <Card className="shadow-sm">
                <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      {reqType === 'Dispatch' ? 'Dispatches / Parcels' : 'Items Required'}
                    </CardTitle>
                    <CardDescription>
                      {reqType === 'Dispatch'
                        ? 'Add one or more parcels, quantities/weights, locations, courier charges, and recipients.'
                        : 'Add items, quantities, amounts, and remarks.'}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8"
                      onClick={() =>
                        setItems((prev) => [
                          ...prev,
                          { description: '', qty: '', location: '', amount: '', remarks: '' },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      {reqType === 'Dispatch' ? 'Add Dispatch' : 'Add Item'}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/50 border-b text-xs text-muted-foreground">
                          <th className="py-2 px-2 text-center w-10">#</th>
                          <th className="py-2 px-2 text-left">
                            {reqType === 'Dispatch' ? 'Parcel / Document' : 'Item Description'}
                          </th>
                          <th className="py-2 px-2 text-left w-28">
                            {reqType === 'Dispatch' ? 'Qty / Weight' : 'Req. Qty'}
                          </th>
                          {reqType === 'Dispatch' && (
                            <th className="py-2 px-2 text-left w-32">Location</th>
                          )}
                          <th className="py-2 px-2 text-right w-28">
                            {reqType === 'Dispatch' ? 'Charge (₹)' : 'Amount (₹)'}
                          </th>
                          <th className="py-2 px-2 text-left">
                            {reqType === 'Dispatch' ? 'Recipient / Remarks' : 'Remarks'}
                          </th>
                          <th className="py-2 px-2 w-10" />
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {items.map((row, idx) => (
                          <tr key={idx}>
                            <td className="p-1.5 text-center text-xs text-muted-foreground font-mono">
                              {idx + 1}
                            </td>
                            <td className="p-1.5">
                              <Input
                                value={row.description}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, description: e.target.value } : r
                                    )
                                  )
                                }
                                placeholder={
                                  reqType === 'Dispatch'
                                    ? 'e.g. Tender Documents'
                                    : reqType === 'Pantry'
                                    ? 'e.g. Fortune Sugar'
                                    : reqType === 'Stationary'
                                    ? 'e.g. A4 Paper Ream'
                                    : reqType === 'House Keeping'
                                    ? 'e.g. Floor Cleaner'
                                    : reqType === 'Office Expense'
                                    ? 'e.g. Printer Cartridge'
                                    : 'e.g. Item / Service Name'
                                }
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="p-1.5">
                              <Input
                                value={row.qty}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, qty: e.target.value } : r
                                    )
                                  )
                                }
                                placeholder={
                                  reqType === 'Dispatch'
                                    ? 'e.g. 2 Packs'
                                    : reqType === 'Pantry'
                                    ? 'e.g. 1 kg'
                                    : reqType === 'Stationary'
                                    ? 'e.g. 5 Packs'
                                    : reqType === 'House Keeping'
                                    ? 'e.g. 2 Liters'
                                    : reqType === 'Office Expense'
                                    ? 'e.g. 1 Pc'
                                    : 'e.g. 1 Unit'
                                }
                                className="h-8 text-xs"
                              />
                            </td>
                            {reqType === 'Dispatch' && (
                              <td className="p-1.5">
                                <Input
                                  value={row.location}
                                  onChange={(e) =>
                                    setItems((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, location: e.target.value } : r
                                      )
                                    )
                                  }
                                  placeholder="e.g. Site B"
                                  className="h-8 text-xs"
                                />
                              </td>
                            )}
                            <td className="p-1.5">
                              <Input
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.amount}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, amount: e.target.value } : r
                                    )
                                  )
                                }
                                placeholder="0"
                                className="h-8 text-xs text-right"
                              />
                            </td>
                            <td className="p-1.5">
                              <Input
                                value={row.remarks}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, remarks: e.target.value } : r
                                    )
                                  )
                                }
                                placeholder={
                                  reqType === 'Dispatch' ? 'e.g. Site B / BlueDart' : 'Optional'
                                }
                                className="h-8 text-xs"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              {items.length > 1 && (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 text-rose-500 hover:text-rose-700"
                                  onClick={() =>
                                    setItems((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-end gap-4 pt-2 border-t text-sm">
                    <span className="text-xs text-muted-foreground">
                      {reqType === 'Dispatch' ? 'Dispatch Total:' : 'Items Total:'}{' '}
                      <strong>₹{itemsSubtotal.toLocaleString('en-IN')}</strong>
                    </span>
                    <span className="font-bold text-primary">
                      Grand Total: ₹{itemsGrandTotal.toLocaleString('en-IN')}
                    </span>
                  </div>
                </CardContent>
              </Card>
              </>
            )}
          </div>

          {/* Right Column: Sticky Summary & Submit */}
          {(() => {
            const displayTotal = reqType === 'Travel' ? totalEstimated : itemsGrandTotal;

            const summaryTitle =
              reqType === 'Travel'
                ? 'Estimate & Advance'
                : reqType === 'Dispatch'
                ? 'Dispatch Summary'
                : 'Cost Summary';

            const totalLabel =
              reqType === 'Travel'
                ? 'Total Estimated Cost'
                : reqType === 'Dispatch'
                ? 'Total Dispatch Cost'
                : 'Grand Total';

            const amountLabel = reqType === 'Travel' ? 'Advance Required *' : 'Amount Required *';

            return (
          <div className="lg:sticky lg:top-6 space-y-6">
            <Card className="shadow-sm border-t-4 border-t-primary">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">{summaryTitle}</CardTitle>
                <CardDescription>Review totals before submitting.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div
                  className={`p-3.5 rounded-xl border space-y-0.5 ${
                    previousBalance > 0
                      ? 'bg-amber-50/70 border-amber-200'
                      : previousBalance < 0
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-muted/40 border-border'
                  }`}
                >
                  <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                    Previous Balance / Outstanding
                  </div>
                  <div
                    className={`text-lg font-bold tabular-nums ${
                      previousBalance > 0
                        ? 'text-amber-700'
                        : previousBalance < 0
                        ? 'text-emerald-700'
                        : 'text-foreground'
                    }`}
                  >
                    ₹{Math.abs(previousBalance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {previousBalance > 0
                      ? 'Advance Outstanding (Employee owes)'
                      : previousBalance < 0
                      ? 'Reimbursement Due (Company owes)'
                      : 'Settled / Nil'}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-muted/60 space-y-1">
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    {totalLabel}
                  </div>
                  <div className="text-2xl font-bold text-primary">
                    ₹{displayTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="advance_required" className="text-emerald-700 font-semibold">
                      {amountLabel}
                    </Label>
                    {displayTotal > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs text-primary"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            advance_required: String(displayTotal),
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
            );
          })()}
          </div>
        </form>
      </div>
    </AppLayout>
  );
}
