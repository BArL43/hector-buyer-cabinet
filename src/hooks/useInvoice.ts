import { useEffect, useRef, useState } from 'react'
import { originalBill } from '../domain/order'

export async function fetchInvoice(signal: AbortSignal) {
  const response = await fetch(originalBill.url, { signal, cache: 'no-store' })
  if (
    !response.ok ||
    response.headers.get('Content-Type')?.split(';')[0]?.trim() !== 'application/pdf'
  )
    throw new Error('Нет PDF')
  const bytes = await response.arrayBuffer()
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const digest = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('')
  if (digest !== originalBill.sha256) throw new Error('У счёта другая контрольная сумма')
  return new Blob([bytes], { type: 'application/pdf' })
}

function save(file: Blob) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = originalBill.filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function useInvoice(available: boolean) {
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'saved'>('idle')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  async function download() {
    if (!available || active.current) return
    const request = new AbortController()
    active.current = request
    setState('loading')
    const timeout = window.setTimeout(() => request.abort('timeout'), 15000)
    try {
      const file = await fetchInvoice(request.signal)
      request.signal.throwIfAborted()
      save(file)
      setState('saved')
    } catch {
      if (!request.signal.aborted || request.signal.reason === 'timeout') setState('error')
    } finally {
      clearTimeout(timeout)
      active.current = null
    }
  }
  return { state, download }
}

export type Download = ReturnType<typeof useInvoice>
