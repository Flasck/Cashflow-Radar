'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import type { Category, TransactionDirection, Transaction } from '@/lib/types'
import { parseSignedMoney } from '@/lib/money'
import { clientPost, ApiClientError } from '@/lib/api-client'
import Input from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Button from '@/components/ui/Button'
import { useToast } from '@/components/ui/ToastProvider'

interface NewTransactionFormProps {
  companyId: number
  categories: Category[]
  todayMoscow: string
}

export default function NewTransactionForm({
  companyId,
  categories,
  todayMoscow,
}: NewTransactionFormProps) {
  const router = useRouter()
  const notify = useToast()

  const [operationDate, setOperationDate] = useState(todayMoscow)
  const [rawAmount, setRawAmount] = useState('')
  const [direction, setDirection] = useState<TransactionDirection>('inflow')
  const [categoryId, setCategoryId] = useState<string>('')
  const [purpose, setPurpose] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setRawAmount(val)

    if (val.startsWith('+')) {
      setDirection('inflow')
    } else if (val.startsWith('-') || val.startsWith('−')) {
      setDirection('outflow')
    }
  }

  const handleDirectionToggle = (newDir: TransactionDirection) => {
    setDirection(newDir)
    if (
      rawAmount.startsWith('+') ||
      rawAmount.startsWith('-') ||
      rawAmount.startsWith('−')
    ) {
      const rest = rawAmount.slice(1).trim()
      setRawAmount(newDir === 'inflow' ? `+${rest}` : `−${rest}`)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const parsed = parseSignedMoney(rawAmount, direction)
    if (!parsed.ok) {
      setError(parsed.error)
      return
    }

    setLoading(true)

    try {
      await clientPost<Transaction>(
        `/api/companies/${companyId}/transactions`,
        {
          operation_date: operationDate,
          amount: parsed.amount,
          direction: parsed.direction,
          category_id: categoryId ? parseInt(categoryId, 10) : null,
          purpose: purpose.trim() || null,
        },
      )

      notify('Операция добавлена')
      router.push(`/companies/${companyId}/transactions`)
      router.refresh()
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message || 'Ошибка сохранения операции')
      } else {
        setError('Не удалось сохранить операцию')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className='form-surface operation-form'
    >
      <div style={{ marginBottom: 'var(--space-4)' }}>
        <h1
          className='page-title'
          style={{ fontSize: '1.5rem', marginBottom: 'var(--space-1)' }}
        >
          Новая операция
        </h1>
      </div>

      {error && (
        <div
          className='notice notice-error'
          role='alert'
          style={{ marginBottom: 'var(--space-4)' }}
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} aria-busy={loading}>
        <div className='form-group'>
          <label className='form-label' htmlFor='txDate'>
            Дата операции
          </label>
          <Input
            id='txDate'
            type='date'
            required
            max={todayMoscow}
            className='form-input'
            value={operationDate}
            onChange={e => setOperationDate(e.target.value)}
            disabled={loading}
          />
        </div>

        <fieldset className='choice-field form-group'>
          <legend className='form-label'>Тип операции</legend>
          <div className='row-actions'>
            <label className='choice-option'>
              <input type='radio' name='direction' checked={direction === 'inflow'} onChange={() => handleDirectionToggle('inflow')} disabled={loading} />
              Поступление
            </label>
            <label className='choice-option'>
              <input type='radio' name='direction' checked={direction === 'outflow'} onChange={() => handleDirectionToggle('outflow')} disabled={loading} />
              Выплата
            </label>
          </div>
        </fieldset>

        <div className='form-group'>
          <label className='form-label' htmlFor='txAmount'>Сумма, ₽</label>
          <Input
            id='txAmount'
            type='text'
            inputMode='decimal'
            required
            className='form-input'
            placeholder={direction === 'inflow' ? '+15 000,00' : '−15 000,00'}
            value={rawAmount}
            onChange={handleAmountChange}
            disabled={loading}
            style={{
              fontSize: '1.125rem',
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
            }}
          />
        </div>

        <div className='form-group'>
          <label className='form-label' htmlFor='txCategory'>
            Категория
          </label>
          <Select
            id='txCategory'
            className='form-select'
            value={categoryId}
            onChange={e => setCategoryId(e.target.value)}
            disabled={loading}
          >
            <option value=''>Без категории</option>
            {categories.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>

        <div className='form-group'>
          <label className='form-label' htmlFor='txPurpose'>
            Назначение
          </label>
          <Input
            id='txPurpose'
            type='text'
            maxLength={500}
            className='form-input'
            placeholder='Например, аренда офиса'
            value={purpose}
            onChange={e => setPurpose(e.target.value)}
            disabled={loading}
          />
        </div>

        <div className='row-actions'>
          <Button
            type='submit'
            className='btn btn-primary'
            style={{ minWidth: '140px' }}
            pending={loading}
            pendingLabel='Сохранение…'
          >
            Сохранить
          </Button>
          <Link
            href={`/companies/${companyId}/transactions`}
            className='btn btn-secondary'
          >
            Отмена
          </Link>
        </div>
      </form>
    </div>
  )
}
