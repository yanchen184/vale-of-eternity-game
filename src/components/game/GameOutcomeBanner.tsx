import { Crown, Flag, Handshake, ShieldX } from 'lucide-react'
import { getViewerOutcome, type FinalStanding } from '@/lib/final-ranking'
import { cn } from '@/lib/utils'

interface GameOutcomeBannerProps {
  standings: readonly FinalStanding[]
  viewerId: string | null | undefined
}

const OUTCOME_COPY = {
  victory: { title: '勝利', icon: Crown, tone: 'text-amber-300 border-amber-400/60 bg-amber-500/15' },
  tie: { title: '平手', icon: Handshake, tone: 'text-sky-200 border-sky-400/50 bg-sky-500/10' },
  defeat: { title: '落敗', icon: ShieldX, tone: 'text-slate-300 border-slate-500/60 bg-slate-700/40' },
  solo: { title: '本局完成', icon: Flag, tone: 'text-emerald-200 border-emerald-400/50 bg-emerald-500/10' },
} as const

function outcomeDetail(outcome: keyof typeof OUTCOME_COPY, viewer: FinalStanding | undefined, sharedFirst: number): string {
  if (outcome === 'solo') return `你拿到 ${viewer?.score ?? 0} 分`
  if (outcome === 'victory') return '你是本局第一名'
  if (outcome === 'tie') return `你與其他 ${sharedFirst - 1} 位玩家並列第一`
  return `你是本局第 ${viewer?.rank ?? 0} 名`
}

/** 結算視窗頂部的勝負標題，依看畫面的玩家各自顯示 */
export function GameOutcomeBanner({ standings, viewerId }: GameOutcomeBannerProps) {
  const outcome = getViewerOutcome(standings, viewerId)
  if (outcome === 'unknown') return null

  const viewer = standings.find(standing => standing.playerId === viewerId)
  const sharedFirst = standings.filter(standing => standing.rank === 1).length
  const { title, icon: Icon, tone } = OUTCOME_COPY[outcome]

  return (
    <div
      data-testid="game-outcome"
      data-outcome={outcome}
      className={cn('mb-5 flex flex-col items-center gap-1 rounded-xl border px-4 py-3', tone)}
    >
      <div className="flex items-center gap-2">
        <Icon className="h-7 w-7" aria-hidden="true" />
        <h3 className="text-3xl font-bold tracking-widest" data-testid="game-outcome-title">{title}</h3>
      </div>
      <p className="text-sm opacity-90">{outcomeDetail(outcome, viewer, sharedFirst)}</p>
    </div>
  )
}
