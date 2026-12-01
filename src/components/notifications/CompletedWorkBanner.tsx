import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, X, Bell, ArrowRight } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';

interface CompletedWorkAlert {
  id: string;
  workName: string;
  ubId?: string;
}

async function triggerSystemNotification(title: string, body: string, url: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const options: NotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: `work-completed-${Date.now()}`,
    data: { url },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, options);
        return;
      }
    }
    new Notification(title, options);
  } catch {
    // Ignore if browser blocks notification in current context
  }
}

export function CompletedWorkBanner() {
  const { role } = useAuth();
  const navigate = useNavigate();
  const [alert, setAlert] = useState<CompletedWorkAlert | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'denied'
  );

  const isAdmin = role === 'Admin';

  useEffect(() => {
    if (!isAdmin) return;

    const channel = supabase
      .channel('admin-completed-works-banner')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'works',
        },
        (payload) => {
          const newRow = payload.new as Record<string, unknown> | undefined;
          const oldRow = payload.old as Record<string, unknown> | undefined;
          if (!newRow) return;

          const newStatus = String(newRow.status ?? '');
          const oldStatus = String(oldRow?.status ?? '');

          const isNowCompleted = newStatus.startsWith('Completed');
          const wasCompleted = oldStatus.startsWith('Completed');

          const becameCompleted =
            (payload.eventType === 'INSERT' && isNowCompleted) ||
            (payload.eventType === 'UPDATE' && !wasCompleted && isNowCompleted);

          if (!becameCompleted) return;

          const id = String(newRow.id ?? '');
          const workName = String(
            newRow.work_name ?? newRow.title ?? 'A work has been completed'
          );
          const ubId = newRow.ub_id ? String(newRow.ub_id) : undefined;

          setAlert({ id, workName, ubId });
          triggerSystemNotification(
            'Work Completed',
            ubId ? `${ubId}: ${workName}` : workName,
            id ? `/works/${id}` : '/works'
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isAdmin]);

  if (!isAdmin) return null;

  const handleEnableNotifications = async () => {
    if (!('Notification' in window)) return;
    const result = await Notification.requestPermission();
    setPermission(result);
  };

  return (
    <>
      {permission === 'default' && (
        <div className="bg-primary/10 border-b border-primary/20 px-4 py-2 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-primary font-medium">
            <Bell className="h-4 w-4 shrink-0" />
            <span>
              Enable system notifications to get sound alerts when works are
              completed.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs shrink-0"
            onClick={handleEnableNotifications}
          >
            Enable Alerts
          </Button>
        </div>
      )}

      {alert && (
        <div className="bg-emerald-600 text-white px-4 py-2.5 shadow-md flex items-center justify-between gap-3 animate-in slide-in-from-top duration-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider opacity-90 mr-2">
                New Completed Work
              </span>
              <span className="text-sm font-medium truncate">
                {alert.ubId ? `${alert.ubId} — ` : ''}
                {alert.workName}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {alert.id && (
              <Button
                size="sm"
                variant="secondary"
                className="h-7 text-xs"
                onClick={() => {
                  const target = `/works/${alert.id}`;
                  setAlert(null);
                  navigate(target);
                }}
              >
                View Work
                <ArrowRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            )}
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-white hover:bg-white/20 hover:text-white"
              onClick={() => setAlert(null)}
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
