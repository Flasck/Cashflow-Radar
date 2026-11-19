'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ApiClientError, clientFetch } from '@/lib/api-client'
import { parseNotification, type OperationNotification } from '@/lib/notifications'
import { useToast } from './ui/ToastProvider'

type Status = 'connecting' | 'connected' | 'reconnecting' | 'unavailable'
const statusLabels: Record<Status, string> = {
  connecting: 'Подключение…',
  connected: 'Подключено',
  reconnecting: 'Переподключение…',
  unavailable: 'Нет доступа к уведомлениям',
}

export default function CompanyNotifications({ companyId }: { companyId: number }) {
  const router = useRouter()
  const notify = useToast()
  const [status, setStatus] = useState<Status>('connecting')
  const [lastEvent, setLastEvent] = useState<OperationNotification | null>(null)

  useEffect(() => {
    let disposed = false
    let socket: WebSocket | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0
    let connectedBefore = false
    const seen = new Set<string>()
    const refreshJournal = () => {
      if (window.location.pathname === `/companies/${companyId}/transactions`) {
        router.refresh()
      }
    }

    function retry() {
      if (disposed) return
      setStatus('reconnecting')
      timer = setTimeout(connect, Math.min(1000 * 2 ** failures++, 10000))
    }

    async function connect() {
      try {
        // Refresh an expired session through the existing HTTP client before the handshake.
        await clientFetch(`/api/companies/${companyId}`)
        if (disposed) return
        const url = new URL(`/ws/companies/${companyId}`, window.location.origin)
        url.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
        url.port = '8001'
        socket = new WebSocket(url)
        socket.onopen = () => {
          if (disposed) return
          failures = 0
          setStatus('connected')
          if (connectedBefore) refreshJournal()
          connectedBefore = true
        }
        socket.onmessage = event => {
          if (disposed || typeof event.data !== 'string') return
          const value = parseNotification(event.data, companyId)
          if (!value || seen.has(value.id)) return
          seen.add(value.id)
          if (seen.size > 100) seen.delete(seen.values().next().value!)
          setLastEvent(value)
          notify(value.message)
          refreshJournal()
        }
        socket.onclose = retry
      } catch (error) {
        if (disposed) return
        if (error instanceof ApiClientError && [401, 403, 404].includes(error.status)) {
          setStatus('unavailable')
        } else {
          retry()
        }
      }
    }

    void connect()
    return () => {
      disposed = true
      clearTimeout(timer)
      socket?.close()
    }
  }, [companyId, router, notify])

  return (
    <section className='company-live' aria-label='Изменения компании'>
      <div className='company-live-heading'>
        <strong>Изменения компании</strong>
        <span className={`company-live-status is-${status}`} role='status'>
          <span className='company-live-dot' aria-hidden='true' />
          {statusLabels[status]}
        </span>
      </div>
      <p className='company-live-hint'>
        {status === 'connected'
          ? 'Действия других участников появятся здесь. Журнал обновляется автоматически.'
          : 'Без подключения уведомления не поступают. Пропущенные сообщения не сохраняются.'}
      </p>
      {lastEvent && (
        <div className='company-live-event'>
          <p>{lastEvent.message}</p>
          <time dateTime={lastEvent.occurred_at}>
            {new Date(lastEvent.occurred_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
          </time>
          <button className='toast-close' type='button' aria-label='Скрыть последнее уведомление' onClick={() => setLastEvent(null)}>×</button>
        </div>
      )}
    </section>
  )
}
