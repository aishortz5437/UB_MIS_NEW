import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, ExternalLink, FileText, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';

export default function FdrDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [fdr, setFdr] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [deletingScan, setDeletingScan] = useState(false);

  const handleDeleteScan = async () => {
    if (!fdr || !window.confirm('Remove this FDR scan?')) return;
    setDeletingScan(true);
    try {
      const { error } = await (supabase as any)
        .from('fdrs')
        .update({ attachment_url: null, attachment_size_kb: null })
        .eq('id', fdr.id);
      if (error) throw error;
      setFdr((prev: any) => ({ ...prev, attachment_url: null, original_fdr_url: null, attachment_size_kb: null }));
      toast.success('Scan removed');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove scan');
    } finally {
      setDeletingScan(false);
    }
  };

  useEffect(() => {
    async function loadFdr() {
      if (!id) return;
      const { data, error } = await (supabase as any)
        .from('fdrs')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (error || !data) {
        toast.error('Failed to load FDR details');
      } else {
        setFdr(data);
      }
      setLoading(false);
    }
    loadFdr();
  }, [id]);

  if (loading) {
    return (
      <AppLayout>
        <div className="p-8 text-center text-muted-foreground animate-pulse">
          Loading FDR details...
        </div>
      </AppLayout>
    );
  }

  if (!fdr) {
    return (
      <AppLayout>
        <div className="p-8 text-center space-y-4">
          <p className="text-muted-foreground">FDR record not found.</p>
          <Button variant="outline" onClick={() => navigate('/fdrs')}>
            Back to FDR Register
          </Button>
        </div>
      </AppLayout>
    );
  }

  const fields = [
    { label: 'Entity', value: fdr.entity || '—' },
    { label: 'Date', value: fdr.fdr_date ? format(new Date(fdr.fdr_date), 'dd MMM yyyy') : '—' },
    { label: 'A/C ID', value: fdr.account_id || '—' },
    { label: 'Ref. ID', value: fdr.ref_id || '—' },
    { label: 'Amount', value: `₹${Number(fdr.amount || 0).toLocaleString('en-IN')}` },
    {
      label: 'Current Value',
      value: fdr.current_value ? `₹${Number(fdr.current_value).toLocaleString('en-IN')}` : '—',
    },
    { label: 'Status', value: fdr.status || '—' },
    { label: 'Currently Pledged To', value: fdr.currently_pledged_to || '—' },
    { label: 'Previously Pledged To', value: fdr.previously_pledged_to || '—' },
    { label: 'Branch', value: fdr.branch || '—' },
    { label: 'Tender No.', value: fdr.tender_no || '—' },
    { label: 'Remarks', value: fdr.remarks || '—' },
  ];

  return (
    <AppLayout>
      <div className="relative isolate min-h-screen">
        <div className="page-shell space-y-6 p-6 pb-12">
          <div className="page-header flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b pb-4">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="icon" onClick={() => navigate('/fdrs')}>
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                    FDR: {fdr.account_id || 'Details'}
                  </h1>
                  <Badge variant="secondary">{fdr.status}</Badge>
                </div>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Full Fixed Deposit Receipt details and original scan.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <Card className="lg:col-span-2 shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg">FDR Information</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                {fields.map((f) => (
                  <div key={f.label} className="space-y-1 border-b pb-2">
                    <div className="text-xs text-muted-foreground uppercase tracking-wider">
                      {f.label}
                    </div>
                    <div className="font-medium text-foreground">{f.value}</div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" />
                  Original FDR Scan
                </CardTitle>
              </CardHeader>
              <CardContent>
                {fdr.attachment_url || fdr.original_fdr_url ? (
                  <div className="space-y-3">
                    <img
                      src={fdr.attachment_url || fdr.original_fdr_url}
                      alt={`FDR ${fdr.account_id}`}
                      className="w-full rounded-lg border object-contain max-h-80 bg-muted/20"
                    />
                    <div className="flex gap-2">
                      <Button asChild variant="outline" className="flex-1">
                        <a
                          href={fdr.attachment_url || fdr.original_fdr_url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink className="h-4 w-4 mr-2" />
                          Open Full Scan
                        </a>
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        disabled={deletingScan}
                        onClick={handleDeleteScan}
                        title="Delete Scan"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No scan uploaded.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
