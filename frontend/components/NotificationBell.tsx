'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { useNotifications } from './NotificationProvider'

const timestamp = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'short',
})

export function UnreadCount({ count }: { count: number }) {
  return count > 0 && (
    <span className='nav-count' aria-label={`Непрочитанных: ${count}`}>
      {count > 99 ? '99+' : count}
    </span>
  )
}

export default function NotificationBell() {
  const { list, loading, error, readingAll, refresh, loadMore, markRead } = useNotifications()
  const [open, setOpen] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const total = Object.values(list.unread_by_company).reduce((sum, count) => sum + count, 0)

  useEffect(() => {
    if (!open) return

    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [open])

  return (
    <div className='notification-center' ref={root}>
      <button
        ref={trigger}
        type='button'
        className='btn btn-secondary notification-trigger'
        aria-label={total ? `Уведомления: ${total} непрочитанных` : 'Уведомления'}
        aria-expanded={open}
        aria-controls={panelId}
        title='Уведомления'
        onClick={() => {
          setOpen(!open)
          if (!open) void refresh()
        }}
      >
        <svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.6' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
          <path d='M18 8a6 6 0 0 0-12 0c0 5-1.5 6.5-3 8h18c-1.5-1.5-3-3-3-8M10 20a2 2 0 0 0 4 0' />
        </svg>
        <UnreadCount count={total} />
      </button>
      <section id={panelId} className='notification-panel' aria-labelledby={`${panelId}-title`} hidden={!open}>
        {open && (
          <>
            <header className='notification-panel-header'>
              <h2 id={`${panelId}-title`}>Уведомления</h2>
              <button type='button' className='notification-action' disabled={!total || readingAll} onClick={() => markRead()}>
                Прочитать все
              </button>
            </header>
            {error && (
              <div className='notification-state' role='status'>
                {error}{' '}
                <button type='button' className='notification-action' onClick={() => void refresh()}>Обновить</button>
              </div>
            )}
            <div className='notification-scroll'>
              {!error && list.items.length === 0 && (
                <p className='notification-state' role='status'>{loading ? 'Загрузка…' : 'Пока нет уведомлений'}</p>
              )}
              {list.items.length > 0 && (
                <ul className='notification-list'>
                  {list.items.map(item => (
                    <li key={item.id}>
                      <Link
                        className='notification-row'
                        data-unread={item.read_at === null}
                        href={`/companies/${item.company_id}/transactions`}
                        onPointerEnter={event => {
                          if (event.pointerType === 'mouse' && !item.read_at) markRead(item.id)
                        }}
                        onClick={() => {
                          if (!item.read_at) markRead(item.id)
                          setOpen(false)
                        }}
                      >
                        <span className='notification-dot' aria-hidden='true' />
                        <span className='notification-copy'>
                          {!item.read_at && <span className='sr-only'>Непрочитанное</span>}
                          <strong>{item.company_name}</strong>
                          <span>{item.message}</span>
                          <time dateTime={item.occurred_at}>{timestamp.format(new Date(item.occurred_at))}</time>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {list.next_before && (
                <button
                  type='button'
                  className='notification-action notification-more'
                  disabled={loadingMore}
                  onClick={() => {
                    setLoadingMore(true)
                    void loadMore().finally(() => setLoadingMore(false))
                  }}
                >
                  {loadingMore ? 'Загрузка…' : 'Показать ещё'}
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
