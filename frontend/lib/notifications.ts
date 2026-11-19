export interface OperationNotification {
  id: string
  type: 'transaction.created' | 'transaction.updated' | 'transaction.deleted' | 'import.completed'
  company_id: number
  occurred_at: string
  message: string
}

export function parseNotification(data: string, companyId: number): OperationNotification | null {
  try {
    const value = JSON.parse(data)
    if (
      !value || typeof value !== 'object' ||
      typeof value.id !== 'string' || !value.id ||
      !['transaction.created', 'transaction.updated', 'transaction.deleted', 'import.completed'].includes(value.type) ||
      value.company_id !== companyId ||
      typeof value.message !== 'string' || !value.message.trim() ||
      typeof value.occurred_at !== 'string' || !Number.isFinite(Date.parse(value.occurred_at))
    ) return null
    return value
  } catch {
    return null
  }
}
