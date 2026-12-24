import { useCallback, useEffect, useRef, useState } from 'react'
import { type Command, type Role, type Workspace, workspaceSchema } from '../domain/workspace'

const channelName = 'hector:853933:workspace'
type Feedback = { message: string }

export function useWorkspace(role: Role) {
  const [data, setData] = useState<Workspace | null>(null)
  const [pending, setPending] = useState<Command['action'] | null>(null)
  const [failure, setFailure] = useState<Feedback | null>(null)
  const read = useRef<AbortController | null>(null)
  const saving = useRef(false)
  const refreshAfterSave = useRef(false)
  const channel = useRef<BroadcastChannel | null>(null)
  const url = '/api/workspace/' + role

  const reload = useCallback(async () => {
    if (saving.current) {
      refreshAfterSave.current = true
      return
    }
    read.current?.abort()
    const controller = new AbortController()
    read.current = controller
    try {
      const r = await fetch(url, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        cache: 'no-store',
      })
      if (!r.ok) throw Error()
      const next = workspaceSchema.parse(await r.json())
      if (next.role !== role) throw Error()
      if (controller.signal.aborted) return
      setData((old) =>
        old && old.ticket === next.ticket && old.revision >= next.revision ? old : next,
      )
      setFailure(null)
    } catch {
      if (!controller.signal.aborted)
        setFailure({ message: 'Не удалось обновить заявку. Проверьте соединение.' })
    }
  }, [role, url])

  useEffect(() => {
    const bus = typeof BroadcastChannel === 'function' ? new BroadcastChannel(channelName) : null
    channel.current = bus
    if (bus) bus.onmessage = () => void reload()
    const changed = (event: StorageEvent) => {
      if (event.key === channelName) void reload()
    }
    if (!bus) window.addEventListener('storage', changed)
    const visible = () => {
      if (!document.hidden) void reload()
    }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('online', visible)
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) void reload()
    }
    window.addEventListener('pageshow', show)
    void reload()
    return () => {
      bus?.close()
      channel.current = null
      window.removeEventListener('storage', changed)
      window.removeEventListener('online', visible)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('pageshow', show)
      read.current?.abort()
    }
  }, [reload])

  function notifyTabs() {
    // Только сигнал. Обе роли читают актуальное состояние на сервере.
    try {
      if (channel.current) channel.current.postMessage('updated')
      else localStorage.setItem(channelName, String(Date.now()))
    } catch {
      /* При запрете хранилища вкладка обновится при возврате. */
    }
  }

  async function send(command: Command) {
    if (!data || saving.current) return
    saving.current = true
    read.current?.abort()
    setFailure(null)
    setPending(command.action)
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Workspace-Ticket': data.ticket },
        body: JSON.stringify({ command, revision: data.revision }),
        signal: AbortSignal.timeout(13500),
      })
      if (!response.ok) throw response.status
      const next = workspaceSchema.parse(await response.json())
      if (next.role !== role || next.revision !== data.revision + 1) throw Error()
      setData(next)
      notifyTabs()
    } catch (reason) {
      // Ответ мог потеряться после записи. Не повторяем команду автоматически.
      if (typeof reason !== 'number' || reason >= 500) notifyTabs()
      const message =
        reason === 401 || reason === 403
          ? 'Сеанс недоступен. Разрешите cookie и обновите заявку.'
          : reason === 409
            ? 'Заявка изменилась. Обновите её перед следующим действием.'
            : 'Не удалось подтвердить изменение. Проверьте состояние заявки.'
      setFailure({ message })
    } finally {
      saving.current = false
      setPending(null)
      if (refreshAfterSave.current) {
        refreshAfterSave.current = false
        void reload()
      }
    }
  }
  return { data, send, reload, pending, failure }
}
export type Send = (command: Command) => Promise<void>
