import { Link, useLocation } from 'react-router-dom';
import logo from '/logo.png';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import {
  LayoutDashboard,
  Briefcase,
  Users,
  Building2,
  ShieldCheck,
  LogOut,
  ChevronDown,
  UserCheck,
  FileText,
  Lock,
  Landmark,
  PlusCircle,
  FileCheck2,
  Receipt,
  Mail,
  FileSpreadsheet,
  BarChart3,
  BadgeIndianRupee,
  Wallet, MapPin,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { useState } from 'react';

// Define access rules for each navigation item
const navigation = [
  { name: 'Dashboard', href: '/', icon: LayoutDashboard, color: 'text-sky-500', access: ['Director', 'Assistant Director', 'Admin', 'Co-ordinator', 'Junior Engineer'] },
  { name: 'Works', href: '/works', icon: Briefcase, color: 'text-blue-500', access: ['Director', 'Assistant Director', 'Admin', 'Co-ordinator', 'Junior Engineer'] },
  { name: 'User Management', href: '/employees', icon: Users, color: 'text-violet-500', access: ['Director', 'Assistant Director'] },
  { name: 'Financials', href: '/finance', icon: Landmark, color: 'text-emerald-500', access: ['Director', 'Assistant Director', 'Admin', 'Co-ordinator', 'Junior Engineer'] },
  { name: 'FDR Register', href: '/fdrs', icon: BadgeIndianRupee, color: 'text-teal-500', access: ['Director', 'Assistant Director', 'Admin', 'Co-ordinator', 'Junior Engineer'] },
  { name: 'Hierarchy', href: '/hierarchy', icon: Building2, color: 'text-indigo-500', access: ['Director', 'Assistant Director', 'Junior Engineer'] },
  { name: 'Reports', href: '/reports', icon: BarChart3, color: 'text-amber-500', access: ['Director', 'Assistant Director', 'Admin', 'Co-ordinator', 'Junior Engineer'] },
  { name: 'Requisitions', href: '/travel', icon: Wallet, color: 'text-rose-500', access: ['Director', 'Assistant Director', 'Admin', 'Co-ordinator', 'Junior Engineer', 'Manager', 'HOD', 'Engineer', 'Intern', 'Pending'] },
  { name: 'Third Party', href: '/third-party', icon: UserCheck, color: 'text-cyan-500', access: ['Director', 'Assistant Director', 'Admin'] },
];

const addWorkSubItems = [
  { name: 'Quotations', href: '/quotations', icon: FileText, color: 'text-blue-500' },
  { name: 'Tenders', href: '/tenders', icon: FileCheck2, color: 'text-orange-500' },
  { name: 'HR (Hand Receipts)', href: '/hand-receipts', icon: Receipt, color: 'text-violet-500' },
];

const invoiceGenSubItems = [
  { name: 'Forwarding Letters', href: '/forwarding-letters', icon: Mail, color: 'text-emerald-500' },
  { name: 'Invoices', href: '/invoices', icon: FileSpreadsheet, color: 'text-amber-500' },
];

const travelSubItems = [
  { name: 'Requisition Approvals', href: '/travel/approvals', icon: FileCheck2, color: 'text-amber-500', access: ['Director', 'Assistant Director', 'Admin'] },
  { name: 'Ledger Overview', href: '/travel/director-dashboard', icon: Landmark, color: 'text-emerald-500', access: ['Director'] },
];

const divisions = [
  { name: 'Roads & Bridges', code: 'RnB', color: 'bg-ub-rnb' },
  { name: 'Buildings & Town Planning', code: 'BTP', color: 'bg-ub-btp' },
  { name: 'Environment & Sustainability', code: 'EnS', color: 'bg-ub-ens' },
  { name: 'Water Resource Engineering', code: 'WRE', color: 'bg-ub-wre' },
];

function AppSidebarContent() {
  const location = useLocation();
  const { profile, signOut, role, isDirector } = useAuth();
  const [divisionsOpen, setDivisionsOpen] = useState(false);
  const [addWorkOpen, setAddWorkOpen] = useState(false);
  const [invoiceGenOpen, setInvoiceGenOpen] = useState(false);
  const [travelOpen, setTravelOpen] = useState(false);

  const checkAccess = (allowedRoles: string[]) => {
    if (isDirector) return true;
    if (!role) return false;
    if (allowedRoles.includes(role)) return true;
    // Map new management/HR roles to Admin-level navigation access
    if (
      ['Manager (Admin)', 'Manager (IT)', 'Executive Assistant', 'HR & Administration'].includes(role) &&
      allowedRoles.includes('Admin')
    ) {
      return true;
    }
    return false;
  };

  return (
    <div className="flex h-full flex-col">
      {/* Logo Section */}
      <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-6">
        <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-md ring-1 ring-white/10">
          <img
            src={logo}
            alt="URBANBUILD Logo"
            className="h-full w-full object-contain"
          />
        </div>
        <span className="text-lg font-extrabold tracking-tight text-sidebar-foreground font-heading">
          URBANBUILD<span className="text-sidebar-primary">™</span>
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
        {navigation.map((item) => {
          if (item.access && !checkAccess(item.access)) return null;
          const isActive = location.pathname === item.href;
          return (
            <div key={item.name}>
              <Link
                to={item.href}
                className={cn(
                  'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200',
                  isActive
                    ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                    : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground'
                )}
              >
                {/* Active indicator bar */}
                {isActive && (
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 h-6 w-[3px] rounded-r-full bg-sidebar-primary" />
                )}
                <item.icon className={cn(
                  "h-5 w-5 transition-colors",
                  item.color,
                  isActive && "scale-105"
                )} />
                {item.name}
              </Link>

              {/* Add Work & Invoice Generation — flat links for Admin-level roles, collapsible for others */}
              {item.name === 'Works' && checkAccess(['Admin', 'Co-ordinator']) && (
                role && ['Admin', 'Manager (Admin)', 'Manager (IT)', 'Executive Assistant', 'HR & Administration'].includes(role) ? (
                  <div className="space-y-1">
                    {[...addWorkSubItems, ...invoiceGenSubItems].map((subItem) => {
                      const isSubActive = location.pathname === subItem.href;
                      return (
                        <Link
                          key={subItem.name}
                          to={subItem.href}
                          className={cn(
                            'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200',
                            isSubActive
                              ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                              : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground'
                          )}
                        >
                          {isSubActive && (
                            <div className="absolute left-0 top-1/2 -translate-y-1/2 h-6 w-[3px] rounded-r-full bg-sidebar-primary" />
                          )}
                          <subItem.icon className={cn('h-5 w-5 transition-colors', subItem.color)} />
                          {subItem.name}
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                <>
                <Collapsible open={addWorkOpen} onOpenChange={setAddWorkOpen}>
                  <CollapsibleTrigger className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-all duration-200">
                    <span className="flex items-center gap-3">
                      <PlusCircle className="h-5 w-5" />
                      Add Work
                    </span>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 transition-transform duration-200',
                        addWorkOpen && 'rotate-180'
                      )}
                    />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-1 pl-6 pt-1">
                    {addWorkSubItems.map((subItem) => {
                      const isSubActive = location.pathname === subItem.href;
                      return (
                        <Link
                          key={subItem.name}
                          to={subItem.href}
                          className={cn(
                            'flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-all duration-200',
                            isSubActive
                              ? 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold'
                              : 'text-sidebar-foreground/60 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground'
                          )}
                        >
                          <subItem.icon className={cn('h-4 w-4', subItem.color)} />
                          {subItem.name}
                        </Link>
                      );
                    })}
                  </CollapsibleContent>
                </Collapsible>

              {/* Invoice Generation Collapsible — rendered right after Add Work */}
              {item.name === 'Works' && (isDirector || role === 'Co-ordinator') && (
                <Collapsible open={invoiceGenOpen} onOpenChange={setInvoiceGenOpen}>
                  <CollapsibleTrigger className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-all duration-200">
                    <span className="flex items-center gap-3">
                      <FileSpreadsheet className="h-5 w-5" />
                      Invoice Generation
                    </span>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 transition-transform duration-200',
                        invoiceGenOpen && 'rotate-180'
                      )}
                    />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-1 pl-6 pt-1">
                    {invoiceGenSubItems.map((subItem) => {
                      const isSubActive = location.pathname === subItem.href;
                      return (
                        <Link
                          key={subItem.name}
                          to={subItem.href}
                          className={cn(
                            'flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-all duration-200',
                            isSubActive
                              ? 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold'
                              : 'text-sidebar-foreground/60 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground'
                          )}
                        >
                          <subItem.icon className={cn('h-4 w-4', subItem.color)} />
                          {subItem.name}
                        </Link>
                      );
                    })}
                  </CollapsibleContent>
                </Collapsible>
              )}
                </>
                )
              )}

              {/* Requisitions flat links — rendered right after Requisitions */}
              {item.name === 'Requisitions' && (
                (() => {
                  const visibleTravelItems = travelSubItems.filter(sub => checkAccess(sub.access));
                  if (visibleTravelItems.length === 0) return null;

                  return (
                    <div className="space-y-1 mt-1">
                      {visibleTravelItems.map((subItem) => {
                        const isSubActive = location.pathname === subItem.href;
                        return (
                          <Link
                            key={subItem.name}
                            to={subItem.href}
                            className={cn(
                              'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200',
                              isSubActive
                                ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                                : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground'
                            )}
                          >
                            {isSubActive && (
                              <div className="absolute left-0 top-1/2 -translate-y-1/2 h-6 w-[3px] rounded-r-full bg-sidebar-primary" />
                            )}
                            <subItem.icon className={cn('h-5 w-5 transition-colors', subItem.color)} />
                            {subItem.name}
                          </Link>
                        );
                      })}
                    </div>
                  );
                })()
              )}
            </div>
          );
        })}

        {/* Divisions Collapsible */}
        {(isDirector || role === 'Admin' || role === 'Co-ordinator') && (
          <Collapsible open={divisionsOpen} onOpenChange={setDivisionsOpen}>
            <CollapsibleTrigger className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-all duration-200">
              <span className="flex items-center gap-3">
                <Building2 className="h-5 w-5" />
                Quick Access
              </span>
              <ChevronDown
                className={cn(
                  'h-4 w-4 transition-transform duration-200',
                  divisionsOpen && 'rotate-180'
                )}
              />
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-1 pl-6 pt-1">
              {divisions.map((division) => (
                <Link
                  key={division.code}
                  to={`/works?division=${division.code}`}
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/60 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-all duration-200"
                >
                  <div className={cn('h-2 w-2 rounded-full ring-2 ring-current/20', division.color)} />
                  {division.name}
                </Link>
              ))}
            </CollapsibleContent>
          </Collapsible>
        )}
      </nav>

      {/* Bottom gradient fade */}
      <div className="pointer-events-none h-8 bg-gradient-to-t from-sidebar to-transparent -mt-8 relative z-10" />

      {/* User & Settings / Approvals */}
      <div className="border-t border-sidebar-border p-3">
        {(isDirector || role === 'Admin' || role === 'Co-ordinator' || role === 'Junior Engineer') && (
          <div className="flex items-center gap-1">
            <Link
              to="/approvals"
              className={cn(
                "group relative flex-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                location.pathname === '/approvals'
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-sm'
                  : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/50'
              )}
            >
              {location.pathname === '/approvals' && (
                <div className="absolute left-0 top-1/2 -translate-y-1/2 h-6 w-[3px] rounded-r-full bg-sidebar-primary" />
              )}
              <ShieldCheck className={cn("h-5 w-5 transition-colors", location.pathname === '/approvals' && "text-sidebar-primary")} />
              Approvals
            </Link>
            <NotificationBell />
          </div>
        )}

        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-sidebar-accent/30 px-2 py-2 backdrop-blur-sm">
          <Link
            to="/profile"
            title="Open My Profile"
            className="min-w-0 flex-1 rounded-lg px-2 py-1 hover:bg-sidebar-accent/60 transition-colors flex items-center gap-2.5"
          >
            {(profile as any)?.avatar_url ? (
              <img
                src={(profile as any).avatar_url}
                alt={profile?.full_name || 'Avatar'}
                className="h-8 w-8 rounded-full object-cover shrink-0 border border-sidebar-border"
              />
            ) : (
              <div className="h-8 w-8 rounded-full bg-sidebar-accent text-sidebar-foreground font-semibold text-xs flex items-center justify-center shrink-0">
                {(profile?.full_name || 'U').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold font-heading">
                {profile?.full_name || 'User'}
              </p>
              <p className="truncate text-[10px] text-sidebar-foreground/50 uppercase tracking-widest font-bold">
                {role || 'Staff'}
              </p>
            </div>
          </Link>
          <button
            onClick={signOut}
            title="Sign Out"
            className="rounded-lg p-2 text-sidebar-foreground/50 hover:bg-red-500/20 hover:text-red-400 transition-all duration-200 shrink-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppSidebar() {
  return (
    <aside className="fixed left-0 top-0 z-40 hidden h-screen w-64 bg-sidebar text-sidebar-foreground md:block border-r border-sidebar-border">
      <AppSidebarContent />
    </aside>
  );
}

export { AppSidebarContent };
