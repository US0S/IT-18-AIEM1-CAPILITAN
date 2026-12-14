export type AppNotificationTone = 'success' | 'warning';

export interface AppNotification {
  id: number;
  message: string;
  tone: AppNotificationTone;
}

export function useAppNotification() {
  const notification = useState<AppNotification | null>(
    'nexusbank-app-notification',
    () => null,
  );

  function notify(message: string, tone: AppNotificationTone = 'success') {
    notification.value = { id: Date.now(), message, tone };
  }

  function dismiss() {
    notification.value = null;
  }

  return { notification, notify, dismiss };
}
