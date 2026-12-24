import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { ChevronRight, CornerDownRight, PackageSearch, Search, SearchX, Truck } from 'lucide-react'
import { byShipment, selectItems, type Filter, type RequestView } from '../domain/scenarios'
import { eta, money, positions, productName } from '../domain/format'
import { isOffer, type Item } from '../domain/schema'
import { ProductArt } from './ProductArt'
import s from './Products.module.css'

type RowProps = { item: Item; view: RequestView; onDetail: (item: Item) => void }

export function waitingText(view: RequestView, item: Item) {
  if (item.id === view.questionId) return 'Нужно уточнение'
  return view.phase === 'received' ? 'Ожидает подбора' : 'Подбираем товар'
}

function Row({ item, view, onDetail }: RowProps) {
  const matched = isOffer(item)
  return (
    <button
      className={s.line}
      data-line={item.id}
      data-status={item.status}
      onClick={() => onDetail(item)}
      aria-haspopup="dialog"
    >
      <ProductArt item={item} question={item.id === view.questionId} />
      <span className={s.names}>
        <span className="sr-only">
          Позиция {item.id}. {matched ? 'Предложение поставщика. ' : 'В заявке. '}
        </span>
        <strong>{productName(matched ? item.supplierName : item.clientName)}</strong>
        {matched ? (
          <small>
            <CornerDownRight size={15} />
            <span>В заявке · {productName(item.clientName)}</span>
          </small>
        ) : (
          <small>{waitingText(view, item)}. Срок пока неизвестен.</small>
        )}
        {matched && view.bill && !view.bill.lineIds.includes(item.id) && (
          <small>Не входит в этот счёт</small>
        )}
      </span>
      <span className={s.math}>
        {item.quantity}&nbsp;{item.unit}{' '}
        {matched ? (
          <>
            × <span className="sr-only">цена за штуку </span>
            {money(item.unitPriceKopecks)}
          </>
        ) : (
          '· Цена уточняется'
        )}
      </span>
      <strong className={s.subtotal}>
        {matched ? (
          <>
            <span className="sr-only">Сумма </span>
            {money(item.lineTotalKopecks)}
          </>
        ) : (
          'Вне итога'
        )}
      </strong>
      {matched && item.shippingEta && (
        <span className="sr-only">Отгрузка через {item.shippingEta}</span>
      )}
      <ChevronRight size={17} className={s.chevron} />
    </button>
  )
}

function BatchTitle({ value, received }: { value: string; received: boolean }) {
  if (value === 'pending')
    return (
      <>
        <PackageSearch size={20} />
        {received ? 'Ждут подбора' : 'В подборе'}
      </>
    )
  if (value === 'unknown')
    return (
      <>
        <Truck size={20} />
        Срок уточняется
      </>
    )
  const term = eta(value)
  const suffix = ' после оплаты'
  return (
    <>
      <Truck size={20} />
      <span>
        Отгрузка через{' '}
        {term.endsWith(suffix) ? (
          <>
            {term.slice(0, -suffix.length)}
            <span>{suffix}</span>
          </>
        ) : (
          term
        )}
      </span>
    </>
  )
}

type FilterProps = {
  totals: RequestView['totals']
  value: Filter
  select: (filter: Filter) => void
}
function Filters({ totals, value, select }: FilterProps) {
  const group = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const holder = group.current
    const current = holder?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!holder || !current) return
    const observer = new ResizeObserver(() => {
      const x = current.offsetLeft
      const width = current.offsetWidth
      holder.style.setProperty('--x', `${x}px`)
      holder.style.setProperty('--width', `${width}px`)
    })
    observer.observe(holder)
    observer.observe(current)
    return () => observer.disconnect()
  }, [value])
  const options: [Filter, string, number][] = [
    ['all', 'Все', totals.total],
    ['matched', 'Подобраны', totals.matched],
    ['pending', 'В подборе', totals.pending],
  ]
  return (
    <div ref={group} className={s.filters} role="group" aria-label="Фильтр товаров">
      {options.map(([key, label, count]) => (
        <button key={key} aria-pressed={value === key} onClick={() => select(key)}>
          {label} <span>{count}</span>
        </button>
      ))}
    </div>
  )
}

export type ProductsHandle = { showPending: () => void }
type Props = {
  ref: Ref<ProductsHandle>
  view: RequestView
  onDetail: RowProps['onDetail']
  onScrolled: (flag: boolean) => void
}

export function Products({ ref, view, onDetail, onScrolled }: Props) {
  const [group, setGroup] = useState<Filter>('all')
  const [query, setQuery] = useState<string | null>(null)
  const tools = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const search = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLElement>(null)
  const searching = query !== null
  const visible = selectItems(view.items, group, query ?? '')
  const { amount, matched } = view.totals

  useImperativeHandle(
    ref,
    () => ({
      showPending() {
        setQuery(null)
        setGroup('pending')
        requestAnimationFrame(() => {
          list.current?.focus({ preventScroll: true })
          list.current?.scrollIntoView({
            block: 'start',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
          })
        })
      },
    }),
    [],
  )
  useEffect(() => {
    const target = tools.current
    if (!target || !view.bill?.file) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) onScrolled(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0)
    })
    observer.observe(target)
    return () => observer.disconnect()
  }, [view.bill, onScrolled])

  function openSearch() {
    setGroup('all')
    setQuery('')
  }
  function closeSearch() {
    setQuery(null)
    requestAnimationFrame(() => search.current?.focus({ preventScroll: true }))
  }
  useLayoutEffect(() => {
    if (searching) input.current?.focus()
  }, [searching])
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented ||
        document.querySelector('dialog[open]')
      )
        return
      if (event.key === '/' && !searching) {
        event.preventDefault()
        openSearch()
      }
      if (event.key === 'Escape' && searching) {
        event.preventDefault()
        closeSearch()
      }
    }
    document.addEventListener('keydown', keyboard)
    return () => document.removeEventListener('keydown', keyboard)
  }, [searching])
  function reset() {
    if (searching) closeSearch()
    else {
      setGroup('all')
      requestAnimationFrame(() =>
        tools.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus(),
      )
    }
  }

  return (
    <section aria-labelledby="products-title" className={s.goods} ref={list} tabIndex={-1}>
      <div className={s.toolbar} ref={tools}>
        <h2 id="products-title">Состав заявки</h2>
        {searching ? (
          <div className={s.search} role="search">
            <Search size={19} />
            <input
              ref={input}
              type="search"
              placeholder="Название или артикул"
              aria-label="Название или артикул"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button onClick={closeSearch}>Закрыть</button>
          </div>
        ) : (
          <>
            <Filters totals={view.totals} value={group} select={setGroup} />
            <button
              ref={search}
              aria-keyshortcuts="/"
              className={s.find}
              title="Поиск товара (/)"
              aria-label="Поиск товара"
              onClick={openSearch}
            >
              <Search size={19} />
            </button>
          </>
        )}
      </div>
      <span className="sr-only" role="status">
        Показано {visible.length} из {view.totals.total}
      </span>
      {byShipment(visible).map(({ eta, lines }) => (
        <section key={eta} className={s.batch}>
          <h3>
            <BatchTitle value={eta} received={view.phase === 'received'} />
            <small>{positions(lines.length)}</small>
          </h3>
          {lines.map((row) => (
            <Row key={row.id} item={row} view={view} onDetail={onDetail} />
          ))}
        </section>
      ))}
      {!visible.length && (
        <div className={s.empty}>
          <SearchX size={28} />
          <strong>
            {searching
              ? 'Ничего не нашли'
              : matched === 0
                ? 'Пока ничего не подобрано'
                : 'Все товары подобраны'}
          </strong>
          <button onClick={reset}>Показать все товары</button>
        </div>
      )}
      <div className={s.total}>
        <span>
          {amount === null
            ? 'Стоимость пока неизвестна'
            : view.phase === 'ready'
              ? 'Итого по предложению'
              : `Итого по ${matched} подобранным позициям`}
        </span>
        {amount !== null && <strong>{money(amount)}</strong>}
      </div>
    </section>
  )
}
