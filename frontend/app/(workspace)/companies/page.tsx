import Link from 'next/link'
import { serverFetch } from '@/lib/api-server'
import type { Company } from '@/lib/types'
import { roleLabels } from '@/lib/labels'
import AppFrame from '@/components/AppFrame'
import CreateCompanySection from './CreateCompanySection'

export const dynamic = 'force-dynamic'

export default async function CompaniesPage() {
  const companies = await serverFetch<Company[]>('/api/companies')

  return (
    <AppFrame>
      <main
        className='app-container'
        style={{ flex: 1, paddingBottom: 'var(--space-6)' }}
      >
        <div className='page-header'>
          <h1 className='page-title'>Компании</h1>
          <CreateCompanySection />
        </div>

        {companies.length === 0 ? (
          <div
            style={{
              padding: 'var(--space-6)',
              textAlign: 'center',
              backgroundColor: 'var(--color-paper-2)',
              borderRadius: 'var(--radius-surface)',
              border: '1px solid var(--color-rule)',
            }}
          >
            <h2
              style={{
                fontSize: '1.25rem',
                marginTop: 0,
                marginBottom: 'var(--space-2)',
              }}
            >
              У вас пока нет доступных компаний
            </h2>
            <p
              style={{
                color: 'var(--color-muted)',
                maxWidth: '480px',
                margin: '0 auto var(--space-4)',
              }}
            >
              Создайте компанию для учёта денежных потоков или примите
              приглашение от владельца.
            </p>
            <Link href='/invitations' className='btn btn-secondary'>
              Посмотреть приглашения
            </Link>
          </div>
        ) : (
          <ul className='companies-list' aria-label='Ваши компании'>
            {companies.map(company => (
              <li key={company.id}>
                <Link href={`/companies/${company.id}/transactions`} aria-label={company.name}>
                  <span>{company.name}</span>
                  <span className='muted'>{roleLabels[company.role]}</span>
                  <span aria-hidden='true'>→</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </AppFrame>
  )
}
