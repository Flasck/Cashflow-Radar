'use client'

import { useState } from 'react'
import type {
  Company,
  ForecastResponse,
  DailyAnalyticsResponse,
  DailyAnalyticsItem,
} from '@/lib/types'
import { clientPost, clientFetch, ApiClientError } from '@/lib/api-client'
import ForecastChart from '@/components/ForecastChart'
import Input from '@/components/ui/Input'
import Button from '@/components/ui/Button'

interface ForecastViewProps {
  company: Company
  todayMoscow: string
}

export default function ForecastView({
  company,
  todayMoscow,
}: ForecastViewProps) {
  // Default cutoff is today in Europe/Moscow timezone (computed by server, avoiding UTC client mismatch)
  const [cutoffDate, setCutoffDate] = useState(todayMoscow)
  const [horizonDays, setHorizonDays] = useState<7 | 30>(30)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [forecastResult, setForecastResult] = useState<ForecastResponse | null>(
    null,
  )
  const [historyPoints, setHistoryPoints] = useState<DailyAnalyticsItem[]>([])
  const isStale = forecastResult && (
    forecastResult.history_end !== cutoffDate || forecastResult.forecast.length !== horizonDays
  )

  const handleBuildForecast = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const [year, month, day] = cutoffDate.split('-').map(Number)
      const cutoffUtc = new Date(Date.UTC(year, month - 1, day))
      cutoffUtc.setUTCDate(cutoffUtc.getUTCDate() - 45)
      const fromDateStr = cutoffUtc.toISOString().slice(0, 10)

      const [forecastRes, dailyRes] = await Promise.all([
        clientPost<ForecastResponse>(`/api/companies/${company.id}/forecast`, {
          history_end: cutoffDate,
          horizon_days: horizonDays,
        }),
        clientFetch<DailyAnalyticsResponse>(
          `/api/companies/${company.id}/analytics/daily?date_from=${fromDateStr}&date_to=${cutoffDate}`,
        ),
      ])

      setForecastResult(forecastRes)
      setHistoryPoints(dailyRes.items || [])
    } catch (err) {
      // On failed rerun, clear old result to prevent presenting invalid prior data as current
      setForecastResult(null)

      if (err instanceof ApiClientError) {
        if (err.code === 'INSUFFICIENT_HISTORY') {
          setError(
            'Для построения прогноза требуется минимум 30 календарных дней истории операций.',
          )
        } else {
          setError(err.message || 'Ошибка сервиса прогнозирования')
        }
      } else {
        setError('Сервис прогноза временно недоступен. Попробуйте позже.')
      }
    } finally {
      setLoading(false)
    }
  }

  const getWarningText = (warn: string): string => {
    switch (warn) {
      case 'SHORT_HISTORY':
        return 'История менее 90 дней: прогноз имеет повышенную погрешность и носит предварительный характер.'
      case 'SPARSE_HISTORY':
        return 'Разреженная история: менее 10 дней с ненулевым денежным потоком.'
      case 'CONSTANT_HISTORY':
        return 'Постоянный поток: значения в истории не меняются.'
      case 'HISTORY_TRUNCATED':
        return 'История усечена до последних 1825 календарных дней.'
      default:
        return warn
    }
  }

  return (
    <div>
      <div className='page-header'>
        <h1 className='page-title'>Прогноз</h1>
      </div>

      <form
        onSubmit={handleBuildForecast}
        aria-busy={loading}
        className='form-surface forecast-form'
      >
        <div className='form-toolbar'>
          <div className='form-group'>
            <label className='form-label' htmlFor='cutoffDate'>
              История по дату (МСК)
            </label>
            <Input
              id='cutoffDate'
              type='date'
              required
              max={todayMoscow}
              value={cutoffDate}
              onChange={e => setCutoffDate(e.target.value)}
              disabled={loading}
            />
          </div>

          <fieldset className='choice-field'>
            <legend className='form-label'>Горизонт</legend>
            <div className='row-actions'>
              {([7, 30] as const).map(days => (
                <label key={days} className='choice-option'>
                  <input
                    type='radio'
                    name='horizon'
                    checked={horizonDays === days}
                    onChange={() => setHorizonDays(days)}
                    disabled={loading}
                  />
                  {days} дней
                </label>
              ))}
            </div>
          </fieldset>

          <Button
            type='submit'
            pending={loading}
            pendingLabel='Рассчитываем…'
          >
            Построить прогноз
          </Button>
        </div>

        <details className='plain-disclosure'>
          <summary>Как считается прогноз</summary>
          <p>Берём среднее чистого денежного потока за 7 дней до указанной даты включительно. Дни без операций считаются нулями.</p>
          <p>Последняя операция: {company.last_operation_date || 'нет операций'}. Для расчёта нужно не менее 30 календарных дней истории.</p>
        </details>
      </form>

      {error && (
        <div
          className='notice notice-error'
          role='alert'
          style={{ marginBottom: 'var(--space-4)' }}
        >
          {error}
        </div>
      )}

      {isStale && (
        <div
          className='notice notice-warning'
          style={{ marginBottom: 'var(--space-4)' }}
        >
          Параметры изменились. Постройте прогноз заново.
        </div>
      )}

      {forecastResult &&
        forecastResult.warnings &&
        forecastResult.warnings.length > 0 && (
          <div
            className='notice notice-warning'
            style={{ marginBottom: 'var(--space-4)' }}
          >
            <strong>Ограничения прогноза</strong>
            <ul style={{ margin: 'var(--space-1) 0 0', paddingLeft: '20px' }}>
              {forecastResult.warnings.map((w, idx) => (
                <li key={idx}>{getWarningText(w)}</li>
              ))}
            </ul>
          </div>
        )}

      {forecastResult && (
        <div>
          <ForecastChart
            historyPoints={historyPoints}
            forecastPoints={forecastResult.forecast}
            cutoffDate={forecastResult.history_end}
          />
          <details className='plain-disclosure'>
            <summary>Параметры расчёта</summary>
            <p>Модель: {forecastResult.model} · Валюта: {forecastResult.currency}</p>
            <p>История: {forecastResult.history_start} — {forecastResult.history_end} ({forecastResult.history_days} дн.)</p>
          </details>
        </div>
      )}

    </div>
  )
}
