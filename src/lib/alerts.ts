import { useData } from '@/store/data';
import { useUI } from '@/store/ui';
import { toast } from '@/store/toast';

/**
 * The sidebar / bottom-nav Alerts badge counts *new* alerts: unread notifications that arrived after
 * the user last acknowledged the badge (clicking Alerts or opening the notification center).
 * The top-bar bell keeps the full unread count — reading is a separate action.
 */
export function useNewAlertCount(userId: string | null | undefined) {
  const seen = useUI((s) => (userId ? s.alertsSeen[userId] : undefined) ?? '');
  return useData((s) => (userId ? s.notifications.filter((n) => n.userId === userId && !n.read && n.createdAt > seen).length : 0));
}

/** Acknowledge every alert received so far — the badge disappears until a genuinely new one arrives. */
export function markAlertsSeen(userId: string | null | undefined) {
  if (!userId) return;
  const latest = useData.getState().notifications.reduce((m, n) => (n.userId === userId && n.createdAt > m ? n.createdAt : m), '');
  const stamp = latest > new Date().toISOString() ? latest : new Date().toISOString();
  const cur = useUI.getState().alertsSeen;
  if (cur[userId] && cur[userId] >= stamp) return;
  useUI.getState().set({ alertsSeen: { ...cur, [userId]: stamp } });
}

/** "Mark all as read" with an Undo toast. Returns how many were marked. */
export function markAllReadWithUndo(userId: string | null | undefined) {
  if (!userId) return 0;
  const st = useData.getState();
  const before = st.notifications.filter((n) => n.userId === userId && !n.read);
  if (!before.length) return 0;
  st.markAllRead(userId);
  toast.success(`Marked ${before.length} as read`, undefined, { label: 'Undo', onClick: () => useData.getState().restoreNotifications(before) });
  return before.length;
}

/** "Clear all notifications" — immediate, with Undo (the toast stays ~7s). Returns how many were cleared. */
export function clearAllWithUndo(userId: string | null | undefined) {
  if (!userId) return 0;
  const st = useData.getState();
  const before = st.notifications.filter((n) => n.userId === userId);
  if (!before.length) return 0;
  st.clearNotifications(userId);
  toast.info(`Cleared ${before.length} notification${before.length === 1 ? '' : 's'}`, undefined, { label: 'Undo', onClick: () => useData.getState().restoreNotifications(before) });
  return before.length;
}
