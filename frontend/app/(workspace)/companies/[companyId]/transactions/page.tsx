import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { serverFetch, ApiServerError } from '@/lib/api-server'
import type {
  Company,
  TransactionsResponse,
  DailyAnalyticsResponse,
  CategoriesAnalyticsResponse,
  Category,
} from '@/lib/types'
import { formatMoneyRub, formatNetCfRub } from '@/lib/money'
import DailyChart from '@/components/DailyChart'
import CategoryBreakdown from '@/components/CategoryBreakdown'
import DailySummary from '@/components/DailySummary'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'

export const dynamic = 'force-dynamic'

interface TransactionsPageProps {
  params: Promise<{ companyId: string }>
  searchParams: Promise<{
    date_from?: string
    date_to?: string
    direction?: string
    category_id?: string
    uncategorized?: string
    page?: string
  }>
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/
const dateLabel = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeZone: 'UTC',
})

function isCalendarDate(value: string | undefined): value is string {
  if (!value || !DATE_REGEX.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export default async function TransactionsPage({
  params,
  searchParams,
}: TransactionsPageProps) {
  const { companyId } = await params
  const sParams = await searchParams

  // Europe/Moscow current month dates
  const now = new Date()
  const moscowDateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)

  const [currentYear, currentMonth] = moscowDateStr.split('-')
  const lastDayOfMonth = new Date(
    Number(currentYear),
    Number(currentMonth),
    0,
  ).getDate()

  let dateFrom =
    isCalendarDate(sParams.date_from)
      ? sParams.date_from
      : `${currentYear}-${currentMonth}-01`

  let dateTo =
    isCalendarDate(sParams.date_to)
      ? sParams.date_to
      : `${currentYear}-${currentMonth}-${String(lastDayOfMonth).padStart(2, '0')}`

  if (dateFrom > dateTo) {
    const temp = dateFrom
    dateFrom = dateTo
    dateTo = temp
  }

  const direction =
    sParams.direction === 'inflow' || sParams.direction === 'outflow'
      ? sParams.direction
      : ''

  // Sentinel normalization: __uncat__ vs uncategorized vs valid integer category_id
  const isUncategorized =
    sParams.uncategorized === 'true' || sParams.category_id === '__uncat__'
  const validCategoryId =
    !isUncategorized && sParams.category_id && /^\d+$/.test(sParams.category_id)
      ? sParams.category_id
      : ''
  const hasFilters = Boolean(
    sParams.date_from || sParams.date_to || direction || validCategoryId ||
      isUncategorized,
  )

  const rawPage = parseInt(sParams.page || '1', 10)
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1
  const pageSize = 50

  const txQuery = new URLSearchParams()
  txQuery.set('date_from', dateFrom)
  txQuery.set('date_to', dateTo)
  if (direction) txQuery.set('direction', direction)
  if (isUncategorized) {
    txQuery.set('uncategorized', 'true')
  } else if (validCategoryId) {
    txQuery.set('category_id', validCategoryId)
  }
  txQuery.set('page', String(page))
  txQuery.set('page_size', String(pageSize))

  // Analytics query string (no pagination)
  const analyticsQuery = new URLSearchParams()
  analyticsQuery.set('date_from', dateFrom)
  analyticsQuery.set('date_to', dateTo)
  if (direction) analyticsQuery.set('direction', direction)
  if (isUncategorized) {
    analyticsQuery.set('uncategorized', 'true')
  } else if (validCategoryId) {
    analyticsQuery.set('category_id', validCategoryId)
  }

  let company: Company | null = null
  let txData: TransactionsResponse = {
    items: [],
    total: 0,
    page: 1,
    page_size: pageSize,
  }
  let dailyData: DailyAnalyticsResponse = {
    items: [],
    totals: { inflow: '0.00', outflow: '0.00', net_cash_flow: '0.00' },
  }
  let catData: CategoriesAnalyticsResponse = { items: [] }
  let categories: Category[] = []
  let loadError: string | null = null

  try {
    const [compRes, txRes, dailyRes, catRes, categoriesRes] = await Promise.all(
      [
        serverFetch<Company>(`/api/companies/${companyId}`),
        serverFetch<TransactionsResponse>(
          `/api/companies/${companyId}/transactions?${txQuery.toString()}`,
        ),
        serverFetch<DailyAnalyticsResponse>(
          `/api/companies/${companyId}/analytics/daily?${analyticsQuery.toString()}`,
        ),
        serverFetch<CategoriesAnalyticsResponse>(
          `/api/companies/${companyId}/analytics/categories?${analyticsQuery.toString()}`,
        ),
        serverFetch<Category[]>(`/api/companies/${companyId}/categories`),
      ],
    )

    company = compRes
    txData = txRes
    dailyData = dailyRes
    catData = catRes
    categories = categoriesRes
  } catch (err) {
    unstable_rethrow(err)
    if (err instanceof ApiServerError) {
      loadError = err.message || `Ошибка сервера (${err.status})`
    } else {
      loadError = 'Не удалось загрузить данные журнала операций'
    }
  }

  const canEdit = company
    ? company.role === 'owner' || company.role === 'treasurer'
    : false
  const categoryMap = new Map<number, string>()
  categories.forEach(c => categoryMap.set(c.id, c.name))

  const totalPages = Math.max(1, Math.ceil(txData.total / pageSize))

  const createPageUrl = (targetPage: number) => {
    const p = new URLSearchParams()
    if (sParams.date_from) p.set('date_from', sParams.date_from)
    if (sParams.date_to) p.set('date_to', sParams.date_to)
    if (direction) p.set('direction', direction)
    if (isUncategorized) {
      p.set('uncategorized', 'true')
    } else if (validCategoryId) {
      p.set('category_id', validCategoryId)
    }
    p.set('page', String(targetPage))
    return `/companies/${companyId}/transactions?${p.toString()}`
  }

  return (
    <main className='app-container'>
      <div className='page-header'>
        <h1 className='page-title'>Журнал операций</h1>

        {canEdit && (
          <div className='row-actions'>
            <Link
              href={`/companies/${companyId}/import`}
              className='btn btn-secondary'
            >
              Импорт
            </Link>
            <Link
              href={`/companies/${companyId}/transactions/new`}
              className='btn btn-primary'
            >
              Добавить операцию
            </Link>
          </div>
        )}
      </div>

      {loadError && (
        <div
          className='notice notice-error'
          role='alert'
          style={{ marginBottom: 'var(--space-4)' }}
        >
          {loadError}
        </div>
      )}

      <details className='plain-disclosure journal-disclosure' open={hasFilters}>
        <summary>
          Фильтры <span className='muted'>{dateLabel.formatRange(new Date(dateFrom), new Date(dateTo))}</span>
        </summary>
        <form method='GET' className='toolbar journal-filters'>
          <div className='form-group'>
            <label className='form-label' htmlFor='filter-from'>С даты</label>
            <Input id='filter-from' type='date' name='date_from' defaultValue={dateFrom} />
          </div>
          <div className='form-group'>
            <label className='form-label' htmlFor='filter-to'>По дату</label>
            <Input id='filter-to' type='date' name='date_to' defaultValue={dateTo} />
          </div>
          <div className='form-group'>
            <label className='form-label' htmlFor='filter-direction'>Тип</label>
            <Select id='filter-direction' name='direction' defaultValue={direction}>
              <option value=''>Все типы</option>
              <option value='inflow'>Поступления</option>
              <option value='outflow'>Выплаты</option>
            </Select>
          </div>
          <div className='form-group'>
            <label className='form-label' htmlFor='filter-category'>Категория</label>
            <Select id='filter-category' name='category_id' defaultValue={isUncategorized ? '__uncat__' : validCategoryId}>
              <option value=''>Все категории</option>
              <option value='__uncat__'>Без категории</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </div>
          <div className='row-actions'>
            <button type='submit' className='btn btn-secondary'>Применить</button>
            {hasFilters && <Link href={`/companies/${companyId}/transactions`}>Сбросить</Link>}
          </div>
        </form>
      </details>

      {!loadError && (
        <div className='totals-ribbon journal-totals'>
          <div className='totals-item'>
            <span className='totals-label'>Поступления</span>
            <span className='totals-value amount-inflow'>
              {formatMoneyRub(dailyData.totals.inflow, 'inflow')}
            </span>
          </div>

          <div className='totals-item'>
            <span className='totals-label'>Выплаты</span>
            <span className='totals-value amount-outflow'>
              {formatMoneyRub(dailyData.totals.outflow, 'outflow')}
            </span>
          </div>

          <div className='totals-item'>
            <span className='totals-label'>Чистый поток</span>
            <span className='totals-value'>
              {formatNetCfRub(dailyData.totals.net_cash_flow)}
            </span>
          </div>
        </div>
      )}

      {!loadError && txData.items.length === 0 && (
        <p className='muted'>{txData.total > 0 ? 'На этой странице нет операций.' : 'За выбранный период операций нет.'}</p>
      )}

      {txData.items.length > 0 && (
        <div className='ledger-wrapper'>
          <table className='ledger-table journal-table' aria-label='Операции за выбранный период'>
            <thead>
              <tr>
                <th>Дата</th>
                <th>Операция</th>
                <th className='num-cell'>Сумма</th>
              </tr>
            </thead>
            <tbody>
              {txData.items.map(tx => {
                const categoryName = tx.category_id
                  ? categoryMap.get(tx.category_id) || 'Категория удалена'
                  : null
                const isInflow = tx.direction === 'inflow'
                const description = tx.purpose || (isInflow ? 'Поступление' : 'Выплата')
                const formattedDate = dateLabel.format(new Date(tx.operation_date))

                return (
                  <tr key={tx.id}>
                    <td className='journal-date'>
                      <time dateTime={tx.operation_date}>
                        {formattedDate}
                      </time>
                    </td>
                    <td className='journal-operation'>
                      <time className='journal-mobile-date' dateTime={tx.operation_date}>
                        {formattedDate}
                      </time>
                      {canEdit ? (
                        <Link href={`/companies/${companyId}/transactions/${tx.id}`}>
                          {description}
                        </Link>
                      ) : description}
                      {categoryName && <span className='muted'>{categoryName}</span>}
                    </td>
                    <td
                      className={`num-cell ${isInflow ? 'amount-inflow' : 'amount-outflow'}`}
                    >
                      {formatMoneyRub(tx.amount, tx.direction)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loadError && (totalPages > 1 || page > 1) && (
        <nav className='row-actions journal-pagination' aria-label='Страницы журнала'>
          {page > 1 && <Link href={createPageUrl(Math.min(page - 1, totalPages))} className='btn btn-secondary'>Назад</Link>}
          <span className='muted'>Страница {page} из {totalPages}</span>
          {page < totalPages && <Link href={createPageUrl(page + 1)} className='btn btn-secondary'>Далее</Link>}
        </nav>
      )}

      {!loadError && dailyData.items.length > 0 && (
        <details className='plain-disclosure journal-disclosure journal-analysis'>
          <summary>Аналитика за период</summary>
          <DailyChart
            key={`daily:${companyId}:${analyticsQuery}`}
            items={dailyData.items}
            companyId={companyId}
            filters={analyticsQuery.toString()}
            categories={categories}
            canEdit={canEdit}
          />
          <CategoryBreakdown key={`categories:${companyId}:${analyticsQuery}`} items={catData.items} />
          <DailySummary items={dailyData.items} />
        </details>
      )}
    </main>
  )
}
