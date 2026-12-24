import { useCallback, useRef, useState } from 'react'
import { Building2, ChevronRight } from 'lucide-react'
import { order } from './domain/order'
import { scenario, type RequestView, type Scenario } from './domain/scenarios'
import { Header } from './components/Header'
import { Progress } from './components/Progress'
import { Invoice } from './components/Invoice'
import { Products, type ProductsHandle } from './components/Products'
import { Panels, type Panel } from './components/Panels'
import { useInvoice } from './hooks/useInvoice'

interface Screen {
  revision: number
  view: RequestView
  answered: boolean
}

type PageProps = Omit<Screen, 'revision'> & {
  onChange: (mode: Scenario, answered?: boolean) => void
}

function Page({ view, answered, onChange }: PageProps) {
  const [panel, setPanel] = useState<Panel | null>(null)
  const [floating, setFloating] = useState(false)
  const goods = useRef<ProductsHandle>(null)
  const file = useInvoice(Boolean(view.bill?.file))
  const payer = () => setPanel('payer')
  const close = useCallback(() => setPanel(null), [])
  function change(mode: Scenario, reply = false) {
    close()
    onChange(mode, reply)
  }
  function openLast() {
    const row = view.items.find((item) => item.id === 10)
    if (row) setPanel(row)
  }
  return (
    <div
      className="page"
      data-floating={floating}
      onClickCapture={(event) => {
        // При касании Safari не всегда передаёт фокус кнопке, открывающей окно.
        if (!panel && event.target instanceof Element) {
          event.target
            .closest<HTMLButtonElement>('button[aria-haspopup="dialog"]')
            ?.focus({ preventScroll: true })
        }
      }}
    >
      <Header
        onDemo={() => setPanel('demo')}
        onPayer={payer}
        onManualCopy={() => setPanel('copy')}
      />
      <main className="container">
        <Progress
          view={view}
          answered={answered}
          onSteps={() => setPanel('steps')}
          onReset={() => change('original')}
          onLast={openLast}
          onPending={() => goods.current?.showPending()}
          onQuestion={() => setPanel('question')}
        />
        <Invoice
          view={view}
          file={file}
          floating={floating}
          onPreview={() => setPanel('preview')}
        />
        <Products
          ref={goods}
          view={view}
          onDetail={(item) => setPanel(item.id === view.questionId ? 'question' : item)}
          onScrolled={setFloating}
        />
        <button className="payer" aria-haspopup="dialog" onClick={payer}>
          <Building2 size={20} />
          <strong>Реквизиты плательщика</strong>
          <span>{order.payer.name}</span>
          <ChevronRight size={17} />
        </button>
      </main>
      {panel !== null && (
        <Panels
          panel={panel}
          open={setPanel}
          onClose={close}
          view={view}
          answered={answered}
          file={file}
          onChange={change}
        />
      )}
    </div>
  )
}

export function App() {
  const [screen, setScreen] = useState<Screen>(() => ({
    revision: 0,
    view: scenario('original'),
    answered: false,
  }))
  function change(mode: Scenario, answered = false) {
    setScreen((previous) => ({ revision: previous.revision + 1, view: scenario(mode), answered }))
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'instant' })
      document.getElementById('request-title')?.focus({ preventScroll: true })
    })
  }
  // При смене примера сбрасываем фильтры и отменяем незавершённую загрузку.
  return (
    <Page key={screen.revision} view={screen.view} answered={screen.answered} onChange={change} />
  )
}
