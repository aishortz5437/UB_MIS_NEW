import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import {
  MoreHorizontal,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  CheckCircle2,
  Trash2,
  Users,
  Clock,
  Crown,
  Wrench,
  Loader2,
} from 'lucide-react';

interface UserData {
  user_id: string;
  email: string;
  full_name: string | null;
  role: string;
  employee_id?: string | null;
  designation?: string | null;
  created_at: string;
  permissions: string[];
}

const AVAILABLE_ROLES = [
  'Managing Director',
  'Executive Director',
  'Assistant Director',
  'Manager (Admin)',
  'Manager (IT)',
  'Executive Assistant',
  'HR & Administration',
  'Co-ordinator',
  'Junior Engineer',
  'Developer',
  'Director',
  'Admin',
];

const DB_ROLE_MAP: Record<string, string> = {
  Developer: 'Developer',
  'Managing Director': 'Managing Director',
  'Executive Director': 'Executive Director',
  Director: 'Director',
  'Assistant Director': 'Assistant Director',
  'Manager (Admin)': 'Manager (Admin)',
  'Manager (IT)': 'Manager (IT)',
  'Executive Assistant': 'Executive Assistant',
  'HR & Administration': 'HR & Administration',
  Admin: 'Admin',
  'Co-ordinator': 'Co-ordinator',
  'Junior Engineer': 'Junior Engineer',
  'Junior engineer': 'Junior Engineer',
  Pending: 'Pending',
};

const LEADERSHIP_ROLES = [
  'Developer',
  'Managing Director',
  'Executive Director',
  'Director',
  'Assistant Director',
];

function getRoleBadgeClass(role: string): string {
  switch (role) {
    case 'Developer':
      return 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900';
    case 'Managing Director':
    case 'Director':
      return 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300';
    case 'Executive Director':
    case 'Assistant Director':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'Manager (Admin)':
    case 'Manager (IT)':
    case 'Executive Assistant':
    case 'Admin':
      return 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300';
    case 'HR & Administration':
      return 'bg-pink-100 text-pink-800 border-pink-200 dark:bg-pink-950/60 dark:text-pink-300';
    case 'Co-ordinator':
      return 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300';
    case 'Pending':
      return 'bg-red-100 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-300';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300';
  }
}

function getInitials(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function UserManagement() {
  const [users, setUsers] = useState<UserData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

  const [editingUser, setEditingUser] = useState<UserData | null>(null);
  const [editDetailsOpen, setEditDetailsOpen] = useState(false);
  const [empId, setEmpId] = useState('');
  const [designation, setDesignation] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);

  const [deletingUser, setDeletingUser] = useState<UserData | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const { role: currentUserRole, user: currentUser } = useAuth();

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const [profilesRes, rolesRes, permsRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase.from('user_roles').select('*'),
        supabase.from('user_permissions').select('*'),
      ]);

      if (profilesRes.error) throw profilesRes.error;

      const roleMap = new Map<string, string>();
      (rolesRes.data || []).forEach((r: any) => {
        roleMap.set(r.user_id, r.role);
      });

      const permMap = new Map<string, string[]>();
      (permsRes.data || []).forEach((p: any) => {
        const list = permMap.get(p.user_id) || [];
        list.push(p.permission_name);
        permMap.set(p.user_id, list);
      });

      const combined: UserData[] = (profilesRes.data || []).map((p: any) => ({
        user_id: p.id,
        email: p.email || '',
        full_name: p.full_name,
        role: roleMap.get(p.id) || 'Pending',
        employee_id: p.employee_id,
        designation: p.designation,
        created_at: p.created_at,
        permissions: permMap.get(p.id) || [],
      }));

      setUsers(combined);
    } catch (error: any) {
      toast.error(error?.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const canManageUsers =
    currentUserRole === 'Developer' ||
    currentUserRole === 'Managing Director' ||
    currentUserRole === 'Director' ||
    currentUserRole === 'Executive Director' ||
    currentUserRole === 'Assistant Director';

  const stats = useMemo(() => {
    const total = users.length;
    const pending = users.filter((u) => u.role === 'Pending').length;
    const leadership = users.filter((u) =>
      LEADERSHIP_ROLES.includes(u.role)
    ).length;
    const technical = users.filter(
      (u) => u.role === 'Co-ordinator' || u.role === 'Junior Engineer'
    ).length;
    return { total, pending, leadership, technical };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return users.filter((u) => {
      const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
      if (!matchesRole) return false;
      if (!q) return true;
      return (
        (u.full_name || '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.employee_id || '').toLowerCase().includes(q) ||
        (u.designation || '').toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [users, searchTerm, roleFilter]);

  if (!canManageUsers) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center space-y-4">
        <ShieldAlert className="h-12 w-12 text-destructive" />
        <h3 className="text-lg font-semibold">Authorized Personnel Only</h3>
        <p className="text-muted-foreground">
          Only Managing Director, Directors, and Developer can manage user roles
          and powers.
        </p>
      </div>
    );
  }

  const handleRoleChange = async (userId: string, newRole: string) => {
    const dbRole = DB_ROLE_MAP[newRole] || newRole;
    try {
      const { error } = await supabase
        .from('user_roles')
        .upsert({ user_id: userId, role: dbRole } as any, {
          onConflict: 'user_id',
        });

      if (error) throw error;

      setUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, role: newRole } : u))
      );
      toast.success(`Role updated to ${newRole}`);
    } catch (error: any) {
      toast.error(error?.message || 'Failed to update role');
    }
  };

  const togglePermission = async (
    userId: string,
    permission: string,
    currentlyEnabled: boolean
  ) => {
    try {
      if (currentlyEnabled) {
        const { error } = await supabase
          .from('user_permissions')
          .delete()
          .eq('user_id', userId)
          .eq('permission_name', permission);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('user_permissions')
          .insert({ user_id: userId, permission_name: permission } as any);
        if (error) throw error;
      }

      setUsers((prev) =>
        prev.map((u) => {
          if (u.user_id !== userId) return u;
          const nextPerms = currentlyEnabled
            ? u.permissions.filter((p) => p !== permission)
            : [...u.permissions, permission];
          return { ...u, permissions: nextPerms };
        })
      );
      toast.success(
        `${permission} power ${currentlyEnabled ? 'revoked' : 'granted'}`
      );
    } catch (error: any) {
      toast.error(error?.message || 'Failed to update permission');
    }
  };

  const handleSaveDetails = async () => {
    if (!editingUser) return;
    setSavingDetails(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          employee_id: empId.trim() || null,
          designation: designation.trim() || null,
        } as any)
        .eq('id', editingUser.user_id);

      if (error) throw error;

      setUsers((prev) =>
        prev.map((u) =>
          u.user_id === editingUser.user_id
            ? {
                ...u,
                employee_id: empId.trim() || null,
                designation: designation.trim() || null,
              }
            : u
        )
      );
      setEditDetailsOpen(false);
      toast.success('User details updated');
    } catch (error: any) {
      toast.error(error?.message || 'Failed to update details');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingUser) return;
    setIsDeleting(true);
    try {
      await supabase
        .from('user_permissions')
        .delete()
        .eq('user_id', deletingUser.user_id);
      await supabase
        .from('user_roles')
        .delete()
        .eq('user_id', deletingUser.user_id);
      const { data: deletedRows, error } = await supabase
        .from('profiles')
        .delete()
        .eq('id', deletingUser.user_id)
        .select('id');
      if (error) throw error;
      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          'Delete blocked by database permissions (RLS). Please run the latest SQL migration in Supabase.'
        );
      }

      setUsers((prev) =>
        prev.filter((u) => u.user_id !== deletingUser.user_id)
      );
      toast.success(`Deleted ${deletingUser.full_name || deletingUser.email}`);
      setDeletingUser(null);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete user');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card
          className={`cursor-pointer transition-colors hover:border-primary/40 ${
            roleFilter === 'ALL' ? 'border-primary/50 bg-primary/5' : ''
          }`}
          onClick={() => setRoleFilter('ALL')}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">
                Total Team
              </p>
              <p className="text-2xl font-bold mt-1">{stats.total}</p>
            </div>
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card
          className={`cursor-pointer transition-colors hover:border-amber-500/40 ${
            roleFilter === 'Pending' ? 'border-red-500/50 bg-red-500/5' : ''
          }`}
          onClick={() =>
            setRoleFilter(roleFilter === 'Pending' ? 'ALL' : 'Pending')
          }
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">
                Pending Approval
              </p>
              <p className="text-2xl font-bold mt-1 text-red-600 dark:text-red-400">
                {stats.pending}
              </p>
            </div>
            <div className="h-10 w-10 rounded-full bg-red-500/10 flex items-center justify-center text-red-600 dark:text-red-400">
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">
                Leadership
              </p>
              <p className="text-2xl font-bold mt-1">{stats.leadership}</p>
            </div>
            <div className="h-10 w-10 rounded-full bg-purple-500/10 flex items-center justify-center text-purple-600 dark:text-purple-400">
              <Crown className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">
                Technical Staff
              </p>
              <p className="text-2xl font-bold mt-1">{stats.technical}</p>
            </div>
            <div className="h-10 w-10 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Wrench className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name, email, employee ID, or role..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex items-center gap-2">
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Filter by role" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Roles ({users.length})</SelectItem>
              <SelectItem value="Pending">Pending Approval</SelectItem>
              {AVAILABLE_ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Users Table */}
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="w-[300px]">Team Member</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Individual Powers</TableHead>
              <TableHead className="hidden md:table-cell">Joined</TableHead>
              <TableHead className="text-right pr-5">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="h-32 text-center">
                  <div className="flex items-center justify-center gap-2 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading team members...
                  </div>
                </TableCell>
              </TableRow>
            ) : filteredUsers.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="h-32 text-center text-muted-foreground"
                >
                  No users match your search or filter.
                </TableCell>
              </TableRow>
            ) : (
              filteredUsers.map((user) => {
                const isSelf = currentUser?.id === user.user_id;
                const isLeadership = LEADERSHIP_ROLES.includes(user.role);

                return (
                  <TableRow key={user.user_id} className="hover:bg-muted/20">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0">
                          {getInitials(user.full_name, user.email)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate flex items-center gap-1.5">
                            {user.full_name || 'Unnamed User'}
                            {isSelf && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-4 px-1.5"
                              >
                                You
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            {user.email}
                          </div>
                          {(user.employee_id || user.designation) && (
                            <div className="flex flex-wrap gap-1.5 mt-1">
                              {user.employee_id && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] h-4 px-1.5 bg-primary/5 text-primary border-primary/20"
                                >
                                  {user.employee_id}
                                </Badge>
                              )}
                              {user.designation && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] h-4 px-1.5"
                                >
                                  {user.designation}
                                </Badge>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`font-medium ${getRoleBadgeClass(user.role)}`}
                      >
                        {user.role}
                      </Badge>
                    </TableCell>

                    <TableCell>
                      {isLeadership ? (
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2.5 py-1 rounded-md border border-amber-500/20">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          All Powers Granted
                        </div>
                      ) : (
                        <div className="flex items-center gap-4">
                          <div className="flex items-center space-x-1.5">
                            <Switch
                              id={`delete-${user.user_id}`}
                              checked={user.permissions.includes('delete')}
                              onCheckedChange={(checked) =>
                                togglePermission(
                                  user.user_id,
                                  'delete',
                                  !checked
                                )
                              }
                              className="scale-75"
                            />
                            <Label
                              htmlFor={`delete-${user.user_id}`}
                              className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground cursor-pointer"
                            >
                              Delete
                            </Label>
                          </div>
                          <div className="flex items-center space-x-1.5">
                            <Switch
                              id={`approve-${user.user_id}`}
                              checked={user.permissions.includes('approval')}
                              onCheckedChange={(checked) =>
                                togglePermission(
                                  user.user_id,
                                  'approval',
                                  !checked
                                )
                              }
                              className="scale-75"
                            />
                            <Label
                              htmlFor={`approve-${user.user_id}`}
                              className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground cursor-pointer"
                            >
                              Approve
                            </Label>
                          </div>
                        </div>
                      )}
                    </TableCell>

                    <TableCell className="hidden md:table-cell text-muted-foreground text-xs">
                      {new Date(user.created_at).toLocaleDateString()}
                    </TableCell>

                    <TableCell className="text-right pr-5">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" className="h-8 w-8 p-0">
                            <span className="sr-only">Open menu</span>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          <DropdownMenuLabel>Manage Access</DropdownMenuLabel>
                          <DropdownMenuSeparator />

                          <DropdownMenuSub>
                            <DropdownMenuSubTrigger>
                              <CheckCircle2 className="mr-2 h-4 w-4" />
                              Change Role
                            </DropdownMenuSubTrigger>
                            <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                              <DropdownMenuRadioGroup
                                value={user.role}
                                onValueChange={(val) =>
                                  handleRoleChange(user.user_id, val)
                                }
                              >
                                {AVAILABLE_ROLES.map((role) => (
                                  <DropdownMenuRadioItem
                                    key={role}
                                    value={role}
                                  >
                                    {role}
                                  </DropdownMenuRadioItem>
                                ))}
                              </DropdownMenuRadioGroup>
                            </DropdownMenuSubContent>
                          </DropdownMenuSub>

                          <DropdownMenuItem
                            onClick={() => {
                              setEditingUser(user);
                              setEmpId(user.employee_id || '');
                              setDesignation(user.designation || '');
                              setEditDetailsOpen(true);
                            }}
                          >
                            <UserCog className="mr-2 h-4 w-4" />
                            Edit Details
                          </DropdownMenuItem>

                          {!isSelf && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => setDeletingUser(user)}
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete User
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Edit Details Dialog */}
      <Dialog open={editDetailsOpen} onOpenChange={setEditDetailsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Team Member Details</DialogTitle>
            <DialogDescription>
              Update Employee ID and Designation for{' '}
              {editingUser?.full_name || editingUser?.email}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="emp-id">Employee ID</Label>
              <Input
                id="emp-id"
                placeholder="e.g. UB-014"
                value={empId}
                onChange={(e) => setEmpId(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="designation">Designation</Label>
              <Input
                id="designation"
                placeholder="e.g. Manager Admin"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditDetailsOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleSaveDetails} disabled={savingDetails}>
              {savingDetails ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        open={Boolean(deletingUser)}
        onOpenChange={(open) => !open && setDeletingUser(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Team Member?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove{' '}
              <span className="font-semibold text-foreground">
                {deletingUser?.full_name || deletingUser?.email}
              </span>{' '}
              from User Management (including their profile, role, and
              individual powers).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleConfirmDelete}
              disabled={isDeleting}
            >
              {isDeleting ? 'Deleting...' : 'Delete User'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
