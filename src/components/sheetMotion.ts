// Движение окна изолировано от состояния приложения. Координаты обновляются
// в кадре браузера, поэтому перетаскивание не перерисовывает список товаров.
type Point = { time: number; y: number }
type Drag = { id: number; start: number; offset: number; points: Point[]; moved: boolean }

export function mountMotion(
  el: HTMLDialogElement,
  bar: HTMLElement,
  close: () => void,
  origin: Element | null,
  keyboard: boolean,
) {
  const compact = matchMedia('(max-width: 48rem)')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let drag: Drag | null = null
  let frame = 0
  let travel = 0
  let y = 0
  let velocity = 0
  let closing = false

  function paint() {
    const progress = Math.max(0, Math.min(1, y / travel))
    el.style.setProperty('--veil', String(0.26 * (1 - progress)))
    el.style.transform = compact.matches
      ? `translate3d(0,${y}px,0)`
      : `translate3d(0,${y * 0.12}px,0) scale(${1 - progress * 0.085})`
    el.style.opacity = compact.matches ? '1' : String(1 - progress)
  }

  function layout() {
    cancelAnimationFrame(frame)
    drag = null
    if (closing) {
      close()
      return
    }
    y = velocity = 0
    travel = compact.matches ? el.offsetHeight + 16 : 100
    paint()
    const rect = el.getBoundingClientRect()
    const source = origin?.getBoundingClientRect()
    if (compact.matches || !source) return
    const x = Math.max(0, Math.min(rect.width, source.x + source.width / 2 - rect.x))
    const top = Math.max(0, Math.min(rect.height, source.y + source.height / 2 - rect.y))
    el.style.transformOrigin = `${x}px ${top}px`
  }

  // Решение уравнения затухающей пружины. По умолчанию без отскока.
  function settle(hide: boolean, speed: number, afterDrag = false) {
    cancelAnimationFrame(frame)
    closing = hide
    if (reduced.matches) {
      if (hide) close()
      else {
        y = 0
        paint()
      }
      return
    }
    velocity = speed
    const target = hide ? travel : 0
    const omega = (2 * Math.PI) / (compact.matches ? 0.3 : 0.26)
    const ratio = afterDrag && Math.abs(speed) > 240 ? 0.84 : 1
    const decay = omega * ratio
    const frequency = omega * Math.sqrt(1 - ratio * ratio)
    let last = performance.now()
    function tick(now: number) {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      const x = y - target
      const d = Math.exp(-decay * dt)
      const sine = frequency ? Math.sin(frequency * dt) / frequency : dt
      const cosine = Math.cos(frequency * dt)
      y = target + d * (x * cosine + (velocity + decay * x) * sine)
      velocity = d * (velocity * cosine - (x * omega * omega + velocity * decay) * sine)
      paint()
      if (hide && y >= travel - 0.35) {
        close()
        return
      }
      if (Math.abs(y - target) < 0.28 && Math.abs(velocity) < 5) {
        y = target
        velocity = 0
        paint()
        if (hide) close()
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }

  function down(e: PointerEvent) {
    if (
      !compact.matches ||
      !e.isPrimary ||
      e.button !== 0 ||
      (e.target instanceof Element && e.target.closest('button'))
    )
      return
    cancelAnimationFrame(frame)
    closing = false
    bar.setPointerCapture(e.pointerId)
    drag = {
      id: e.pointerId,
      start: e.clientY,
      offset: y,
      moved: false,
      points: [{ time: e.timeStamp, y: e.clientY }],
    }
  }
  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return
    const delta = e.clientY - drag.start
    if (!drag.moved && Math.abs(delta) < 6) return
    drag.moved = true
    const history = drag.points
    history.push({ time: e.timeStamp, y: e.clientY })
    while (history.length > 2 && e.timeStamp - (history[0]?.time ?? 0) > 85) history.shift()
    const distance = drag.offset + delta
    y = distance < 0 ? (distance * travel * 0.36) / (travel + 0.36 * Math.abs(distance)) : distance
    paint()
  }
  function up(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return
    const { points, moved } = drag
    drag = null
    if (bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId)
    const last = points.at(-1),
      first = points[0]
    const valid = moved && e.type === 'pointerup'
    const raw =
      valid && last && first && e.timeStamp - last.time < 80
        ? ((last.y - first.y) * 1000) / Math.max(12, last.time - first.time)
        : 0
    const speed = Math.max(-3100, Math.min(3100, raw))
    // Учитываем, куда направлен жест, даже если палец отпущен до середины.
    const projected = y + ((speed / 1000) * 0.994) / (1 - 0.994)
    settle(valid && projected > travel * 0.47, speed, true)
  }
  layout()
  if (!keyboard && !reduced.matches) {
    y = travel
    paint()
    settle(false, 0)
  }
  const events = new AbortController()
  const options = { signal: events.signal }
  compact.addEventListener('change', layout, options)
  reduced.addEventListener('change', layout, options)
  bar.addEventListener('pointerdown', down, options)
  bar.addEventListener('pointermove', move, options)
  bar.addEventListener('pointerup', up, options)
  bar.addEventListener('pointercancel', up, options)
  bar.addEventListener('lostpointercapture', up, options)
  return {
    dismiss() {
      travel = compact.matches ? el.offsetHeight + 16 : 100
      settle(true, velocity)
    },
    dispose() {
      events.abort()
      cancelAnimationFrame(frame)
    },
  }
}
