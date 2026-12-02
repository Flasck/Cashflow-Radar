'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import type {
  ImportPreviewResponse,
  ImportCommitResponse,
  ImportCommitRow,
  TransactionDirection,
} from '@/lib/types'
import { clientUpload, clientPost, ApiClientError } from '@/lib/api-client'
import { formatMoneyRub } from '@/lib/money'
import Input from '@/components/ui/Input'
import Button from '@/components/ui/Button'

interface ImportFlowProps {
  companyId: number
}

export default function ImportFlow({ companyId }: ImportFlowProps) {
  const router = useRouter()

  const [step, setStep] = useState<'upload' | 'preview' | 'success'>('upload')
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [previewData, setPreviewData] = useState<ImportPreviewResponse | null>(
    null,
  )
  const [commitResult, setCommitResult] = useState<ImportCommitResponse | null>(
    null,
  )

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0]
      if (selected.size > 5 * 1024 * 1024) {
        setFile(null)
        e.target.value = ''
        setError('Файл превышает допустимый размер 5 МБ')
        return
      }
      setFile(selected)
      setError(null)
    } else {
      setFile(null)
    }
  }

  const handleUploadPreview = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!file) {
      setError('Выберите файл для загрузки')
      return
    }

    setLoading(true)
    setError(null)

    const formData = new FormData()
    formData.append('file', file)

    try {
      const res = await clientUpload<ImportPreviewResponse>(
        `/api/companies/${companyId}/imports/preview`,
        formData,
      )
      setPreviewData(res)
      setStep('preview')
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message || 'Ошибка обработки файла на сервере')
      } else {
        setError('Не удалось загрузить файл на проверку')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleCommit = async () => {
    if (
      !previewData ||
      !previewData.can_commit ||
      previewData.summary.error_rows > 0
    ) {
      setError('Нельзя подтвердить импорт файла с ошибками')
      return
    }

    setLoading(true)
    setError(null)

    const payloadRows: ImportCommitRow[] = previewData.rows.map(r => ({
      operation_date: r.operation_date,
      amount: r.amount,
      direction: r.direction as TransactionDirection,
      category: r.category,
      purpose: r.purpose,
    }))

    try {
      const res = await clientPost<ImportCommitResponse>(
        `/api/companies/${companyId}/imports/commit`,
        { rows: payloadRows },
      )
      setCommitResult(res)
      setStep('success')
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message || 'Ошибка сохранения импортированных записей')
      } else {
        setError(
          'Не удалось сохранить данные. Проверьте список операций перед повторной отправкой.',
        )
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <div className='page-header'>
        <h1 className='page-title'>Импорт выписки</h1>
        {step !== 'success' && <Link href={`/companies/${companyId}/transactions`}>В журнал</Link>}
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

      {step === 'upload' && (
        <div className='form-surface'>
          <form onSubmit={handleUploadPreview} aria-busy={loading}>
            <div className='form-group'>
              <label className='form-label' htmlFor='importFile'>
                Файл выписки
              </label>
              <Input
                id='importFile'
                type='file'
                accept='.csv, .xlsx, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, text/csv'
                onChange={handleFileChange}
                aria-describedby='importFileHint'
                disabled={loading}
              />
              <span id='importFileHint' className='form-hint'>CSV или XLSX · до 5 МБ и 5 000 строк</span>
            </div>

            <Button
              type='submit'
              pending={loading}
              pendingLabel='Проверяем файл…'
              disabled={!file}
            >
              Проверить файл
            </Button>
          </form>
          <div className='row-actions import-templates'>
            <span className='muted'>Шаблон:</span>
            <a href={`/api/companies/${companyId}/imports/template?format=csv`} download='cashflow_template.csv'>CSV</a>
            <a href={`/api/companies/${companyId}/imports/template?format=xlsx`} download='cashflow_template.xlsx'>XLSX</a>
          </div>
          <details className='plain-disclosure'>
            <summary>Требования к файлу</summary>
            <p>CSV в UTF-8 или XLSX с листом <code>transactions</code>.</p>
            <p>Обязательные колонки: <code>date</code> (ГГГГ-ММ-ДД или дата Excel) и <code>amount</code> (отрицательная сумма — выплата).</p>
            <p>Необязательные: <code>direction</code> (<code>inflow</code> / <code>outflow</code>), <code>category</code> (недостающие категории создаются при импорте), <code>purpose</code>.</p>
          </details>
        </div>
      )}

      {/* STEP 2: PREVIEW */}
      {step === 'preview' && previewData && (
        <div className='form-surface'>
          <div className='operation-heading'>
            <div>
              <h2 style={{ fontSize: '1.125rem', margin: 0 }}>
                Проверка операций
              </h2>
              <span className='muted'>{file?.name}</span>
            </div>
            <button
              type='button'
              className='btn btn-secondary'
              onClick={() => {
                setStep('upload')
                setFile(null)
                setPreviewData(null)
                setError(null)
              }}
              disabled={loading}
              style={{ fontSize: '0.8125rem', padding: '6px 12px' }}
            >
              Выбрать другой файл
            </button>
          </div>

          <div className='totals-ribbon journal-totals'>
            <div className='totals-item'>
              <span className='totals-label'>Поступления</span>
              <span className='totals-value amount-inflow'>
                {formatMoneyRub(previewData.summary.total_inflow, 'inflow')}
              </span>
            </div>
            <div className='totals-item'>
              <span className='totals-label'>Выплаты</span>
              <span className='totals-value amount-outflow'>
                {formatMoneyRub(previewData.summary.total_outflow, 'outflow')}
              </span>
            </div>
          </div>

          {/* New categories notice */}
          {previewData.new_categories &&
            previewData.new_categories.length > 0 && (
              <div
                className='notice notice-warning'
                style={{ marginBottom: 'var(--space-4)' }}
              >
                <strong>
                  Будут созданы новые категории (
                  {previewData.new_categories.length}):
                </strong>{' '}
                {previewData.new_categories.join(', ')}
              </div>
            )}

          {/* Blocking error banner */}
          {(!previewData.can_commit ||
            (previewData.errors && previewData.errors.length > 0)) && (
            <div
              className='notice notice-error'
              style={{ marginBottom: 'var(--space-4)' }}
            >
              <p style={{ margin: 0, fontWeight: 600 }}>
                В файле обнаружены ошибки ({previewData.errors.length}). Импорт
                заблокирован:
              </p>
              <ul style={{ margin: 'var(--space-2) 0 0', paddingLeft: '20px' }}>
                {previewData.errors.map((errItem, idx) => (
                  <li key={idx}>
                    {errItem.row_number > 0
                      ? `Строка ${errItem.row_number}${errItem.column ? ` (${errItem.column})` : ''}: ${errItem.message}`
                      : errItem.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Rows preview table or empty state */}
          {previewData.rows.length === 0 ? (
            <div
              style={{
                padding: 'var(--space-4)',
                textAlign: 'center',
                color: 'var(--color-muted)',
                backgroundColor: 'var(--color-paper)',
                borderRadius: 'var(--radius-field)',
                border: '1px solid var(--color-rule)',
                marginBottom: 'var(--space-4)',
              }}
            >
              Строки операций не обнаружены в файле.
            </div>
          ) : (
            <div
              className='ledger-wrapper'
              tabIndex={0}
              role='region'
              aria-label='Строки из файла'
              style={{
                maxHeight: '360px',
                overflowY: 'auto',
                marginBottom: 'var(--space-4)',
                borderRadius: 'var(--radius-field)',
                border: '1px solid var(--color-rule)',
              }}
            >
              <table className='ledger-table import-preview-table'>
                <thead>
                  <tr>
                    <th>Операция</th>
                    <th className='num-cell'>Сумма</th>
                  </tr>
                </thead>
                <tbody>
                  {previewData.rows.map(row => {
                    const isValidDirection =
                      row.direction === 'inflow' || row.direction === 'outflow'
                    const showFormatted = row.is_valid && isValidDirection
                    const directionLabel = row.direction === 'inflow' ? 'Поступление' : 'Выплата'

                    return (
                      <tr
                        key={row.row_number}
                        style={{
                          backgroundColor: !row.is_valid
                            ? 'var(--color-error-surface)'
                            : undefined,
                        }}
                      >
                        <td className='journal-operation'>
                          {row.purpose || (showFormatted ? directionLabel : '—')}
                          <span className='muted'>
                            {[`Строка ${row.row_number}`, row.operation_date, row.category]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          {!row.is_valid && (
                            <span className='form-error'>{row.errors?.join('; ') || 'Ошибка'}</span>
                          )}
                        </td>
                        <td
                          className={`num-cell ${showFormatted ? (row.direction === 'inflow' ? 'amount-inflow' : 'amount-outflow') : ''}`}
                        >
                          {showFormatted ? (
                            formatMoneyRub(
                              row.amount,
                              row.direction as TransactionDirection,
                            )
                          ) : (
                            <span
                              style={{
                                color: 'var(--color-error)',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {row.amount}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className='row-actions'>
            <Button
              type='button'
              className='btn btn-primary'
              pending={loading}
              pendingLabel='Импортируем…'
              disabled={!previewData.can_commit}
              onClick={handleCommit}
              style={{ minWidth: '180px' }}
            >
              Добавить в журнал
            </Button>
            <span
              style={{ fontSize: '0.8125rem', color: 'var(--color-muted)' }}
            >
              Готово строк: {previewData.summary.valid_rows} из {previewData.summary.total_rows}. Повторный импорт создаст дубликаты.
            </span>
          </div>
        </div>
      )}

      {/* STEP 3: SUCCESS */}
      {step === 'success' && commitResult && (
        <div className='form-surface' role='status'>
          <h2
            style={{
              fontSize: '1.25rem',
              color: 'var(--color-inflow)',
              marginTop: 0,
              marginBottom: 'var(--space-2)',
            }}
          >
            Импорт завершён
          </h2>
          <p
            style={{
              color: 'var(--color-ink)',
              marginBottom: 'var(--space-4)',
              fontSize: '0.9375rem',
            }}
          >
            Добавлено операций: <strong>{commitResult.imported_count}</strong>.
            {commitResult.created_categories_count > 0 && (
              <>
                {' '}
                Создано новых категорий:{' '}
                <strong>{commitResult.created_categories_count}</strong>.
              </>
            )}
          </p>
          <button
            type='button'
            className='btn btn-primary'
            onClick={() => {
              router.push(`/companies/${companyId}/transactions`)
              router.refresh()
            }}
          >
            Перейти в журнал операций
          </button>
        </div>
      )}
    </div>
  )
}
