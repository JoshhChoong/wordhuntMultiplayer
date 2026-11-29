import { scorePopColorCss } from '../shared/scorePopColor'
import type { ScorePop } from '../shared/types'

export function ScorePopBubble({ pop }: { pop: ScorePop }) {
  const style = scorePopColorCss(pop.wordLen)
  return (
    <span
      className="score-pop-bubble pointer-events-none inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums shadow-sm sm:text-[11px]"
      style={style}
      title={pop.word.toUpperCase()}
      aria-label={`Plus ${pop.points} for ${pop.word}`}
    >
      +{pop.points}
    </span>
  )
}
