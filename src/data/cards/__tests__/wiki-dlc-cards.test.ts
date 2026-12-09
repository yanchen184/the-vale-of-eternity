import { describe, expect, it } from 'vitest'
import {
  ALL_DLC_CARDS,
  DLC_DRAGON_CARDS,
  DLC_EARTH_CARDS,
  DLC_FIRE_CARDS,
  DLC_WATER_CARDS,
  DLC_WIND_CARDS,
} from '@/data/dlc-cards'
import { Element, EffectType } from '@/types/cards'

interface WikiDlcCard {
  readonly element: Element
  readonly cost: number
  readonly text: string
}

/**
 * 依 Vale of Eternity Wiki〈Artifacts Expansion〉頁的韓文卡表逐張翻成的屬性、印刷費用與牌面文字。
 * 同一張卡有多個效果時，依卡片資料 effects 的順序以空白串接。
 */
const WIKI_DLC: Readonly<Record<string, WikiDlcCard>> = {
  DLC_F001: { element: Element.FIRE, cost: 1, text: '此卡從你的場上被棄掉時，改為收回手牌，並獲得等同目前回合數的分數。' },
  DLC_F002: { element: Element.FIRE, cost: 1, text: '你場上每 1 張印刷費用 3 以下的卡，獲得 1 分。' },
  DLC_F003: { element: Element.FIRE, cost: 2, text: '如果你持有 4 個以上魔法石，獲得 2 分；否則獲得 3 個 1 點石頭。' },
  DLC_F004: { element: Element.FIRE, cost: 2, text: '你場上每 2 張火屬性卡，獲得 1 分。 你持有 4 個以上魔法石時，立即將此卡收回手牌。' },
  DLC_F005: { element: Element.FIRE, cost: 3, text: '從「1 個 3 點石頭／3 個 1 點石頭／2 分」中失去 1 項，然後獲得另外 2 項。' },
  DLC_F006: { element: Element.FIRE, cost: 4, text: '獲得 1 個 1 點石頭。 你召喚火屬性卡的費用固定為 1。' },
  DLC_W001: { element: Element.WATER, cost: 6, text: '從棄牌堆選 1 張龍屬性卡免費召喚。' },
  DLC_W002: { element: Element.WATER, cost: 3, text: '從手牌棄掉至多 3 張卡，每棄 1 張獲得 4 分。' },
  DLC_W003: { element: Element.WATER, cost: 4, text: '你場上每 1 張水屬性卡，獲得 1 分。 你獲得 3 點石頭時，立即將此卡收回手牌。' },
  DLC_W004: { element: Element.WATER, cost: 5, text: '從手牌棄掉 1 張卡，然後獲得 1 個 3 點石頭與 2 分。' },
  DLC_W005: { element: Element.WATER, cost: 5, text: '選擇 1 種卡片家族，你場上每 1 張該家族的卡，獲得 2 分。' },
  DLC_W006: { element: Element.WATER, cost: 0, text: '從手牌棄掉任意張卡，每棄 1 張獲得 1 個 3 點石頭。' },
  DLC_E001: { element: Element.EARTH, cost: 6, text: '棄掉你場上另 1 張卡，獲得等同該卡印刷費用的分數。' },
  DLC_E002: { element: Element.EARTH, cost: 0, text: '失去 1 分，並將你持有的 1 個魔法石升級（1 點→3 點→6 點）。 收回手牌。' },
  DLC_E003: { element: Element.EARTH, cost: 6, text: '獲得 3 分。 棄掉此卡或失去 2 分，然後獲得 1 個 6 點石頭。' },
  DLC_E004: { element: Element.EARTH, cost: 6, text: '你棄掉場上的其他卡時，每棄 1 張獲得 1 個 6 點石頭。' },
  DLC_E005: { element: Element.EARTH, cost: 7, text: '你場上每 1 張土屬性卡，獲得 2 分。 你失去任何分數時，立即將此卡收回手牌。' },
  DLC_E006: { element: Element.EARTH, cost: 3, text: '你賣出卡片時，將獲得的其中 1 個魔法石升級（1 點→3 點→6 點）。' },
  DLC_Wi001: { element: Element.WIND, cost: 9, text: '暫時公開你所有手牌，公開的卡每 1 種卡片家族，獲得 3 分。' },
  DLC_Wi002: { element: Element.WIND, cost: 4, text: '抽 1 張卡。 抽 1 張卡，然後從手牌選 1 張放到牌庫頂。' },
  DLC_Wi003: { element: Element.WIND, cost: 6, text: '選擇 1 種卡片家族，你場上每 1 張該家族的卡，獲得 1 分。' },
  DLC_Wi004: { element: Element.WIND, cost: 4, text: '你場上每 1 種卡片家族，獲得 1 分。 你抽牌時，立即將此卡收回手牌。' },
  DLC_D001: { element: Element.WIND, cost: 7, text: '免費召喚 1 張卡，並獲得等同該卡印刷費用的分數。' },
  DLC_D002: { element: Element.WIND, cost: 7, text: '在你的回合中，此卡可視為任一卡片家族。 你場上每 1 張有永久效果的卡，獲得 1 分。' },
  DLC_D003: { element: Element.DRAGON, cost: 8, text: '獲得 8 分。 指定一位玩家，由該玩家拿自己場上 1 張土屬性卡與此卡交換。' },
  DLC_D004: { element: Element.DRAGON, cost: 8, text: '獲得 8 分。 指定一位玩家，由該玩家拿自己場上 1 張風屬性卡與此卡交換。' },
  DLC_D005: { element: Element.DRAGON, cost: 7, text: '獲得 7 分。 指定一位玩家，由該玩家拿自己場上 1 張火屬性卡與此卡交換。' },
  DLC_D006: { element: Element.DRAGON, cost: 7, text: '獲得 7 分。 指定一位玩家，由該玩家拿自己場上 1 張水屬性卡與此卡交換。' },
}

const cardById = (id: string) => ALL_DLC_CARDS.find(c => c.id === id)!

const cardText = (id: string): string =>
  cardById(id).effects
    .filter(e => e.type !== EffectType.NONE)
    .map(e => e.descriptionTw)
    .join(' ')

describe('擴充 28 張牌的屬性、費用與中文牌面文字與 Wiki 卡表一致', () => {
  it('卡表涵蓋全部 28 張擴充牌', () => {
    expect(ALL_DLC_CARDS).toHaveLength(28)
    expect(Object.keys(WIKI_DLC).sort()).toEqual(ALL_DLC_CARDS.map(c => c.id).sort())
  })

  it.each(Object.keys(WIKI_DLC))('%s', id => {
    const card = cardById(id)
    const wiki = WIKI_DLC[id]
    expect({ element: card.element, cost: card.cost, text: cardText(id) }).toEqual(wiki)
  })
})

describe('擴充牌的屬性分組清單與卡片屬性一致', () => {
  it.each([
    [Element.FIRE, DLC_FIRE_CARDS],
    [Element.WATER, DLC_WATER_CARDS],
    [Element.EARTH, DLC_EARTH_CARDS],
    [Element.WIND, DLC_WIND_CARDS],
    [Element.DRAGON, DLC_DRAGON_CARDS],
  ])('%s', (element, cards) => {
    const expected = ALL_DLC_CARDS.filter(c => c.element === element).map(c => c.id).sort()
    expect(cards.map(c => c.id).sort()).toEqual(expected)
  })
})
