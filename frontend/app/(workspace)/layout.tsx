import NotificationProvider from '@/components/NotificationProvider'
import ToastProvider from '@/components/ui/ToastProvider'
import { serverFetch } from '@/lib/api-server'
import type { User } from '@/lib/types'

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await serverFetch<User>('/api/auth/me')
  return (
    <ToastProvider key={user.id}>
      <NotificationProvider>{children}</NotificationProvider>
    </ToastProvider>
  )
}
