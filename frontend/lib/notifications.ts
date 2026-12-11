export interface NotificationItem {
  id: number
  company_id: number
  company_name: string
  occurred_at: string
  message: string
  read_at: string | null
}

export interface NotificationList {
  items: NotificationItem[]
  unread_by_company: Record<number, number>
  next_before: number | null
}

export function parseNotification(data: string): NotificationItem | null {
  try {
    const value = JSON.parse(data)
    if (
      !value || typeof value !== 'object' ||
      !Number.isSafeInteger(value.id) || value.id <= 0 ||
      !Number.isSafeInteger(value.company_id) || value.company_id <= 0 ||
      typeof value.company_name !== 'string' || !value.company_name.trim() ||
      typeof value.message !== 'string' || !value.message.trim() ||
      typeof value.occurred_at !== 'string' || !Number.isFinite(Date.parse(value.occurred_at)) ||
      (value.read_at !== null && (typeof value.read_at !== 'string' || !Number.isFinite(Date.parse(value.read_at))))
    ) return null
    return value
  } catch {
    return null
  }
}
