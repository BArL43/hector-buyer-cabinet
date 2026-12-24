import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { mountMotion } from './sheetMotion'
import s from './Sheet.module.css'

type Props = {
  title: string
  wide: boolean
  onClose: () => void
  children: (dismiss: () => void) => ReactNode
}

export function Sheet({ title, wide, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const handle = useRef<HTMLDivElement>(null)
  const movement = useRef<ReturnType<typeof mountMotion> | null>(null)

  useLayoutEffect(() => {
    const el = dialog.current
    const bar = handle.current
    if (!el || !bar) return
    const origin = document.activeElement
    const keyboard = origin?.matches(':focus-visible') ?? false
    el.showModal()
    movement.current = mountMotion(el, bar, onClose, origin, keyboard)
    return () => {
      movement.current?.dispose()
      el.close()
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true })
    }
  }, [onClose])

  useLayoutEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0
    handle.current?.querySelector('button')?.focus({ preventScroll: true })
  }, [title])

  function dismiss() {
    movement.current?.dismiss()
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="sheet-title"
      className={s.window}
      data-wide={wide}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) dismiss()
      }}
    >
      <div className={s.body}>
        <div className={s.head} ref={handle}>
          <h2 id="sheet-title">{title}</h2>
          <button onClick={dismiss} aria-label="Закрыть">
            <X size={19} />
          </button>
        </div>
        {children(dismiss)}
      </div>
    </dialog>
  )
}
