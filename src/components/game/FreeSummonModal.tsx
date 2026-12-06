import { useMemo, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { getCardImagePath } from '@/lib/card-images'
import {
  afterFreeSummon,
  freeSummonOptions,
  freeSummonTargets,
  type FreeSummonCard,
  type FreeSummonChoice,
  type InstantCheck,
  type SummonZones,
} from '@/lib/free-summon'

export interface FreeSummonRequest {
  summonedId: string
  zones: SummonZones
  maxField: number
}

export interface FreeSummonCardView {
  cardId: string
  nameTw: string
}

export interface FreeSummonModalProps {
  request: FreeSummonRequest | null
  cardOf: (instanceId: string) => FreeSummonCard | undefined
  viewOf: (instanceId: string) => FreeSummonCardView | undefined
  /** 目標自己的其他即時效果能否完成；不能完成的目標不列出 */
  instantOk?: InstantCheck
  onConfirm: (choice: FreeSummonChoice) => void
  onCancel: () => void
}

interface Step {
  summonedId: string
  zones: SummonZones
}

/** 把逐步選好的 [{targetId, discardId}] 組成 FreeSummonChoice 的 then 鏈。 */
function toChoice(picks: readonly Omit<FreeSummonChoice, 'then'>[]): FreeSummonChoice {
  const [first, ...rest] = picks
  return rest.length > 0 ? { ...first, then: toChoice(rest) } : { ...first }
}

function FreeSummonSteps({ request, cardOf, viewOf, instantOk, onConfirm, onCancel }: FreeSummonModalProps & { request: FreeSummonRequest }) {
  const [step, setStep] = useState<Step>({ summonedId: request.summonedId, zones: request.zones })
  const [picks, setPicks] = useState<Omit<FreeSummonChoice, 'then'>[]>([])
  const [discardId, setDiscardId] = useState<string | undefined>()

  const options = useMemo(
    () => freeSummonOptions(step.summonedId, step.zones, request.maxField, cardOf, instantOk),
    [step, request.maxField, cardOf, instantOk]
  )
  if (!options) return null

  const needsDiscard = options.discard === 'HAND_CARD' && !discardId
  const candidates = needsDiscard
    ? options.discardCandidates
    : freeSummonTargets(step.summonedId, step.zones, request.maxField, cardOf, discardId, instantOk)
  const summonedName = viewOf(step.summonedId)?.nameTw ?? ''

  const pickTarget = (targetId: string) => {
    const nextPicks = [...picks, { targetId, discardId }]
    const next: Step = { summonedId: targetId, zones: afterFreeSummon(step.summonedId, step.zones, { targetId, discardId }) }
    if (freeSummonOptions(next.summonedId, next.zones, request.maxField, cardOf, instantOk)) {
      setPicks(nextPicks)
      setStep(next)
      setDiscardId(undefined)
    } else {
      onConfirm(toChoice(nextPicks))
    }
  }

  const prompt = needsDiscard
    ? `${summonedName}：選 1 張手牌棄掉`
    : options.discard === 'SELF'
      ? `${summonedName}：棄掉自己，選 1 張要免費召喚的牌`
      : `${summonedName}：選 1 張要免費召喚的牌`

  return (
    <div className="flex flex-col gap-5 py-2" data-testid="free-summon-modal">
      <h2 className="text-lg font-semibold text-amber-300 text-center">免費召喚</h2>
      <p className="text-slate-200 text-center">{prompt}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {candidates.map(id => {
          const view = viewOf(id)
          return (
            <button
              key={id}
              type="button"
              onClick={() => (needsDiscard ? setDiscardId(id) : pickTarget(id))}
              className="flex flex-col items-center gap-1 rounded-lg border-2 border-slate-600 p-1 transition-transform duration-100 ease-out hover:border-amber-400 active:scale-[0.97] motion-reduce:transition-none"
              data-testid={`free-summon-option-${id}`}
            >
              {view && (
                <img src={getCardImagePath(view.cardId)} alt={view.nameTw} className="w-20 h-[120px] rounded object-cover" />
              )}
              <span className="text-xs text-slate-200">{view?.nameTw ?? id}</span>
            </button>
          )
        })}
      </div>
      <div className="flex justify-center gap-3">
        {discardId && (
          <Button variant="outline" onClick={() => setDiscardId(undefined)}>
            重選棄掉的牌
          </Button>
        )}
        <Button variant="outline" onClick={onCancel} data-testid="free-summon-cancel">
          取消召喚
        </Button>
      </div>
    </div>
  )
}

/** 召喚有免費召喚效果的牌前，讓玩家選棄掉的牌與免費召喚的牌；取消則整個召喚不送出。 */
export function FreeSummonModal(props: FreeSummonModalProps) {
  const { request, onCancel } = props
  return (
    <Modal
      isOpen={request !== null}
      onClose={onCancel}
      title=""
      size="lg"
      closeOnOverlayClick={false}
      showCloseButton={false}
      className="bg-slate-900/95 border-amber-500/50"
    >
      {request && <FreeSummonSteps key={request.summonedId} {...props} request={request} />}
    </Modal>
  )
}
