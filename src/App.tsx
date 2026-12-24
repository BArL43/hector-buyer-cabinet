import { useCallback, useRef, useState } from 'react'
import { Building2, ChevronRight } from 'lucide-react'
import { type RequestView } from './domain/scenarios'
import { useOrder, type OrderControls } from './hooks/useOrder'
import { Header } from './components/Header'
import { Progress } from './components/Progress'
import { Invoice } from './components/Invoice'
import { Products, type ProductsHandle } from './components/Products'
import { Panels, type Panel } from './components/Panels'
import { useInvoice } from './hooks/useInvoice'

function Page({ view, controls }: { view: RequestView; controls: OrderControls }) {
  const { load, cancel, report } = controls
  const [panel, setPanel] = useState<Panel | null>(null)
  const [floating, setFloating] = useState(false)
  const goods = useRef<ProductsHandle>(null)
  const file = useInvoice(view.bill)
  const payer = () => setPanel('payer')
  const close = useCallback(() => {
    cancel()
    setPanel(null)
  }, [cancel])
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
        order={view}
        onDemo={() => setPanel('demo')}
        onPayer={payer}
        onManualCopy={() => setPanel('copy')}
      />
      <main className="container">
        <Progress
          view={view}
          onRestart={() => view.attempt && load({ action: 'restart', attempt: view.attempt })}
          onSteps={() => setPanel('steps')}
          onReset={() => load({ action: 'read', mode: 'original' })}
          onLast={openLast}
          onPending={() => goods.current?.showPending()}
          onQuestion={() => setPanel('question')}
        />
        {!panel && report}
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
          <span>{view.payer.name}</span>
          <ChevronRight size={17} />
        </button>
      </main>
      {panel !== null && (
        <Panels
          panel={panel}
          open={setPanel}
          onClose={close}
          view={view}
          controls={controls}
          file={file}
        />
      )}
    </div>
  )
}

export function App() {
  const { screen, controls } = useOrder()
  if (!screen)
    return (
      <main className="start" aria-busy={controls.busy}>
        <img src="/mark.svg" width="40" height="40" alt="Гектор" />
        {controls.report}
      </main>
    )
  return <Page key={screen.revision} view={screen.view} controls={controls} />
}
