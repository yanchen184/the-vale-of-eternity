import { useEffect, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { getCardImagePath } from '@/lib/card-images'

export interface HunterDiscardCandidate {
  instanceId: string
  cardId: string
  name: string
}

export interface HunterDiscardModalProps {
  isOpen: boolean
  hunterName: string
  summonerName: string
  candidates: HunterDiscardCandidate[]
  /** 逾時時間（毫秒時間戳） */
  deadline: number
  onConfirm: (instanceId: string) => void
}

/** 被獵人指定的玩家：從自己場上符合屬性的牌選 1 張棄掉。 */
export function HunterDiscardModal({ isOpen, hunterName, summonerName, candidates, deadline, onConfirm }: HunterDiscardModalProps) {
  const [selected, setSelected] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!isOpen) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [isOpen])
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000))
  return (
    <Modal
      isOpen={isOpen}
      onClose={() => undefined}
      title=""
      size="lg"
      closeOnOverlayClick={false}
      showCloseButton={false}
      className="bg-slate-900/95 border-amber-500/50"
    >
      <div className="flex flex-col gap-4" data-testid="hunter-discard-modal">
        <p className="text-center text-sm text-slate-200">
          {summonerName} 召喚了 {hunterName}，指定你棄掉場上 1 張牌。{seconds} 秒內未選擇會自動棄掉第一張。
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {candidates.map(card => (
            <button
              key={card.instanceId}
              type="button"
              aria-pressed={selected === card.instanceId}
              onClick={() => setSelected(card.instanceId)}
              className={[
                'rounded-lg border-2 p-1 transition-transform duration-100 ease-out active:scale-[0.97] motion-reduce:transition-none',
                selected === card.instanceId ? 'border-amber-400 bg-amber-500/15' : 'border-slate-600 hover:border-amber-400/70',
              ].join(' ')}
              data-testid={`hunter-discard-option-${card.instanceId}`}
            >
              <span className="flex flex-col items-center gap-1">
                <img src={getCardImagePath(card.cardId)} alt={card.name} className="w-20 h-[120px] rounded object-cover" />
                <span className="text-xs text-slate-200">{card.name}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="flex justify-center">
          <Button onClick={() => selected && onConfirm(selected)} disabled={selected === null} data-testid="hunter-discard-confirm">
            棄掉這張
          </Button>
        </div>
      </div>
    </Modal>
  )
}
