import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Building2,
  ChevronDown,
  ChevronRight,
  History,
  RotateCcw,
} from 'lucide-react'
import { Progress, Dial } from '../components/Progress'
import { Invoice } from '../components/Invoice'
import { Products, type ProductsHandle } from '../components/Products'
import { useInvoice } from '../hooks/useInvoice'
import { materialName, type Role, type Workspace } from '../domain/workspace'
import { Manager } from './Manager'
import { WorkSheet, type Dialog } from './WorkSheet'
import { useWorkspace } from './useWorkspace'
import s from './Work.module.css'

type Connection = ReturnType<typeof useWorkspace>
function Failure({ connection }: { connection: Connection }) {
  const alert = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (connection.failure) alert.current?.scrollIntoView({ block: 'nearest' })
  }, [connection.failure])
  if (!connection.failure) return null
  return (
    <div ref={alert} role="alert" className="request-error">
      <span>{connection.failure.message}</span>
      <button className="pill" onClick={connection.reload}>
        Обновить заявку
      </button>
    </div>
  )
}

function Navigation({ manager, open }: { manager: boolean; open: (which: Dialog) => void }) {
  return (
    <header className={`container ${s.header}`}>
      <a
        className={s.brand}
        href="/"
        title="К исходной заявке"
        aria-label="Гектор · К исходной заявке"
      >
        <img src="/mark.svg" width="31" height="31" alt="" />
        Гектор
      </a>
      <span className={s.role}>{manager ? 'Менеджер' : 'Покупатель'}</span>
      <div className={s.actions}>
        <a
          className={`pill ${s.switch}`}
          href={manager ? '/buyer' : '/manager'}
          target="_blank"
          rel="noopener"
          aria-label={
            manager
              ? 'Открыть кабинет покупателя в новой вкладке'
              : 'Открыть панель менеджера в новой вкладке'
          }
        >
          <span className={s.long}>{manager ? 'Кабинет покупателя' : 'Панель менеджера'}</span>
          <span className={s.short}>{manager ? 'Покупатель' : 'Менеджер'}</span>
          <ArrowUpRight size={18} />
        </a>
        {manager && (
          <button
            className={`pill ${s.round}`}
            onClick={() => open('history')}
            aria-haspopup="dialog"
            aria-label="История и сброс заявки"
            title="История и сброс заявки"
          >
            <History size={19} />
          </button>
        )}
      </div>
    </header>
  )
}
function ManagerTitle({ data, open }: { data: Workspace; open: (which: Dialog) => void }) {
  const { view } = data
  const status =
    view.bill?.payment === 'paid'
      ? 'Счёт оплачен'
      : data.issuedAt
        ? 'Счёт выставлен'
        : data.offer
          ? 'Предложение готово'
          : view.questionId
            ? 'Ждём ответа'
            : 'Подбираем товары'
  return (
    <section className={s.hero}>
      <div className={s.dial}>
        <Dial {...view.totals} />
      </div>
      <div className={s.identity}>
        <h1>Заявка № {view.number}</h1>
        <button onClick={() => open('payer')} aria-haspopup="dialog">
          {view.payer.name} <ChevronDown size={16} />
        </button>
      </div>
      <div className={s.status} aria-live="polite">
        <strong key={status} className="state-in" data-status={view.phase}>
          <i />
          {status}
        </strong>
        <span>
          Подобрано {view.totals.matched} из {view.totals.total}
        </span>
      </div>
    </section>
  )
}

function Page({ data, connection }: { data: Workspace; connection: Connection }) {
  const { view, revision } = data
  const { pending, send } = connection
  const manager = data.role === 'manager'
  const goods = useRef<ProductsHandle>(null)
  const file = useInvoice(view.bill)
  const [floating, setFloating] = useState(false)
  const [modal, setModal] = useState<{ which: Dialog; revision: number } | null>(null)
  const open = (which: Dialog) => setModal({ which, revision })
  const close = useCallback(() => setModal(null), [])
  const which = modal?.revision === revision ? modal.which : null
  const last = view.items.find((row) => row.id === 10)!
  const question = () => open('question')

  return (
    <div
      className={`page ${s.work}`}
      data-floating={floating}
      onClickCapture={(e) => {
        if (!which && e.target instanceof Element)
          e.target
            .closest<HTMLButtonElement>('button[aria-haspopup="dialog"]')
            ?.focus({ preventScroll: true })
      }}
    >
      <Navigation manager={manager} open={open} />
      <main className="container">
        {!which && <Failure connection={connection} />}
        {manager ? (
          <>
            <ManagerTitle data={data} open={open} />
            <Manager key={revision} data={data} open={open} send={send} pending={pending} />
          </>
        ) : (
          <>
            <div className={s.buyerTop}>
              <h1>Заявка № {view.number}</h1>
              <span className="state-in" key={data.offer ? null : data.preference} role="status">
                {data.preference && !data.offer
                  ? `Вы выбрали ${materialName(data.preference)}`
                  : 'Демо с менеджером'}
              </span>
            </div>
            <div aria-live="polite" className="sr-only">
              {view.questionId
                ? 'Менеджер уточняет материал'
                : data.issuedAt
                  ? `Счёт ${view.bill?.number}`
                  : data.offer
                    ? 'Предложение готово'
                    : 'Подбор товаров'}
            </div>
            <Progress
              view={view}
              onSteps={() => open('steps')}
              onQuestion={question}
              onLast={() => open(last)}
              onPending={() => goods.current?.showPending()}
            />
          </>
        )}
        <Invoice view={view} file={file} floating={floating} onPreview={() => open('preview')} />
        <Products
          ref={goods}
          view={view}
          onScrolled={setFloating}
          onDetail={(row) => open(!manager && row.id === view.questionId ? 'question' : row)}
        />
        <button className="payer" aria-haspopup="dialog" onClick={() => open('payer')}>
          <Building2 size={20} />
          <strong>Реквизиты плательщика</strong>
          <span>{view.payer.name}</span>
          <ChevronRight size={17} />
        </button>
        <footer className={s.footer}>
          <a href="/">К исходной заявке</a>
          {manager ? (
            <button aria-haspopup="dialog" onClick={() => open('reset')}>
              <RotateCcw size={15} /> Начать заново
            </button>
          ) : (
            <span>Учебный пример</span>
          )}
        </footer>
      </main>
      {which && (
        <WorkSheet {...{ which, data, file, close, open, send, pending }}>
          <Failure connection={connection} />
        </WorkSheet>
      )}
    </div>
  )
}
export function WorkspaceApp({ role }: { role: Role }) {
  const connection = useWorkspace(role)
  const { data } = connection
  if (!data)
    return (
      <main className="start">
        <img src="/mark.svg" width="40" height="40" alt="Гектор" />
        {connection.failure ? (
          <>
            <Failure connection={connection} />
            <a href="/" className={s.leave}>
              К исходной заявке
            </a>
          </>
        ) : (
          <div role="status">Открываем заявку…</div>
        )}
      </main>
    )
  return <Page key={data.ticket + data.view.bill?.number} data={data} connection={connection} />
}
