import { Calculator, Download as DownloadIcon, Eye, FileText, RefreshCw } from 'lucide-react'
import { money, positions } from '../domain/format'
import type { RequestView } from '../domain/scenarios'
import type { Download } from '../hooks/useInvoice'
import s from './Invoice.module.css'

export function SaveButton({ file, compact = false }: { file: Download; compact?: boolean }) {
  const busy = file.state === 'loading'
  const failure = file.state === 'error'
  return (
    <button
      type="button"
      className="primary"
      onClick={file.download}
      aria-disabled={busy}
      aria-busy={busy}
    >
      {failure ? <RefreshCw size={18} /> : <DownloadIcon size={18} strokeWidth={2.1} />}
      {busy ? 'Загружаем…' : failure ? 'Повторить' : 'Скачать счёт'}
      {!busy && !failure && !compact && <span>PDF</span>}
    </button>
  )
}
export function FileStatus({ file }: { file: Download }) {
  return (
    <div role="status" className={file.state === 'error' ? s.error : 'sr-only'}>
      {file.state === 'error'
        ? 'Не удалось скачать счёт. Попробуйте ещё раз.'
        : file.state === 'saved'
          ? 'Скачивание счёта началось.'
          : ''}
    </div>
  )
}
type Props = { view: RequestView; onPreview: () => void; file: Download; floating: boolean }
export function Invoice({ view, onPreview, file, floating }: Props) {
  const { bill, totals } = view
  const count = bill?.lineIds.length ?? totals.matched
  const amount = bill?.amount ?? totals.amount
  const label = bill ? `Счёт ${bill.number}` : 'Стоимость заявки'
  const paid = bill?.payment === 'paid'
  return (
    <>
      <section
        className={s.bill}
        aria-label={label}
        key={bill?.number}
        data-issued={view.mode === 'workspace' && bill?.lineIds.includes(10)}
      >
        <i className={s.doc}>
          {bill ? <FileText size={29} strokeWidth={1.7} /> : <Calculator size={27} />}
        </i>
        <div className={s.id}>
          <h2>{label}</h2>
          <span className={s.payment}>
            {bill ? (
              <>
                <i data-paid={paid} />
                {paid ? 'Оплачен' : 'Не оплачен'}
              </>
            ) : (
              'Счёт пока не выставлен'
            )}
          </span>
        </div>
        <div className={s.cost}>
          {amount !== null ? (
            <>
              <strong>{money(amount)}</strong>
              <span>за {positions(count)}</span>
            </>
          ) : (
            <span>Цена пока неизвестна</span>
          )}
        </div>
        {bill?.file ? (
          <>
            <div className={s.actions}>
              <button
                className={s.eye}
                aria-haspopup="dialog"
                aria-label="Просмотреть счёт"
                title="Просмотреть счёт"
                onClick={onPreview}
              >
                <Eye size={22} />
              </button>
              <SaveButton file={file} />
            </div>
            <div className={s.note}>
              Учебный счёт. Оплачивать не нужно.
              <FileStatus file={file} />
            </div>
          </>
        ) : bill ? (
          <p className={s.sample}>В этом примере PDF недоступен.</p>
        ) : null}
      </section>
      {bill?.file && floating && (
        <div className={s.quick} aria-label="Учебный счёт" role="region">
          <div>
            <strong>{money(bill.amount)}</strong>
            <small>За {positions(count)}</small>
          </div>
          <SaveButton file={file} compact />
          {file.state === 'error' && (
            <span className={s.retry}>Не удалось скачать счёт. Попробуйте ещё раз.</span>
          )}
        </div>
      )}
    </>
  )
}
