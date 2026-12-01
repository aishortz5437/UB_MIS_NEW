import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Camera,
  Plane,
  Save,
  User,
  Wallet,
  ArrowRight,
  Mail,
  Shield,
} from 'lucide-react';
import { LedgerTransaction } from '@/types/travel';

interface ProfileForm {
  full_name: string;
  employee_id: string;
  designation: string;
  department: string;
  phone: string;
  avatar_url: string;
}

export default function Profile() {
  const { user, role, refreshRole } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [reqCount, setReqCount] = useState(0);

  const [form, setForm] = useState<ProfileForm>({
    full_name: '',
    employee_id: '',
    designation: '',
    department: '',
    phone: '',
    avatar_url: '',
  });

  useEffect(() => {
    async function loadProfile() {
      if (!user) return;
      try {
        const [profileRes, ledgerRes, reqRes] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
          supabase.from('ledger_transactions').select('*').eq('employee_id', user.id),
          supabase
            .from('travel_requisitions')
            .select('id', { count: 'exact', head: true })
            .eq('employee_id', user.id),
        ]);

        if (profileRes.data) {
          const p = profileRes.data as Record<string, unknown>;
          setForm({
            full_name: String(p.full_name || ''),
            employee_id: String(p.employee_id || ''),
            designation: String(p.designation || ''),
            department: String(p.department || ''),
            phone: String(p.phone || ''),
            avatar_url: String(p.avatar_url || ''),
          });
        }
        if (ledgerRes.data) setTransactions(ledgerRes.data as LedgerTransaction[]);
        if (typeof reqRes.count === 'number') setReqCount(reqRes.count);
      } catch (err) {
        console.error(err);
        toast.error('Failed to load profile');
      } finally {
        setLoading(false);
      }
    }
    loadProfile();
  }, [user]);

  const ledgerBalance = useMemo(() => {
    const adv = transactions
      .filter((t) => t.transaction_type === 'Advance')
      .reduce((s, t) => s + Number(t.amount), 0);
    const exp = transactions
      .filter((t) => t.transaction_type === 'Expense')
      .reduce((s, t) => s + Math.abs(Number(t.amount)), 0);
    return adv - exp;
  }, [transactions]);

  const initials = useMemo(() => {
    const name = form.full_name.trim();
    if (!name) return user?.email?.[0]?.toUpperCase() || 'U';
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((n) => n[0]?.toUpperCase())
      .join('');
  }, [form.full_name, user?.email]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    async function compressAvatarToMax15KB(file: File): Promise<Blob> {
  const MAX_BYTES = 15 * 1024;
  const img = new Image();
  const objectUrl = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = objectUrl;
    });

    const sizes = [256, 192, 144, 112];
    const qualities = [0.8, 0.65, 0.5, 0.35, 0.25];

    for (const dim of sizes) {
      const canvas = document.createElement('canvas');
      const scale = Math.min(dim / img.width, dim / img.height, 1);
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas not supported');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      for (const q of qualities) {
        const blob = await new Promise<Blob | null>((res) =>
          canvas.toBlob(res, 'image/webp', q)
        );
        if (blob && blob.size <= MAX_BYTES) {
          return blob;
        }
      }
    }

    // Fallback: smallest size at lowest quality
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas not supported');
    ctx.drawImage(img, 0, 0, 96, 96);
    const fallback = await new Promise<Blob | null>((res) =>
      canvas.toBlob(res, 'image/jpeg', 0.3)
    );
    if (!fallback) throw new Error('Failed to compress image');
    return fallback;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

    setUploading(true);
    try {
      const compressedBlob = await compressAvatarToMax15KB(file);
      const ext = compressedBlob.type === 'image/webp' ? 'webp' : 'jpg';
      const filePath = `${user.id}/avatar.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, compressedBlob, {
          upsert: true,
          contentType: compressedBlob.type,
        });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(filePath);
      const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`;

      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('id', user.id);

      if (updateError) throw updateError;

      setForm((prev) => ({ ...prev, avatar_url: publicUrl }));
      await refreshRole();
      toast.success(`Avatar updated (${(compressedBlob.size / 1024).toFixed(1)} KB)`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Failed to upload avatar. Ensure the "avatars" storage bucket exists.'
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      const payload: Record<string, string> = {
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        designation: form.designation.trim(),
        department: form.department.trim(),
      };
      if (
        role === 'Admin' ||
        role === 'Managing Director' ||
        role === 'Developer' ||
        role === 'Director'
      ) {
        payload.employee_id = form.employee_id.trim();
      }

      const { data: updatedRows, error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', user.id)
        .select('id');
      if (error) throw error;
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error(
          'Profile update blocked by database permissions (RLS). Please run the profiles UPDATE migration in Supabase.'
        );
      }
      await refreshRole();
      toast.success('Profile saved successfully');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message || 'Failed to save profile';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="p-8 text-center text-muted-foreground animate-pulse">
          Loading profile...
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-in fade-in duration-300">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">My Profile</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage your personal details, avatar, and quick access to your ledger and travel.
          </p>
        </div>

        {/* Profile Header Card */}
        <Card className="shadow-sm">
          <CardContent className="p-6 flex flex-col sm:flex-row items-center sm:items-start gap-6">
            <div className="relative group shrink-0">
              {form.avatar_url ? (
                <img
                  src={form.avatar_url}
                  alt={form.full_name || 'User Avatar'}
                  className="h-24 w-24 rounded-full object-cover border-2 border-primary/20 shadow-sm"
                />
              ) : (
                <div className="h-24 w-24 rounded-full bg-primary/10 text-primary flex items-center justify-center text-2xl font-bold border-2 border-primary/20">
                  {initials}
                </div>
              )}
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-0 right-0 p-2 rounded-full bg-primary text-primary-foreground shadow-md hover:bg-primary/90 transition-colors"
                title="Upload Avatar"
              >
                <Camera className="h-4 w-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarUpload}
              />
            </div>

            <div className="flex-1 text-center sm:text-left space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <h2 className="text-xl font-bold">{form.full_name || 'Unnamed User'}</h2>
                {role && (
                  <Badge variant="secondary" className="self-center sm:self-auto gap-1">
                    <Shield className="h-3 w-3" /> {role}
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap justify-center sm:justify-start gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" />
                  {user?.email}
                </span>
                {form.employee_id && (
                  <span className="font-mono text-xs bg-muted px-2 py-0.5 rounded">
                    ID: {form.employee_id}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {uploading ? 'Uploading photo...' : 'Click the camera icon to update your photo (max 2MB).'}
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Personal Details Form */}
          <Card className="lg:col-span-2 shadow-sm">
            <CardHeader>
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                <CardTitle className="text-lg">Personal & Work Details</CardTitle>
              </div>
              <CardDescription>Keep your contact and role information up to date.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="full_name">Full Name</Label>
                    <Input
                      id="full_name"
                      value={form.full_name}
                      onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                      placeholder="Your full name"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="phone">Phone Number</Label>
                    <Input
                      id="phone"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+91 98765 43210"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="designation">Designation</Label>
                    <Input
                      id="designation"
                      value={form.designation}
                      onChange={(e) => setForm({ ...form, designation: e.target.value })}
                      placeholder="e.g. Junior Engineer"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="department">Department</Label>
                    <Input
                      id="department"
                      value={form.department}
                      onChange={(e) => setForm({ ...form, department: e.target.value })}
                      placeholder="e.g. Engineering"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="employee_id">Employee ID</Label>
                    <Input
                      id="employee_id"
                      value={form.employee_id}
                      onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
                      readOnly={role !== 'Admin'}
                      className={role !== 'Admin' ? 'bg-muted/50 font-mono' : 'font-mono'}
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={saving}>
                    <Save className="w-4 h-4 mr-2" />
                    {saving ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Quick Links & Account Hub */}
          <div className="space-y-4">
            <Card className="shadow-sm border-emerald-500/20 bg-emerald-500/[0.03]">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Personal Ledger Balance
                  </CardTitle>
                  <Wallet className="h-4 w-4 text-emerald-600" />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div
                  className={`text-2xl font-bold tabular-nums ${
                    ledgerBalance >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  ₹{ledgerBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
                <Button asChild variant="outline" className="w-full justify-between">
                  <Link to="/travel/ledger">
                    <span className="inline-flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-amber-700" />
                      Open Ledger Book
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Travel Requisitions
                  </CardTitle>
                  <Plane className="h-4 w-4 text-primary" />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="text-2xl font-bold">{reqCount}</div>
                <Button asChild variant="outline" className="w-full justify-between">
                  <Link to="/travel">
                    <span className="inline-flex items-center gap-2">
                      <Plane className="h-4 w-4 text-primary" />
                      View Requisitions
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
