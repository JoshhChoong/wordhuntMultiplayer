import { scorePopColorCss } from '../shared/scorePopColor'
import type { ScorePop } from '../shared/types'

export function ScorePopBubble({
  pop,
  prominent = false,
}: {
  pop: ScorePop
  /** Larger chip for the local player's feedback */
  prominent?: boolean
}) {
  const style = scorePopColorCss(pop.wordLen)
  return (
    <span
      className={`score-pop-bubble pointer-events-none inline-flex items-center rounded-full font-bold tabular-nums shadow-md ${
        prominent
          ? 'px-2.5 py-1 text-xs sm:text-sm'
          : 'px-1.5 py-0.5 text-[10px] sm:text-[11px]'
      }`}
      style={style}
      aria-label={`Plus ${pop.points}`}
    >
      +{pop.points}
    </span>
  )
}
