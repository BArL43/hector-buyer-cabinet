import { useCallback, useEffect, useRef, useState } from 'react'
import {
  orderPath,
  viewSchema,
  type Scenario,
  type Answer,
  type RequestView,
} from '../domain/scenarios'

type Task =
  | { action: 'read'; mode: Scenario }
  | { action: 'answer'; attempt: string; choice: Answer }
  | { action: 'restart'; attempt: string }
type Failure = { message: string; retry: Task }
const first: Task = { action: 'read', mode: 'original' }

async function request(task: Task, signal: AbortSignal) {
  const read = task.action === 'read'
  const suffix = read ? (task.mode === 'original' ? '' : `?demo=${task.mode}`) : '/clarification'
  const response = await fetch(orderPath + suffix, {
    signal,
    credentials: 'same-origin',
    ...(!read && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(task),
    }),
  })
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json'))
    throw response.status
  const result = viewSchema.parse(await response.json())
  if (result.mode !== (read ? task.mode : 'question')) throw new Error('Неверный пример')
  return result
}

function failure(task: Task, reason: unknown): Failure {
  if (reason === 401 || reason === 409)
    return {
      message:
        reason === 401
          ? 'Сеанс истёк или браузер запретил cookie. Откройте пример заново.'
          : 'В другой вкладке уже изменили ответ. Обновите пример.',
      retry: { action: 'read', mode: 'question' },
    }
  return {
    message:
      task.action === 'read'
        ? 'Не удалось загрузить заявку. Проверьте соединение.'
        : 'Не удалось подтвердить изменение. Попробуйте ещё раз.',
    retry: task,
  }
}

export function useOrder() {
  const [screen, setScreen] = useState<{ revision: number; view: RequestView } | null>(null)
  const [pending, setPending] = useState<Task | null>(first)
  const busy = pending !== null
  const [error, setError] = useState<Failure | null>(null)
  const active = useRef<AbortController | null>(null)
  const cancel = useCallback(() => {
    active.current?.abort()
    active.current = null
    setPending(null)
    setError(null)
  }, [])
  const load = useCallback(async (task: Task, initial = false) => {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setPending(task)
    setError(null)
    const timeout = window.setTimeout(() => controller.abort('timeout'), 12000)
    try {
      const view = await request(task, controller.signal)
      controller.signal.throwIfAborted()
      setScreen((previous) => ({ revision: (previous?.revision ?? 0) + 1, view }))
      if (!initial)
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: 'instant' })
          document.getElementById('request-title')?.focus({ preventScroll: true })
        })
    } catch (reason) {
      if (active.current === controller) setError(failure(task, reason))
    } finally {
      clearTimeout(timeout)
      if (active.current === controller) {
        active.current = null
        setPending(null)
      }
    }
  }, [])
  useEffect(() => {
    void load(first, true)
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [load])

  const report = error ? (
    <div className="request-error" role="alert">
      <span>{error.message}</span>
      <button className="pill" onClick={() => load(error.retry)}>
        Повторить
      </button>
    </div>
  ) : busy ? (
    <div role="status" className="request-status">
      {pending?.action === 'answer'
        ? 'Сохраняем ответ…'
        : screen
          ? 'Обновляем заявку…'
          : 'Загружаем заявку…'}
    </div>
  ) : null
  return { screen, controls: { load, cancel, busy, report } }
}

export type OrderControls = ReturnType<typeof useOrder>['controls']
