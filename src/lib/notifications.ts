import { getTodayBangkokISO } from './format'

const REMINDER_ENABLED_KEY = 'finfin_evening_reminder_enabled'
const REMINDER_TIME_KEY = 'finfin_evening_reminder_time'
const REMINDER_LAST_FIRED_KEY = 'finfin_evening_reminder_last_date'

export interface ReminderSettings {
  enabled: boolean
  time: string // HH:mm
}

export function getReminderSettings(): ReminderSettings {
  try {
    const enabled = localStorage.getItem(REMINDER_ENABLED_KEY) === 'true'
    const time = localStorage.getItem(REMINDER_TIME_KEY) || '20:00'
    return { enabled, time }
  } catch {
    return { enabled: false, time: '20:00' }
  }
}

export function saveReminderSettings(settings: ReminderSettings): void {
  try {
    localStorage.setItem(
      REMINDER_ENABLED_KEY,
      settings.enabled ? 'true' : 'false',
    )
    localStorage.setItem(REMINDER_TIME_KEY, settings.time)
  } catch {
    // ignore storage errors
  }
}

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return (
    Boolean(nav.standalone) ||
    window.matchMedia('(display-mode: standalone)').matches
  )
}

export async function showWalletNotification(
  title: string,
  body: string,
): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready
      await reg.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: 'finfin-evening-reminder',
      })
      return true
    }
  } catch {
    // fallback below
  }
  try {
    new Notification(title, { body, icon: '/pwa-192x192.png' })
    return true
  } catch {
    return false
  }
}

function getBangkokHHMM(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now)
}

/** Check if evening reminder is due while app is active/opened and notify once per day. */
export async function checkAndFireEveningReminder(): Promise<void> {
  const { enabled, time } = getReminderSettings()
  if (!enabled || !isNotificationSupported()) return
  if (Notification.permission !== 'granted') return

  const today = getTodayBangkokISO()
  const nowHHMM = getBangkokHHMM()
  if (nowHHMM < time) return

  try {
    if (localStorage.getItem(REMINDER_LAST_FIRED_KEY) === today) return
    localStorage.setItem(REMINDER_LAST_FIRED_KEY, today)
  } catch {
    // ignore
  }

  await showWalletNotification(
    'กระเป๋าตัง: อย่าลืมจดบัญชีวันนี้นะ',
    'สรุปรายจ่ายและรายได้ขับ Grab ประจำวันใช้เวลาไม่ถึง 1 นาที',
  )
}
