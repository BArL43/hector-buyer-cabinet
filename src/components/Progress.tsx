import { ArrowUpRight, Check, ChevronRight, Layers, MessageCircle, RotateCcw } from 'lucide-react'
import { examples, type Phase, type RequestView } from '../domain/scenarios'
import { money, productName } from '../domain/format'
import s from './Progress.module.css'

const titles: Record<Phase, string> = {
  received: 'Заявка получена',
  selection: 'Подбираем товары',
  question: 'Нужно уточнение',
  ready: 'Предложение готово',
}

export function Timeline({ phase }: { phase: Phase }) {
  const steps: Phase[] = ['received', phase === 'question' ? 'question' : 'selection', 'ready']
  return (
    <ol className={s.steps} aria-label="Ход заявки">
      {steps.map((key, index) => {
        const done = index < steps.indexOf(phase) || phase === 'ready'
        return (
          <li key={key} data-done={done} aria-current={key === phase ? 'step' : undefined}>
            <i aria-hidden="true">
              {done ? (
                <Check size={13} strokeWidth={3} />
              ) : key === 'question' ? (
                <MessageCircle size={14} />
              ) : null}
            </i>
            {done && key !== phase && <span className="sr-only">Завершено. </span>}
            {titles[key]}
          </li>
        )
      })}
    </ol>
  )
}

export function Dial({ matched, total }: RequestView['totals']) {
  // Один сегмент соответствует одной строке, независимо от количества штук.
  const circumference = 2 * Math.PI * 72
  const arc = circumference / total
  const gap = 13.5
  return (
    <div className={s.dial} aria-hidden="true">
      <svg viewBox="0 0 160 160" fill="none" strokeWidth={9.2} strokeLinecap="round">
        <defs>
          <linearGradient id="arc" gradientUnits="userSpaceOnUse" x1="20" y1="140" x2="100" y2="6">
            <stop stopColor="#4557f5" />
            <stop offset=".5" stopColor="#007cfd" />
            <stop offset="1" stopColor="#29baf9" />
          </linearGradient>
        </defs>
        {Array.from({ length: total }, (_, index) => (
          <circle
            key={index}
            cx="80"
            cy="80"
            r="72"
            stroke={index < matched ? 'url(#arc)' : '#c8d6e9'}
            strokeDasharray={`${arc - gap} ${circumference - arc + gap}`}
            strokeDashoffset={circumference / 4 - gap / 2 - index * arc}
          />
        ))}
      </svg>
      <img width="252" height="252" src="/parcel.webp" alt="" />
    </div>
  )
}

export function nextStep(view: RequestView) {
  switch (view.phase) {
    case 'received':
      return 'Дальше подберём товары. От вас пока ничего не требуется.'
    case 'ready':
      if (view.mode === 'workspace' && view.bill?.payment === 'paid')
        return 'Оплата отмечена в демо. От вас ничего не требуется.'
      if (view.mode === 'workspace' && view.bill?.lineIds.includes(10))
        return 'Новый учебный счёт заменяет прежний. Оплачивать его не нужно.'
      return 'Проверьте цены и сроки отгрузки.'
    case 'question':
      return `Подобрано ${view.totals.matched} из ${view.totals.total}. После ответа продолжим подбор.`
    case 'selection':
      if (view.answer) return 'Продолжаем подбор. От вас пока ничего не требуется.'
      if (view.mode === 'paid')
        return 'Тройник в оплаченный счёт не входит. От вас пока ничего не требуется.'
      return 'Сумма ещё может измениться. От вас пока ничего не требуется.'
  }
}

type Props = {
  view: RequestView
  onRestart?: () => void
  onReset?: () => void
  onSteps: () => void
  onPending: () => void
  onQuestion: () => void
  onLast: () => void
}
export function Progress({
  view,
  onRestart,
  onReset,
  onSteps,
  onPending,
  onQuestion,
  onLast,
}: Props) {
  const { matched, total, pending, amount } = view.totals
  const { phase, mode } = view
  const last = view.items.find((item) => item.id === 10)
  const heading =
    phase === 'received' ? (
      'Заявка получена'
    ) : phase === 'question' ? (
      'Нужен ваш ответ'
    ) : phase === 'ready' ? (
      `Все ${total} позиций подобраны`
    ) : (
      <>
        Подобрано {matched} из {total}
        <span className={s.long}> позиций</span>
      </>
    )
  const icon = <ArrowUpRight size={16} />
  function hint() {
    if (phase === 'received') return `Получили список из ${total} позиций.`
    if (phase === 'question')
      return (
        <>
          Уточните материал тройника.{' '}
          <button onClick={onQuestion} aria-haspopup="dialog">
            К вопросу {icon}
          </button>
        </>
      )
    if (phase === 'ready' && amount !== null && last?.status === 'matched')
      return (
        <>
          Предложение на {money(amount)}.{' '}
          <button onClick={onLast} aria-haspopup="dialog">
            Тройник за {money(last.lineTotalKopecks)} {icon}
          </button>{' '}
          {view.bill?.lineIds.includes(last.id) ? 'включён в счёт.' : 'не входит в счёт.'}
        </>
      )
    if (view.answer)
      return (
        <>
          {view.answer === 'pvc' ? 'ПВХ подходит.' : 'Ищем другой материал.'}{' '}
          <button onClick={onRestart}>Пройти заново {icon}</button>
        </>
      )
    if (pending === 1 && last)
      return (
        <>
          Ещё ищем{' '}
          <button onClick={onPending}>
            {productName(last.clientName.replace(/^./u, (letter) => letter.toLowerCase()))} {icon}
          </button>
        </>
      )
    return (
      <>
        <button onClick={onPending}>
          Ещё {pending} позиций {icon}
        </button>{' '}
        ждут подбора.
      </>
    )
  }
  return (
    <>
      {mode !== 'original' && mode !== 'workspace' && (
        <div className={s.banner}>
          <span>
            <Layers size={17} />
            Пример · {view.answer ? 'Ответ сохранён' : examples[mode][0]}
          </span>
          <button onClick={onReset}>
            К исходной заявке <RotateCcw size={15} />
          </button>
        </div>
      )}
      <section className={s.hero} aria-label="Состояние заявки">
        <Dial {...view.totals} />
        <div className={s.title}>
          <h2 key={phase + matched} className="state-in">
            {heading}
          </h2>
          <button
            className={`pill ${s.stage}`}
            onClick={onSteps}
            aria-label={`Ход заявки. ${titles[phase]}`}
            aria-haspopup="dialog"
          >
            <i />
            {titles[phase]}
            <ChevronRight size={14} />
          </button>
        </div>
        <div className={s.hint}>
          <p>{hint()}</p>
          <p>{nextStep(view)}</p>
        </div>
        <Timeline phase={phase} />
      </section>
    </>
  )
}
