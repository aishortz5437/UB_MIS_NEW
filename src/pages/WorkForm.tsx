import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { AppLayout } from '@/components/layout/AppLayout';
import { PageTransition } from '@/components/layout/PageTransition';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { notifyDirectors } from '@/lib/notifications';
import { cn, ensureWreDivision } from '@/lib/utils';
import { getReadableError } from '@/lib/errorHandler';
import { ErrorCodes } from '@/lib/errorCodes';
import type { Division, WorkStatus, Work } from '@/types/database';

const formStatuses = ['Pipeline', 'Running R1', 'Running R2', 'Completed C1', 'Completed C2', 'Completed C1*'];

export default function WorkForm() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { role, user, profile } = useAuth();
  const actorName = profile?.full_name || 'Someone';
  const isEdit = Boolean(id);

  const [loading, setLoading] = useState(false);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [originalStatus, setOriginalStatus] = useState<WorkStatus>('Pipeline');
  const [isPendingR2, setIsPendingR2] = useState(false);
  const [isHandReceiptWork, setIsHandReceiptWork] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  useUnsavedChanges(isDirty);
  const isSubmittingRef = useRef(false);

  const [formData, setFormData] = useState({
    ubqn: '',
    work_name: '',
    client_name: '',
    division_id: '',
    subcategory: '',
    status: 'Pipeline' as string,
    consultancy_cost: '',
    // Synced with existing DB columns
    order_no: '',
    order_date: '',
    start_date: '',
    due_date: '',
    forwarding_letter: '',
    invoice_no: '',
    firm: 'URBANBUILD™',
  });

  const selectedDivision = divisions.find(d => d.id === formData.division_id);
  const isRnB = selectedDivision?.code === 'RnB';
  const isRequestingR2 = formData.status === 'Running R2' && originalStatus !== 'Running R2';
  const [financialData, setFinancialData] = useState<Work['financial_data'] | null>(null);
  const [existingMetadata, setExistingMetadata] = useState<Record<string, any> | null>(null);
  const [agreementUrl, setAgreementUrl] = useState<string>('');
  const [agreementName, setAgreementName] = useState<string>('');
  const [uploadingAgreement, setUploadingAgreement] = useState(false);

  useEffect(() => {
    async function fetchData() {
      const { data: divisionsRes } = await supabase.from('divisions').select('*');
      const ensuredDivisions = await ensureWreDivision(divisionsRes, supabase);
      setDivisions(ensuredDivisions);

      if (id) {
        const { data: work } = await supabase
          .from('works')
          .select('*')
          .eq('id', id)
          .maybeSingle();

        if (work) {
          const fetchedWork = work as unknown as Work;
          const fetchedStatus = fetchedWork.status || 'Pipeline';
          setOriginalStatus(fetchedStatus);
          setIsPendingR2(!!fetchedWork.pending_r2_approval);
          setIsHandReceiptWork(fetchedWork.metadata?.type === 'Hand Receipt');
          setFinancialData(fetchedWork.financial_data || null);
          setExistingMetadata((fetchedWork.metadata as Record<string, any>) || null);
          setAgreementUrl((fetchedWork.metadata as any)?.agreement_url || '');
          setAgreementName((fetchedWork.metadata as any)?.agreement_name || '');
          setFormData({
            ubqn: fetchedWork.ubqn || '',
            work_name: fetchedWork.work_name || '',
            client_name: fetchedWork.client_name || '',
            division_id: fetchedWork.division_id || '',
            subcategory: fetchedWork.subcategory || '',
            status: fetchedStatus,
            consultancy_cost: String(fetchedWork.consultancy_cost || 0),
            order_no: fetchedWork.order_no || '',
            order_date: fetchedWork.order_date ? fetchedWork.order_date.split('T')[0] : '',
            start_date: (fetchedWork.start_date || (fetchedWork.metadata as any)?.start_date || '').split('T')[0],
            due_date: (fetchedWork.due_date || (fetchedWork.metadata as any)?.due_date || '').split('T')[0],
            forwarding_letter: fetchedWork.forwarding_letter || '',
            invoice_no: fetchedWork.invoice_no || '',
            firm: fetchedWork.firm || 'URBANBUILD™',
          });
        }
      }
    }
    fetchData();
  }, [id]);

  const handleChange = (field: string, value: string) => {
    setIsDirty(true);
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (isSubmittingRef.current) return;

    if (isRnB && !formData.subcategory) {
      toast({
        title: "Selection Required",
        description: "Please select either Road or Bridge for the RnB sector.",
        variant: "destructive",
      });
      return;
    }

    const trimmedUbqn = formData.ubqn.trim();
    if (!trimmedUbqn) {
      toast({
        title: "Validation Error",
        description: "UBQN is required.",
        variant: "destructive",
      });
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);

    try {
      // Validate unique UBQN
      const { data: existingWork, error: ubqnError } = await (supabase.from('works' as any)
        .select('id') as any)
        .eq('ubqn', trimmedUbqn)
        .maybeSingle();

      if (ubqnError) throw ubqnError;

      if (existingWork && existingWork.id !== id) {
        throw new Error(ErrorCodes.WORK_DUPLICATE_UBQN);
      }
      // Determine if an approval is required (Only Directors and ADs can skip approval)
      const needsApproval = isRequestingR2 && (role === 'Junior Engineer' || role === 'Admin' || role === 'Co-ordinator');

      const finalStatus = needsApproval ? originalStatus : formData.status;



      const workData: Partial<Work> = {
        ubqn: formData.ubqn.trim(),
        work_name: formData.work_name.trim(),
        client_name: formData.client_name.trim() || null,
        division_id: formData.division_id,
        subcategory: isRnB ? formData.subcategory : null,
        status: finalStatus as WorkStatus,
        consultancy_cost: parseFloat(formData.consultancy_cost) || 0,
        firm: formData.firm,
        updated_at: new Date().toISOString(),
        // Mapping state to correct DB column names
        order_no: !isHandReceiptWork && finalStatus !== 'Pipeline' ? formData.order_no.trim() || null : null,
        order_date: !isHandReceiptWork && finalStatus !== 'Pipeline' ? formData.order_date || null : null,
        start_date: formData.start_date || null,
        due_date: formData.due_date || null,
        forwarding_letter: finalStatus.startsWith('Completed') ? formData.forwarding_letter.trim() || null : null,
        invoice_no: finalStatus.startsWith('Completed') ? formData.invoice_no.trim() || null : null,
        metadata: {
          ...(existingMetadata || {}),
          start_date: formData.start_date || null,
          due_date: formData.due_date || null,
          agreement_url: agreementUrl || null,
          agreement_name: agreementName || null,
        },
      };

      // Auto-sync financial status when C1 or C2 are derived
      if (finalStatus === 'Completed C1' || finalStatus === 'Completed C2') {
        const expectedFinStatus = finalStatus === 'Completed C1' ? 'Final Bill' : 'Running Bill';
        const currentFin = financialData || { status: 'Running Bill', amount: 0, payments: [], deductions: { gst: 0, it: 0, lc: 0, sd: 0 } };
        if (currentFin.status !== expectedFinStatus) {
          workData.financial_data = { ...currentFin, status: expectedFinStatus };
        }
      }

      if (needsApproval) {
        workData.pending_r2_approval = true;
        workData.r2_approval_requested_by = user?.id || null;
      }

      const executeSave = async (payload: Partial<Work>) => {
        if (isEdit) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          return await supabase.from('works').update(payload as any).eq(id ? 'id' : 'sn_no', id).select();
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return await supabase.from('works').insert(payload as any).select();
      };

      let { data, error } = await executeSave(workData);
      if (error && (error.code === 'PGRST204' || /due_date|start_date/i.test(error.message))) {
        const { start_date: _sd, due_date: _dd, ...fallbackPayload } = workData;
        const retry = await executeSave(fallbackPayload);
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error(
          isEdit
            ? "Update failed. You may not have permission to modify this record."
            : "Creation failed. You may not have permission to add a new record."
        );
      }

      if (needsApproval) {
        toast({
          title: 'Approval Requested',
          description: `Your request to move this work to "Running R2" has been sent to the admins.`,
        });
        // Notify Directors about R2 approval request
        notifyDirectors({
          type: 'r2_requested',
          title: 'R2 Approval Requested',
          message: `${actorName} requested R2 approval for work ${formData.ubqn} — ${formData.work_name}`,
          link: `/works/${id}`,
          metadata: { ubqn: formData.ubqn, work_name: formData.work_name, actor: actorName },
        });
      } else {
        toast({
          title: isEdit ? 'Work updated' : 'Work created',
          description: "Work details saved successfully.",
        });
        // Notify Directors about work creation or update
        notifyDirectors({
          type: isEdit ? 'work_updated' : 'work_created',
          title: isEdit ? 'Work Updated' : 'New Work Created',
          message: isEdit
            ? `${actorName} updated work ${formData.ubqn} — ${formData.work_name}`
            : `${actorName} created new work ${formData.ubqn} — ${formData.work_name}`,
          link: '/works',
          metadata: { ubqn: formData.ubqn, work_name: formData.work_name, actor: actorName },
        });
      }

      setIsDirty(false);
      navigate('/works');
    } catch (error: unknown) {
      console.error(error);
      const err = error as Record<string, unknown> | null;
      const isUniqueViolation = err?.code === '23505';
      const constraint = String(err?.constraint || err?.details || err?.message || '');
      const isUbqnUniqueViolation =
        isUniqueViolation &&
        (constraint.includes('works_ubqn_unique') ||
          (constraint.includes('ubqn') && !constraint.includes('sn_no')));

      if (isUbqnUniqueViolation) {
        toast({
          title: 'Duplicate UBQN',
          description: 'This UBQN already exists. Please choose a different code.',
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Unable to save work details',
          description: getReadableError(error),
          variant: 'destructive',
        });
      }
    } finally {
      isSubmittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <AppLayout>
      <PageTransition>
        <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6">
          <div>
            <Link
              to="/works"
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Works
            </Link>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight font-heading">
              {isEdit ? 'Edit Work Entry' : 'Add New Work'}
            </h1>
          </div>

          {/* Pending R2 Approval Banner */}
          {isPendingR2 && isEdit && (
            <div className="flex items-start gap-4 rounded-xl border border-amber-200 bg-amber-50 p-5 shadow-sm animate-in fade-in slide-in-from-top-2 duration-300">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-500">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
              </div>
              <div>
                <h3 className="text-sm font-black text-amber-900 uppercase tracking-tight">Pending R2 Approval</h3>
                <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                  This work has been sent for Running R2 approval and is awaiting review by a Director or Assistant Director.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="rounded-xl border border-border bg-card p-4 sm:p-6 shadow-sm w-full max-w-full min-w-0">
              <div className="grid gap-4 sm:gap-6 sm:grid-cols-2">

                <div className="space-y-1.5">
                  <Label htmlFor="ubqn" className="font-bold text-sm">UBQN *</Label>
                  <Input
                    id="ubqn"
                    value={formData.ubqn}
                    onChange={(e) => handleChange('ubqn', e.target.value)}
                    required
                    placeholder="e.g., 101"
                    className="font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="division_id" className="font-bold text-sm">UB Sector *</Label>
                  <Select
                    value={formData.division_id}
                    onValueChange={(v) => {
                      handleChange('division_id', v);
                      handleChange('subcategory', '');
                    }}
                    required
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select UB Sector" />
                    </SelectTrigger>
                    <SelectContent>
                      {divisions.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="firm" className="font-bold text-sm">Consulting Firm *</Label>
                  <Select
                    value={formData.firm}
                    onValueChange={(v) => handleChange('firm', v)}
                    required
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select Firm" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="URBANBUILD™">URBANBUILD™</SelectItem>
                      <SelectItem value="URBANBUILD™ Pvt. Ltd.">URBANBUILD™ Pvt. Ltd.</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {isRnB && (
                  <div className="space-y-3 sm:col-span-2 p-4 rounded-lg bg-blue-50/50 border border-blue-100 animate-in fade-in slide-in-from-top-2">
                    <Label className="text-[10px] font-black uppercase tracking-widest text-blue-600">
                      RnB Sub-Type Selection *
                    </Label>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <Button
                        type="button"
                        variant={formData.subcategory === 'Road' ? 'default' : 'outline'}
                        className={cn(
                          "flex-1 font-bold h-10",
                          formData.subcategory === 'Road' && "bg-blue-600 hover:bg-blue-700"
                        )}
                        onClick={() => handleChange('subcategory', 'Road')}
                      >
                        Road
                      </Button>
                      <Button
                        type="button"
                        variant={formData.subcategory === 'Bridge' ? 'default' : 'outline'}
                        className={cn(
                          "flex-1 font-bold h-10",
                          formData.subcategory === 'Bridge' && "bg-cyan-600 hover:bg-cyan-700 text-white"
                        )}
                        onClick={() => handleChange('subcategory', 'Bridge')}
                      >
                        Bridge
                      </Button>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="work_name" className="font-bold text-sm">Work Name / Particulars *</Label>
                  <Input
                    id="work_name"
                    value={formData.work_name}
                    onChange={(e) => handleChange('work_name', e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="client_name" className="font-bold text-sm">Client Name *</Label>
                  <Input
                    id="client_name"
                    value={formData.client_name}
                    onChange={(e) => handleChange('client_name', e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="consultancy_cost" className="font-bold text-sm">Consultancy Cost (₹) *</Label>
                  <Input
                    id="consultancy_cost"
                    type="number"
                    step="0.01"
                    value={formData.consultancy_cost}
                    onChange={(e) => handleChange('consultancy_cost', e.target.value)}
                    required
                    className="font-mono font-bold text-blue-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="status" className="font-bold text-sm">Project Status</Label>
                  <Select
                    value={formData.status}
                    onValueChange={(v) => handleChange('status', v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {formStatuses.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s === 'Pipeline' ? 'Pipeline (P)' : 
                           s.startsWith('Running ') ? `Running (${s.split(' ')[1]})` :
                           s === 'Completed' ? 'Completed' :
                           s === 'Completed C1*' ? 'Completed (C1*)' : s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* DOS & DOC fields when status is Running R1 */}
                {formData.status === 'Running R1' && (
                  <div className="sm:col-span-2 grid gap-6 sm:grid-cols-2 p-4 rounded-lg bg-blue-50/50 border border-blue-100 animate-in fade-in zoom-in-95 duration-300">
                    <div className="space-y-2">
                      <Label htmlFor="start_date" className="text-blue-700 font-bold">DOS (Date of Start)</Label>
                      <Input
                        id="start_date"
                        type="date"
                        value={formData.start_date}
                        onChange={(e) => handleChange('start_date', e.target.value)}
                        className="border-blue-200 focus-visible:ring-blue-500"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="due_date" className="text-blue-700 font-bold">DOC (Date of Completion)</Label>
                      <Input
                        id="due_date"
                        type="date"
                        value={formData.due_date}
                        onChange={(e) => handleChange('due_date', e.target.value)}
                        className="border-blue-200 focus-visible:ring-blue-500"
                      />
                    </div>
                  </div>
                )}

                {/* Agreement Upload (up to 10 KB) for Completed C2 */}
                {formData.status === 'Completed C2' && (
                  <div className="sm:col-span-2 p-4 rounded-lg bg-amber-50/50 border border-amber-200 space-y-2 animate-in fade-in zoom-in-95 duration-300">
                    <Label htmlFor="agreement_file" className="text-amber-800 font-bold">
                      Upload Agreement (Max 10 KB)
                    </Label>
                    <div className="flex flex-wrap items-center gap-3">
                      <Input
                        id="agreement_file"
                        type="file"
                        disabled={uploadingAgreement}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (file.size > 10 * 1024) {
                            toast({
                              title: 'File too large',
                              description: 'Agreement file must be 10 KB or less.',
                              variant: 'destructive',
                            });
                            e.target.value = '';
                            return;
                          }
                          setUploadingAgreement(true);
                          try {
                            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
                            const path = `agreements/${Date.now()}_${safeName}`;
                            const { error: upErr } = await supabase.storage.from('avatars').upload(path, file);
                            if (!upErr) {
                              const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
                              setAgreementUrl(urlData.publicUrl);
                              setAgreementName(file.name);
                            } else {
                              const reader = new FileReader();
                              reader.onload = () => {
                                setAgreementUrl(String(reader.result || ''));
                                setAgreementName(file.name);
                              };
                              reader.readAsDataURL(file);
                            }
                            setIsDirty(true);
                          } finally {
                            setUploadingAgreement(false);
                          }
                        }}
                        className="max-w-sm border-amber-200 focus-visible:ring-amber-500"
                      />
                      {agreementName && (
                        <div className="flex items-center gap-2 text-xs text-amber-800 font-medium">
                          <span>{agreementName}</span>
                          {agreementUrl && (
                            <a
                              href={agreementUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="underline text-blue-600 hover:text-blue-800"
                            >
                              View
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setAgreementUrl('');
                              setAgreementName('');
                              setIsDirty(true);
                            }}
                            className="text-red-600 hover:underline ml-1"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Conditional Fields using order_no and order_date — hidden for Pipeline and Running R2 */}
                {!isHandReceiptWork && formData.status !== 'Pipeline' && formData.status !== 'Running R2' && (
                  <div className="sm:col-span-2 grid gap-6 sm:grid-cols-2 p-4 rounded-lg bg-emerald-50/50 border border-emerald-100 animate-in fade-in zoom-in-95 duration-300">
                    <div className="space-y-2">
                      <Label htmlFor="order_no" className="text-emerald-700 font-bold">Work Order No. *</Label>
                      <Input
                        id="order_no"
                        value={formData.order_no}
                        onChange={(e) => handleChange('order_no', e.target.value)}
                        required
                        placeholder="Enter order reference"
                        className="border-emerald-200 focus-visible:ring-emerald-500"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="order_date" className="text-emerald-700 font-bold">Order Date *</Label>
                      <Input
                        id="order_date"
                        type="date"
                        value={formData.order_date}
                        onChange={(e) => handleChange('order_date', e.target.value)}
                        required
                        className="border-emerald-200 focus-visible:ring-emerald-500"
                      />
                    </div>
                  </div>
                )}

                {/* Specific UI for Running R2 Approval Request */}
                {formData.status === 'Running R2' && originalStatus !== 'Running R2' && (role === 'Junior Engineer' || role === 'Admin' || role === 'Co-ordinator') && (
                  <div className="sm:col-span-2 p-6 rounded-xl bg-amber-50 border border-amber-200 shadow-sm animate-in fade-in zoom-in-95 duration-300">
                    <div className="flex items-start gap-4">
                      <div className="mt-1 rounded-full bg-amber-500 p-1">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                      </div>
                      <div className="space-y-1">
                        <h4 className="text-sm font-black uppercase tracking-tight text-amber-900">R2 Approval Workflow</h4>
                        <p className="text-xs text-amber-800 leading-relaxed font-medium">
                          Selecting 'Running R2' will trigger an approval request to the administrators. Until reviewed, the project will maintain its current status in the registry. Order details should be entered after approval.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {formData.status.startsWith('Completed') && (
                  <div className="sm:col-span-2 grid gap-6 sm:grid-cols-2 p-4 rounded-lg bg-indigo-50/60 border border-indigo-100 animate-in fade-in zoom-in-95 duration-300">
                    <div className="space-y-2">
                      <Label htmlFor="forwarding_letter" className="text-indigo-700 font-bold">
                        Forwarding Letter
                      </Label>
                      <Input
                        id="forwarding_letter"
                        value={formData.forwarding_letter}
                        onChange={(e) => handleChange('forwarding_letter', e.target.value)}
                        placeholder="Enter forwarding letter ref"
                        className="border-indigo-200 focus-visible:ring-indigo-500"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="invoice_no" className="text-indigo-700 font-bold">
                        Invoice
                      </Label>
                      <Input
                        id="invoice_no"
                        value={formData.invoice_no}
                        onChange={(e) => handleChange('invoice_no', e.target.value)}
                        placeholder="Enter invoice reference"
                        className="border-indigo-200 focus-visible:ring-indigo-500"
                      />
                    </div>
                  </div>
                )}

              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-1 pb-4">
              <Link to="/works" className="w-full sm:w-auto">
                <Button type="button" variant="ghost" className="w-full sm:w-auto">Cancel</Button>
              </Link>
              <Button type="submit" disabled={loading} className={cn(
                "w-full sm:w-auto px-10 font-bold shadow-lg transition-all active:scale-95",
                isRequestingR2 && (role === 'Junior Engineer' || role === 'Admin' || role === 'Co-ordinator')
                  ? "bg-amber-600 hover:bg-amber-700 shadow-amber-200"
                  : "bg-primary hover:bg-primary/90"
              )}>
                {loading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  isRequestingR2 && (role === 'Junior Engineer' || role === 'Admin' || role === 'Co-ordinator')
                    ? "Request R2 Approval"
                    : (isEdit ? 'Update Work Record' : 'Create Work Entry')
                )}
              </Button>
            </div>
          </form>
        </div>
      </PageTransition>
    </AppLayout>
  );
}
