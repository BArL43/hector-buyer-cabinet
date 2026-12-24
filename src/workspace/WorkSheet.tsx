import { type ReactNode } from 'react'
import { Check, RotateCcw, FileText, MessageCircle } from 'lucide-react'
import type { Item } from '../domain/schema'
import { invoiceDate, type Command, type Workspace } from '../domain/workspace'
import { money } from '../domain/format'
import type { Download } from '../hooks/useInvoice'
import { Sheet } from '../components/Sheet'
import { FileStatus, SaveButton } from '../components/Invoice'
import { Payer, Preview, Product } from '../components/Panels'
import { Timeline, nextStep } from '../components/Progress'
import type { Send } from './useWorkspace'
import s from './Work.module.css'

const titles = {
  payer: 'Реквизиты плательщика',
  steps: 'Ход заявки',
  question: 'Выбор материала',
  ask: 'Уточнить материал',
  issue: 'Выставить новый счёт',
  pay: 'Отметить оплату',
  reset: 'Начать заново?',
  history: 'История заявки',
}
export type Dialog = keyof typeof titles | 'preview' | Item
type Props = {
  which: Dialog
  data: Workspace
  file: Download
  send: Send
  pending: Command['action'] | null
  close: () => void
  open: (which: Dialog) => void
  children: ReactNode
}

const time = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})
function BillReview({ data }: { data: Workspace }) {
  const { view, issuedAt } = data
  return (
    <div className={s.review}>
      <p>
        {issuedAt
          ? `От ${invoiceDate(issuedAt)} · Взамен DEMO-853933`
          : `Новый номер · ${data.nextNumber}`}
      </p>
      <strong>{view.payer.name}</strong>
      <div className={s.billRows}>
        {view.items.map((row) => (
          <div key={row.id}>
            <span>
              {row.supplierName}
              <small>
                {row.quantity} {row.unit} × {money(row.unitPriceKopecks!)}
              </small>
            </span>
            <strong>{money(row.lineTotalKopecks!)}</strong>
          </div>
        ))}
      </div>
      <div className={s.sum}>
        <span>Итого за 10 позиций</span>
        <strong>{money(view.totals.amount!)}</strong>
      </div>
    </div>
  )
}

export function WorkSheet({ which, data, file, send, pending, open, close, children }: Props) {
  const { view, issuedAt } = data
  const bill = view.bill!
  const title =
    typeof which === 'object'
      ? `Позиция № ${which.id}`
      : which === 'preview'
        ? `Счёт ${bill.number}`
        : titles[which]
  const confirm = (cmd: Command, label: string) => (
    <button type="button" className="primary" disabled={!!pending} onClick={() => send(cmd)}>
      {pending ? 'Сохраняем…' : label}
    </button>
  )
  return (
    <Sheet title={title} wide={which === 'preview' || which === 'issue'} onClose={close}>
      {(dismiss) => (
        <div className={s.dialog}>
          {typeof which === 'object' && <Product item={which} view={view} />}
          {which === 'payer' && <Payer payer={view.payer} />}
          {which === 'steps' && (
            <>
              <Timeline phase={view.phase} />
              <p>{nextStep(view)}</p>
              {view.phase === 'question' ? (
                <button className="primary" onClick={() => open('question')}>
                  К вопросу
                </button>
              ) : (
                <button className="primary" onClick={dismiss}>
                  Понятно
                </button>
              )}
            </>
          )}
          {which === 'preview' &&
            (issuedAt ? (
              <>
                <p>Учебный документ. Не оплачивайте его.</p>
                <BillReview data={data} />
                <SaveButton file={file} />
                <FileStatus file={file} />
              </>
            ) : (
              <Preview file={file} bill={bill} />
            ))}
          {which === 'history' && (
            <>
              {data.history.length ? (
                <>
                  <p>Последние действия · время МСК</p>
                  <ol className={s.history}>
                    {data.history.map((event, i) => (
                      <li key={i}>
                        <Check size={16} />
                        <span>{event.text}</span>
                        <time>{time.format(event.at)}</time>
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <p>Подобраны 9 позиций. Здесь появятся вопросы, ответы и изменения предложения.</p>
              )}
              <a className={s.original} href="/materials/invoice-demo.pdf" download>
                <FileText size={17} /> Исходный счёт за 9 позиций · PDF
              </a>
              <button className="primary" onClick={() => open('reset')}>
                <RotateCcw size={17} />
                Начать заново
              </button>
            </>
          )}
          {(which === 'ask' || which === 'question') && (
            <>
              <div className={s.label}>
                <MessageCircle size={18} />
                Тройник DN160/110 45° · 4 шт.
              </div>
              <h3>Какой материал подходит для тройника?</h3>
              {which === 'ask' ? (
                <>
                  <p>
                    В кабинете покупателя появятся два варианта ответа — ПВХ и полипропилен. До
                    ответа подбор приостановится.
                  </p>
                  {confirm({ action: 'ask' }, 'Задать вопрос')}
                </>
              ) : (
                <>
                  {confirm({ action: 'answer', material: 'pvc' }, 'ПВХ')}
                  <button
                    className={s.secondary}
                    disabled={!!pending}
                    onClick={() => send({ action: 'answer', material: 'pp' })}
                  >
                    Полипропилен
                  </button>
                </>
              )}
              <p className={s.detail}>
                Демо в этом браузере. Сообщения в компанию не отправляются.
              </p>
            </>
          )}
          {which === 'issue' && (
            <>
              <p>
                Проверьте состав. Счёт заменит DEMO-853933 за 9 позиций. После выпуска
                редактирование закроется.
              </p>
              <BillReview data={data} />
              <p>Учебный документ. Оплачивать его нельзя.</p>
              {confirm({ action: 'issue' }, 'Выпустить учебный PDF')}
            </>
          )}
          {which === 'pay' && (
            <>
              <p>
                Счёт {bill.number} на {money(bill.amount)} получит статус «Оплачен» в обеих
                вкладках.
              </p>
              <p>Это демонстрация. Платежа и списания денег не будет.</p>
              {confirm({ action: 'pay' }, 'Подтвердить отметку')}
            </>
          )}
          {which === 'reset' && (
            <>
              <p>
                В обеих вкладках снова будут 9 позиций на 131 786 ₽. Ответы, история и новый счёт
                этой рабочей копии удалятся.
              </p>
              <p>Исходная заявка и другие примеры сохранятся.</p>
              {confirm({ action: 'reset' }, 'Сбросить рабочую копию')}
            </>
          )}
          {typeof which === 'string' && ['ask', 'issue', 'pay', 'reset'].includes(which) && (
            <button className={s.secondary} disabled={!!pending} onClick={dismiss}>
              Отмена
            </button>
          )}
          {children}
        </div>
      )}
    </Sheet>
  )
}
