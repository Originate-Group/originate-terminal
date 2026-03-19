import { toast } from 'sonner'

export function showSessionCrashToast(tabLabel?: string) {
  toast.error('Session Crashed', {
    description: tabLabel
      ? `The session "${tabLabel}" encountered an error. You can restart it.`
      : 'A session encountered an error. You can restart it.',
    duration: 8000,
    action: {
      label: 'Dismiss',
      onClick: () => {}
    }
  })
}
