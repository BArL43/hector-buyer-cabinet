import { useEffect, useState } from 'react'
import { Building2, Check, ChevronDown, Copy, SlidersHorizontal } from 'lucide-react'
import type { RequestView } from '../domain/scenarios'
import s from './Header.module.css'

type Props = {
  order: RequestView
  onDemo: () => void
  onPayer: () => void
  onManualCopy: () => void
}

export function Header({ order, onDemo, onPayer, onManualCopy }: Props) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(order.number)
      setCopied(true)
    } catch {
      onManualCopy()
    }
  }
  return (
    <header className={s.bar}>
      <div className={`container ${s.inner}`}>
        <div className={s.brand}>
          <img src="/mark.svg" width="31" height="31" alt="" />
          Гектор
        </div>
        <div className={s.identity}>
          <h1 id="request-title" tabIndex={-1}>
            Заявка № {order.number}
          </h1>
          <button
            className={s.copy}
            aria-label="Скопировать номер заявки"
            title="Скопировать номер заявки"
            onClick={copyNumber}
          >
            {copied ? <Check size={17} /> : <Copy size={16} />}
          </button>
          <span role="status" className={copied ? s.notice : 'sr-only'}>
            {copied ? 'Номер заявки скопирован' : ''}
          </span>
        </div>
        <div className={s.tools}>
          <button
            className={`pill ${s.demo}`}
            onClick={onDemo}
            aria-haspopup="dialog"
            aria-label="Демо-режим"
          >
            <SlidersHorizontal size={17} />
            <span>Демо</span>
            <ChevronDown size={15} />
          </button>
          <button
            className={`pill ${s.company}`}
            onClick={onPayer}
            aria-haspopup="dialog"
            aria-label={`Реквизиты плательщика. ${order.payer.name}`}
            title="Реквизиты плательщика"
          >
            <Building2 size={18} />
            <span>{order.payer.name}</span>
            <ChevronDown size={15} />
          </button>
        </div>
      </div>
    </header>
  )
}
