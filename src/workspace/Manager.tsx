import { useState } from 'react'
import {
  Check,
  CircleCheck,
  MessageCircle,
  ChevronDown,
  FileText,
  Pencil,
  Clock3,
  ArrowUpRight,
} from 'lucide-react'
import { eta, money } from '../domain/format'
import {
  materialName,
  options,
  terms,
  priceInKopecks,
  type Command,
  type Material,
  type OfferInput,
  type Workspace,
} from '../domain/workspace'
import type { Send } from './useWorkspace'
import type { Dialog } from './WorkSheet'
import s from './Work.module.css'

type Props = {
  data: Workspace
  open: (which: Dialog) => void
  send: Send
  pending: Command['action'] | null
}
type Term = OfferInput['term']
function rubles(price: number) {
  return (price / 100).toFixed(2).replace(/\.00$/, '').replace('.', ',')
}

export function Manager({ data, open, send, pending }: Props) {
  const { offer, view, preference, issuedAt, originalAmount } = data
  const row = view.items.find((r) => r.id === 10)!
  const [editing, setEditing] = useState(!offer)
  const initialMaterial = offer?.material ?? preference ?? 'pvc'
  const [material, setMaterial] = useState<Material>(initialMaterial)
  const [price, setPrice] = useState(() => rubles(offer?.price ?? options[material].price))
  const [term, setTerm] = useState<Term>(offer?.term ?? options[material].term)
  const unit = priceInKopecks(price)
  const amount = unit === null ? null : unit * row.quantity
  const waiting = !!view.questionId
  const paid = view.bill?.payment === 'paid'
  const busy = !!pending
  const unchanged =
    offer && offer.price === unit && offer.term === term && offer.material === material
  function choose(key: Material) {
    setMaterial(key)
    setPrice(rubles(options[key].price))
    setTerm(options[key].term)
  }
  function cancelEdit() {
    if (!offer) return
    setMaterial(offer.material)
    setPrice(rubles(offer.price))
    setTerm(offer.term)
    setEditing(false)
  }

  return (
    <form
      className={s.panels}
      aria-label="Работа с предложением"
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy && unit && !waiting && editing && !unchanged)
          void send({ action: 'publish', offer: { material, price: unit, term } })
      }}
    >
      <section className={s.editor} aria-label="Подбор товара">
        <div className={s.item}>
          <div className={s.picture}>
            <img src="/products/tee.webp" width="180" height="180" alt="" />
          </div>
          <div>
            <span>
              Позиция № {row.id} · {row.quantity} {row.unit}
            </span>
            <h2>{row.clientName}</h2>
          </div>
          {!offer && !preference && !waiting && (
            <button
              type="button"
              className={s.ask}
              onClick={() => open('ask')}
              aria-haspopup="dialog"
            >
              <MessageCircle size={17} />
              Уточнить материал
            </button>
          )}
          {offer && !issuedAt && (
            <button
              type="button"
              className={s.ask}
              disabled={busy}
              onClick={() => (editing ? cancelEdit() : setEditing(true))}
            >
              {editing ? (
                'Отменить'
              ) : (
                <>
                  <Pencil size={16} /> Изменить
                </>
              )}
            </button>
          )}
        </div>
        {waiting ? (
          <div className={`${s.waiting} state-in`}>
            <h3>Какой материал подходит?</h3>
            <p>Покупатель выбирает между ПВХ и полипропиленом. Ответ появится здесь.</p>
            <button
              type="button"
              className={s.soft}
              disabled={busy}
              onClick={() => send({ action: 'cancel' })}
            >
              {busy ? 'Отменяем…' : 'Отменить вопрос'}
            </button>
          </div>
        ) : editing ? (
          <div className={s.editorBody}>
            {preference ? (
              <div className={`${s.answer} state-in`}>
                <CircleCheck size={18} />
                Покупатель выбрал {materialName(preference)}
              </div>
            ) : null}
            <fieldset className={s.materials} disabled={busy}>
              <legend>Товар поставщика</legend>
              <div className={s.options}>
                {(['pvc', 'pp'] as const).map((key) => (
                  <label
                    key={key}
                    data-selected={material === key}
                    data-locked={!!preference && key !== preference}
                  >
                    <input
                      type="radio"
                      name="material"
                      value={key}
                      checked={material === key}
                      disabled={!!preference && key !== preference}
                      onChange={() => choose(key)}
                    />
                    <span>
                      <strong>{options[key].short}</strong>
                      <small>{options[key].sku}</small>
                    </span>
                    <i>{material === key && <Check size={14} />}</i>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className={s.fields}>
              <label>
                Цена за штуку
                <span className={s.input} data-invalid={!unit}>
                  <input
                    aria-label="Цена за штуку, ₽"
                    value={price}
                    inputMode="decimal"
                    autoComplete="off"
                    disabled={busy}
                    aria-invalid={!unit}
                    aria-describedby={unit ? undefined : 'price-error'}
                    onChange={(e) => setPrice(e.target.value)}
                  />{' '}
                  ₽
                </span>
              </label>
              <label>
                Отгрузка после оплаты
                <span className={s.input}>
                  <select
                    disabled={busy}
                    value={term}
                    onChange={(e) => setTerm(e.target.value as Term)}
                  >
                    {Object.entries(terms).map(([key, value]) => (
                      <option value={key} key={key}>
                        {value ? eta(value).replace(' после оплаты', '') : 'Срок уточняется'}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={17} />
                </span>
              </label>
            </div>
            {!unit && (
              <p id="price-error" className={s.invalid} role="alert">
                Введите цену от 0,01 до 99 999,99 ₽. Допустимы две цифры после запятой.
              </p>
            )}
          </div>
        ) : (
          <div className={`${s.published} state-in`}>
            <span>
              <CircleCheck size={18} /> Предложение опубликовано
            </span>
            <h3>{row.supplierName}</h3>
            <p>
              {row.supplierSku} · {row.quantity} {row.unit} × {money(row.unitPriceKopecks!)}
            </p>
            <p>
              {row.shippingEta
                ? `Отгрузка через ${eta(row.shippingEta)}`
                : 'Срок отгрузки уточняется'}
            </p>
          </div>
        )}
      </section>
      <section className={s.summary} aria-label="Расчёт предложения">
        <div className={s.cardTitle}>
          <h2>{editing && !waiting ? 'Расчёт' : 'Предложение'}</h2>
          <span data-confirmed={!!offer && !editing}>
            {waiting ? 'Ждём ответ' : editing ? 'Черновик' : issuedAt ? 'В счёте' : 'Готово'}
          </span>
        </div>
        <dl className={s.breakdown}>
          <div>
            <dt>9 позиций</dt>
            <dd>{money(originalAmount)}</dd>
          </div>
          <div>
            <dt>
              Тройник · {row.quantity} {row.unit}
            </dt>
            <dd>{waiting ? 'В подборе' : amount ? money(amount) : 'Нет цены'}</dd>
          </div>
          <div className={s.sum}>
            <dt>Итого</dt>
            <dd aria-live="polite">
              {waiting ? money(originalAmount) : amount ? money(originalAmount + amount) : '—'}
            </dd>
          </div>
        </dl>
        <div className={s.submit}>
          {waiting ? (
            <>
              <a className="primary" href="/buyer" target="_blank" rel="noopener">
                Ответить за покупателя <ArrowUpRight size={18} />
              </a>
              <p>Откроется соседняя вкладка.</p>
            </>
          ) : editing ? (
            <>
              <button type="submit" className="primary" disabled={busy || !unit || !!unchanged}>
                {pending === 'publish'
                  ? 'Публикуем…'
                  : offer
                    ? 'Сохранить изменения'
                    : 'Опубликовать предложение'}
              </button>
              <p>
                {unchanged
                  ? 'Измените цену, товар или срок.'
                  : 'Покупатель увидит предложение. Счёт останется прежним.'}
              </p>
            </>
          ) : !issuedAt ? (
            <>
              <button
                type="button"
                className="primary"
                aria-haspopup="dialog"
                onClick={() => open('issue')}
              >
                <FileText size={18} />
                Выставить счёт
              </button>
              <p>Новый счёт заменит прежний и включит все 10 позиций.</p>
            </>
          ) : !paid ? (
            <>
              <button
                className="primary"
                type="button"
                aria-haspopup="dialog"
                onClick={() => open('pay')}
              >
                <CircleCheck size={18} />
                Отметить оплату
              </button>
              <p>Только для демонстрации. Деньги не списываются.</p>
            </>
          ) : (
            <>
              <div className={s.paid}>
                <CircleCheck size={20} /> Оплата отмечена
              </div>
              <button
                type="button"
                className={s.textButton}
                onClick={() => open('history')}
                aria-haspopup="dialog"
              >
                <Clock3 size={16} />
                Посмотреть историю
              </button>
            </>
          )}
        </div>
      </section>
    </form>
  )
}
