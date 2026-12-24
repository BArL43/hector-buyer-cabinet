import { useState, useRef, useLayoutEffect } from 'react'
import {
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  Check,
  CheckCheck,
  CircleCheck,
  ClipboardCheck,
  Clock3,
  MessageCircle,
  PackageSearch,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { OrderControls } from '../hooks/useOrder'
import {
  documentUrl,
  examples,
  type Answer,
  type Bill,
  type RequestView,
  type Scenario,
} from '../domain/scenarios'
import { isOffer, type Item } from '../domain/schema'
import { money, productName } from '../domain/format'
import type { Download } from '../hooks/useInvoice'
import { Sheet } from './Sheet'
import { ProductArt } from './ProductArt'
import { FileStatus, SaveButton } from './Invoice'
import { waitingText } from './Products'
import { Timeline, nextStep } from './Progress'
import s from './Panels.module.css'

export type Panel = 'demo' | 'payer' | 'copy' | 'preview' | 'steps' | 'question' | Item
interface Props {
  panel: Panel
  view: RequestView
  controls: OrderControls
  file: Download
  onClose: () => void
  open: (p: Panel) => void
}

export function Payer({ payer: p }: Pick<RequestView, 'payer'>) {
  return (
    <>
      <div className={s.feature}>
        <i>
          <Building2 size={23} />
        </i>
        <strong>{p.name}</strong>
      </div>
      <dl className={s.specs}>
        <dt>ИНН</dt>
        <dd>{p.inn}</dd>
        <dt>КПП</dt>
        <dd>{p.kpp}</dd>
        <dt>Адрес</dt>
        <dd>{p.address}</dd>
        <dt>Почта</dt>
        <dd>{p.email}</dd>
      </dl>
      <p className={s.caption}>Учебные реквизиты. Не используйте их для оплаты.</p>
    </>
  )
}

const icons = {
  original: PackageSearch,
  received: ClipboardCheck,
  selection: Clock3,
  question: MessageCircle,
  paid: CircleCheck,
  ready: CheckCheck,
}
function Demo({ view, controls }: Pick<Props, 'view' | 'controls'>) {
  return (
    <>
      <a href="/manager" className={s.managerLink}>
        <i>
          <BriefcaseBusiness size={21} />
        </i>
        <span>
          Панель менеджера<small>Подобрать товар и выставить счёт</small>
        </span>
        <ArrowUpRight size={18} />
      </a>
      <p>Шесть примеров заявки. Первый повторяет исходные данные.</p>
      <div className={s.choices}>
        {(Object.keys(examples) as Scenario[]).map((key) => {
          const [title, detail] = examples[key]
          const Icon = icons[key]
          return (
            <button
              key={key}
              disabled={controls.busy}
              onClick={() => controls.load({ action: 'read', mode: key })}
              aria-pressed={key === view.mode}
            >
              <i>
                <Icon size={21} />
              </i>
              <span>
                <strong>{title}</strong>
                <small>{detail}</small>
              </span>
              {key === view.mode && <Check size={20} />}
            </button>
          )
        })}
      </div>
    </>
  )
}

export function Product({ item, view }: { item: Item; view: RequestView }) {
  const matched = isOffer(item)
  const note = !matched
    ? 'Товар пока не входит в итог.'
    : !view.bill
      ? 'Счёт пока не выставлен.'
      : view.bill.lineIds.includes(item.id)
        ? `Позиция включена в счёт ${view.bill.number}.`
        : 'Эта позиция не включена в выставленный счёт.'
  return (
    <>
      <div className={s.feature}>
        <ProductArt item={item} />
        <div>
          <strong>{productName(matched ? item.supplierName : item.clientName)}</strong>
          <small>
            {matched ? (item.supplierSku ?? 'Условное предложение') : waitingText(view, item)}
          </small>
        </div>
      </div>
      <dl className={s.specs}>
        {matched && (
          <>
            <dt>В заявке</dt>
            <dd>{productName(item.clientName)}</dd>
          </>
        )}
        <dt>Количество</dt>
        <dd>
          {item.quantity} {item.unit}
        </dd>
        {matched ? (
          <>
            <dt>Цена за шт.</dt>
            <dd>{money(item.unitPriceKopecks)}</dd>
            <dt>Сумма</dt>
            <dd>
              <strong>{money(item.lineTotalKopecks)}</strong>
            </dd>
          </>
        ) : (
          <>
            <dt>Стоимость</dt>
            <dd>Пока неизвестна</dd>
          </>
        )}
        <dt>Отгрузка</dt>
        <dd>{item.shippingEta?.replace('-', '–') ?? 'Срок пока неизвестен'}</dd>
      </dl>
      <p className={s.caption}>{note}</p>
    </>
  )
}

function Question({ view, controls }: Pick<Props, 'view' | 'controls'>) {
  function save(choice: Answer) {
    if (view.attempt) void controls.load({ action: 'answer', choice, attempt: view.attempt })
  }
  return (
    <>
      <div className={s.topic}>
        <MessageCircle size={20} />
        Позиция № 10 · 4 шт.
      </div>
      <p className={s.question}>Для тройника DN160/110 45° подойдёт ПВХ?</p>
      <button className="primary" disabled={controls.busy} onClick={() => save('pvc')}>
        Да, ПВХ подходит
      </button>
      <button className={s.other} disabled={controls.busy} onClick={() => save('other')}>
        Нужен другой материал
      </button>
      <p className={s.caption}>
        Учебный пример. Сервер запомнит ответ для этого браузера на срок до суток. Поставщику ничего
        не отправим.
      </p>
    </>
  )
}

export function Preview({ file, bill }: { file: Download; bill: Bill }) {
  const [zoom, setZoom] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <>
      <div className={s.previewHead}>
        <span>Учебный счёт. Не оплачивайте его.</span>
        {!failed && (
          <button
            type="button"
            onClick={() => setZoom(!zoom)}
            aria-label={zoom ? 'Уменьшить счёт' : 'Увеличить счёт'}
          >
            {zoom ? <ZoomOut size={20} /> : <ZoomIn size={20} />}
          </button>
        )}
      </div>
      {failed ? (
        <p role="alert">Предпросмотр недоступен. Можно скачать PDF.</p>
      ) : (
        <div
          className={s.preview}
          data-zoom={zoom}
          tabIndex={0}
          role="region"
          aria-label="Предпросмотр счёта"
        >
          <img
            src={documentUrl(bill.number, 'invoice-preview.png')}
            width="1047"
            height="1480"
            alt={`Учебный счёт за ${bill.lineIds.length} позиций на ${money(bill.amount)}. Не оплачен.`}
            onError={() => setFailed(true)}
          />
        </div>
      )}
      <div className={s.actions}>
        <SaveButton file={file} />
        <FileStatus file={file} />
      </div>
    </>
  )
}

function CopyField({ number }: Pick<RequestView, 'number'>) {
  const ref = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => ref.current?.select())
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <label>
      Скопируйте номер вручную
      <input
        ref={ref}
        className={s.manual}
        readOnly
        value={number}
        onClick={(e) => e.currentTarget.select()}
      />
    </label>
  )
}

const titles = {
  payer: 'Реквизиты плательщика',
  demo: 'Демо-режим',
  steps: 'Ход заявки',
  question: 'Нужно уточнение',
  copy: 'Номер заявки',
}

export function Panels({ panel, view, controls, open, onClose, file }: Props) {
  const title =
    panel === 'preview'
      ? `Счёт ${view.bill?.number}`
      : typeof panel === 'string'
        ? titles[panel]
        : `Позиция № ${panel.id}`
  return (
    <Sheet title={title} onClose={onClose} wide={panel === 'preview'}>
      {(dismiss) => (
        <>
          {panel === 'demo' && <Demo view={view} controls={controls} />}
          {panel === 'payer' && <Payer payer={view.payer} />}
          {panel === 'preview' && view.bill?.file && <Preview file={file} bill={view.bill} />}
          {panel === 'copy' && <CopyField number={view.number} />}
          {panel === 'steps' && (
            <>
              <Timeline phase={view.phase} />
              <p className={s.caption}>{nextStep(view)}</p>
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
          {panel === 'question' && <Question view={view} controls={controls} />}
          {typeof panel === 'object' && <Product item={panel} view={view} />}
          {controls.report}
        </>
      )}
    </Sheet>
  )
}
