'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { clientFetch, clientPost } from '@/lib/api-client'
import { parseNotification, type NotificationItem, type NotificationList } from '@/lib/notifications'
import { useToast } from './ui/ToastProvider'

const endpoint = '/api/notifications'
const empty: NotificationList = { items: [], unread_by_company: {}, next_before: null }

export default function NotificationProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState(empty)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [readingAll, setReadingAll] = useState(false)
  const queue = useRef(Promise.resolve())
  const pendingReads = useRef(new Set<number>())
  const lastSyncedId = useRef<number | null>(null)
  const seen = useRef(new Set<number>())
  const notify = useToast()
  const router = useRouter()

  const announce = useCallback((item: NotificationItem) => {
    if (seen.current.has(item.id)) return
    seen.current.add(item.id)
    if (seen.current.size > 200) seen.current.delete(seen.current.values().next().value!)
    notify(item.message, item.company_name)
    if (location.pathname.replace(/\/$/, '') === `/companies/${item.company_id}/transactions`) {
      router.refresh()
    }
  }, [notify, router])

  const enqueue = useCallback((task: () => Promise<void>, errorMessage: string) => {
    queue.current = queue.current.then(task).then(
      () => setError(''),
      () => setError(errorMessage),
    )
    return queue.current
  }, [])

  const refresh = useCallback((signal?: AbortSignal) => enqueue(async () => {
    try {
      if (signal?.aborted) return
      const recent = await clientFetch<NotificationList>(endpoint, { cache: 'no-store', signal })
      if (lastSyncedId.current !== null) {
        for (const item of [...recent.items].reverse()) {
          if (item.id > lastSyncedId.current && !item.read_at) announce(item)
        }
      }
      lastSyncedId.current = Math.max(lastSyncedId.current ?? 0, recent.items[0]?.id ?? 0)
      setList(previous => {
        const oldest = recent.items.at(-1)?.id
        const older = oldest && recent.next_before && previous.items.length
          ? previous.items.filter(item => item.id < oldest)
          : []
        return {
          ...recent,
          items: [...recent.items, ...older],
          next_before: older.length ? previous.next_before : recent.next_before,
        }
      })
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, 'Не удалось загрузить уведомления'), [announce, enqueue])

  useEffect(() => {
    const controller = new AbortController()
    let socket: WebSocket | undefined
    let retry: ReturnType<typeof setTimeout>
    let delay = 1000
    let connectedBefore = false
    const sync = () => refresh(controller.signal)
    const refreshVisible = () => {
      if (!document.hidden) void sync()
    }
    function connect() {
      if (controller.signal.aborted) return
      const url = new URL('/ws/notifications', window.location.origin)
      url.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      url.port = '8001'
      socket = new WebSocket(url)
      socket.onopen = () => {
        void sync()
        if (connectedBefore && /^\/companies\/\d+\/transactions\/?$/.test(location.pathname)) {
          router.refresh()
        }
        connectedBefore = true
        delay = 1000
      }
      socket.onmessage = event => {
        if (controller.signal.aborted || typeof event.data !== 'string') return
        const item = parseNotification(event.data)
        if (!item) return
        if (!item.read_at) announce(item)
        void sync()
      }
      socket.onclose = () => {
        if (controller.signal.aborted) return
        void sync().then(() => {
          if (controller.signal.aborted) return
          retry = setTimeout(connect, delay)
          delay = Math.min(delay * 2, 10000)
        })
      }
    }

    void sync().then(connect)
    const timer = setInterval(refreshVisible, 30000)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      controller.abort()
      clearTimeout(retry)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshVisible)
      socket?.close()
    }
  }, [announce, refresh, router])

  function loadMore() {
    const before = list.next_before
    if (!before) return Promise.resolve()
    return enqueue(async () => {
      const batch = await clientFetch<NotificationList>(`${endpoint}?before=${before}`, { cache: 'no-store' })
      setList(previous => {
        const loaded = new Set(previous.items.map(item => item.id))
        return {
          ...batch,
          items: [...previous.items, ...batch.items.filter(item => !loaded.has(item.id))],
        }
      })
    }, 'Не удалось загрузить историю')
  }

  function markRead(id?: number) {
    if (readingAll || (id !== undefined && pendingReads.current.has(id))) return
    if (id === undefined) setReadingAll(true)
    else pendingReads.current.add(id)

    void enqueue(async () => {
      const { read_at } = await clientPost<{ read_at: string }>(
        `${endpoint}/${id === undefined ? 'read-all' : `${id}/read`}`,
      )
      setList(previous => ({
        ...previous,
        items: previous.items.map(item => !item.read_at && (id === undefined || item.id === id)
          ? { ...item, read_at }
          : item),
      }))
      void refresh()
    }, 'Не удалось отметить уведомления прочитанными').then(() => {
      if (id === undefined) setReadingAll(false)
      else pendingReads.current.delete(id)
    })
  }

  return (
    <NotificationContext.Provider value={{ list, loading, error, readingAll, refresh, loadMore, markRead }}>
      {children}
    </NotificationContext.Provider>
  )
}

const NotificationContext = createContext<{
  list: NotificationList
  loading: boolean
  error: string
  readingAll: boolean
  refresh: () => Promise<void>
  loadMore: () => Promise<void>
  markRead: (id?: number) => void
} | null>(null)

export function useNotifications() {
  const context = useContext(NotificationContext)
  if (!context) throw new Error('useNotifications requires NotificationProvider')
  return context
}
