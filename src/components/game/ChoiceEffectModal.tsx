import { useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { getCardImagePath } from '@/lib/card-images'
import { CHOICE_OPTION_LABELS, type ChoicePrompt, type EffectChoice } from '@/lib/choice-effects'
import { ELEMENT_NAMES_TW } from '@/types/cards'

export interface ChoiceEffectRequest {
  /** 發動效果的牌 instanceId */
  cardInstanceId: string
  cardName: string
  /** 召喚時的即時效果或結算時的結算效果 */
  phase: 'summon' | 'resolution'
  prompt: ChoicePrompt
  /** 高階精靈、焦炎龍的第二步：已選好的複製目標，以及被複製的牌名 */
  copyOf?: { parentChoice: EffectChoice; cardName: string }
}

export interface ChoiceEffectModalProps {
  request: ChoiceEffectRequest | null
  playerNameOf: (playerId: string) => string
  onConfirm: (choice: EffectChoice) => void
  onCancel: () => void
}

const SOURCE_TEXT = { hand: '手牌', field: '場上', discard: '棄牌堆' } as const

function promptText(prompt: ChoicePrompt): string {
  switch (prompt.kind) {
    case 'cards': {
      if (prompt.max === 0) return '沒有可複製的效果，確認後直接召喚'
      const count = prompt.min === prompt.max ? `${prompt.min}` : `${prompt.min} 到 ${prompt.max}`
      return `從${SOURCE_TEXT[prompt.source]}選 ${count} 張牌`
    }
    case 'option':
      return prompt.count === 2 ? '選 2 個不同的效果' : '選 1 個效果'
    case 'player':
      return prompt.element === undefined
        ? '選 1 位對手'
        : `指定 1 位場上有${ELEMENT_NAMES_TW[prompt.element]}屬性牌的玩家（可指定自己），由他棄掉其中 1 張`
  }
}

function selectionValid(prompt: ChoicePrompt, selected: readonly string[]): boolean {
  switch (prompt.kind) {
    case 'cards': return selected.length >= prompt.min && selected.length <= prompt.max
    case 'option': return selected.length === prompt.count
    case 'player': return selected.length === 1
  }
}

function toChoice(prompt: ChoicePrompt, selected: readonly string[]): EffectChoice {
  switch (prompt.kind) {
    case 'cards': return { cardIds: [...selected] }
    case 'option': return prompt.count === 2 ? { options: [...selected] } : { option: selected[0] }
    case 'player': return { targetPlayerId: selected[0] }
  }
}

function limitOf(prompt: ChoicePrompt): number {
  return prompt.kind === 'cards' ? prompt.max : prompt.kind === 'option' ? prompt.count : 1
}

const optionClass = (active: boolean) =>
  [
    'rounded-lg border-2 transition-transform duration-100 ease-out active:scale-[0.97] motion-reduce:transition-none',
    active ? 'border-amber-400 bg-amber-500/15' : 'border-slate-600 hover:border-amber-400/70',
  ].join(' ')

function ChoiceSteps({ request, playerNameOf, onConfirm, onCancel }: ChoiceEffectModalProps & { request: ChoiceEffectRequest }) {
  const { prompt } = request
  const [selected, setSelected] = useState<string[]>([])
  const limit = limitOf(prompt)

  const toggle = (value: string) =>
    setSelected(current => {
      if (current.includes(value)) return current.filter(v => v !== value)
      if (limit === 1) return [value]
      return current.length < limit ? [...current, value] : current
    })

  const items =
    prompt.kind === 'cards'
      ? prompt.targets.map(card => ({
          value: card.instanceId,
          content: (
            <span className="flex flex-col items-center gap-1 p-1">
              <img src={getCardImagePath(card.cardId)} alt={card.name} className="w-20 h-[120px] rounded object-cover" />
              <span className="text-xs text-slate-200">{card.name}</span>
            </span>
          ),
        }))
      : prompt.kind === 'option'
        ? prompt.options.map(option => ({
            value: option,
            content: <span className="block px-4 py-3 text-sm text-slate-100">{CHOICE_OPTION_LABELS[option] ?? option}</span>,
          }))
        : prompt.players.map(p => ({
            value: p.playerId,
            content: prompt.element === undefined ? (
              <span className="block px-4 py-3 text-sm text-slate-100">
                {playerNameOf(p.playerId)}（{p.score} 分）
              </span>
            ) : (
              <span className="flex flex-col items-center gap-1 px-3 py-2">
                <span className="text-sm text-slate-100">{playerNameOf(p.playerId)}</span>
                <span className="text-[11px] text-slate-400">
                  {ELEMENT_NAMES_TW[prompt.element]}屬性牌 {p.field?.length ?? 0} 張
                  {(p.field?.length ?? 0) > 1 ? '，由他自己選' : '，直接棄掉'}
                </span>
                <span className="flex gap-1">
                  {(p.field ?? []).map(card => (
                    <img key={card.instanceId} src={getCardImagePath(card.cardId)} alt={card.name} className="w-12 h-[72px] rounded object-cover" />
                  ))}
                </span>
              </span>
            ),
          }))

  return (
    <div className="flex flex-col gap-5 py-2" data-testid="choice-effect-modal" data-step={request.copyOf ? 'copy' : 'pick'}>
      <h2 className="text-lg font-semibold text-amber-300 text-center">
        {request.cardName}・{request.phase === 'summon' ? '即時效果' : '結算效果'}
        {request.copyOf && `（複製${request.copyOf.cardName}）`}
      </h2>
      <p className="text-slate-200 text-center">{promptText(prompt)}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {items.map(item => (
          <button
            key={item.value}
            type="button"
            aria-pressed={selected.includes(item.value)}
            onClick={() => toggle(item.value)}
            className={optionClass(selected.includes(item.value))}
            data-testid={`choice-option-${item.value}`}
          >
            {item.content}
          </button>
        ))}
      </div>
      <div className="flex justify-center gap-3">
        <Button variant="outline" onClick={onCancel} data-testid="choice-cancel">
          {request.phase === 'summon' ? '取消召喚' : '返回'}
        </Button>
        <Button
          onClick={() => onConfirm(toChoice(prompt, selected))}
          disabled={!selectionValid(prompt, selected)}
          data-testid="choice-confirm"
        >
          確認
        </Button>
      </div>
    </div>
  )
}

/** 需要玩家選擇的即時效果與結算效果：選好後一起送出，取消則不送出。 */
export function ChoiceEffectModal(props: ChoiceEffectModalProps) {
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
      {request && <ChoiceSteps key={`${request.phase}-${request.cardInstanceId}-${request.copyOf ? 'copy' : 'pick'}`} {...props} request={request} />}
    </Modal>
  )
}
