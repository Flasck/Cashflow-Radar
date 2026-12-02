import { serverFetch } from '@/lib/api-server'
import type { Company } from '@/lib/types'
import ForecastView from './ForecastView'

export const dynamic = 'force-dynamic'

interface ForecastPageProps {
  params: Promise<{ companyId: string }>
}

export default async function ForecastPage({ params }: ForecastPageProps) {
  const { companyId } = await params

  // Server computed today in Europe/Moscow timezone (avoids UTC client hydration mismatch)
  const now = new Date()
  const todayMoscow = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)

  const company = await serverFetch<Company>(`/api/companies/${companyId}`)

  return (
    <main className='app-container'>
      <ForecastView
        company={company}
        todayMoscow={todayMoscow}
      />
    </main>
  )
}
