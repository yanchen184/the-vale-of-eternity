/**
 * DLC Card Templates for Artifacts Expansion
 * Contains DLC expansion creature cards
 * @version 1.3.0 - Added flavor text to all DLC cards
 */
import {
  CardTemplate,
  Element,
  EffectType,
  EffectTrigger,
  StoneType,
} from '@/types/cards'

// ============================================
// FIRE ELEMENT DLC CARDS (6 cards)
// ============================================

export const ASH: CardTemplate = {
  id: 'DLC_F001',
  name: 'Ash',
  nameTw: '灰燼',
  element: Element.FIRE,
  cost: 1,
  baseScore: 1,
  effects: [
    {
      type: EffectType.CONDITIONAL_AREA,
      trigger: EffectTrigger.PERMANENT,
      description: 'When this card is discarded from your area, recover it instead and earn points equal to the round number.',
      descriptionTw: '此卡從你的場上被棄掉時，改為收回手牌，並獲得等同目前回合數的分數。',
    },
  ],
  flavorText: 'From ashes, new life emerges.',
  flavorTextTw: '灰燼中蘊藏著重生的力量，每一次捨棄都是新的開始。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Ash.jpg',
}

export const FIRE_RAT: CardTemplate = {
  id: 'DLC_F002',
  name: 'Fire Rat',
  nameTw: '火鼠',
  element: Element.FIRE,
  cost: 1,
  baseScore: 2,
  effects: [
    {
      type: EffectType.CONDITIONAL_AREA,
      trigger: EffectTrigger.ON_TAME,
      value: 3,
      description: 'Earn 1 point for each card in your area with a printed cost of 3 or less.',
      descriptionTw: '你場上每 1 張印刷費用 3 以下的卡，獲得 1 分。',
    },
  ],
  flavorText: 'Flames dance where it runs.',
  flavorTextTw: '火焰伴隨著牠的奔跑而舞動，點燃周圍的火之精靈。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Firerat.jpg',
}

export const BUL_GAE: CardTemplate = {
  id: 'DLC_F003',
  name: 'Bul-gae',
  nameTw: '不可害',
  element: Element.FIRE,
  cost: 2,
  baseScore: 2,
  effects: [
    {
      type: EffectType.CONDITIONAL_EARN,
      trigger: EffectTrigger.ON_SCORE,
      description: 'If you have 4 or more magic stones, earn 2 points. Otherwise, earn three 1-point stones.',
      descriptionTw: '如果你持有 4 個以上魔法石，獲得 2 分；否則獲得 3 個 1 點石頭。',
    },
  ],
  flavorText: 'Guardian of eternal flames.',
  flavorTextTw: '永恆火焰的守護者，燃燒的熱情倍增火之力量。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Bul-gae.jpg',
}

export const FIREBLAST: CardTemplate = {
  id: 'DLC_F004',
  name: 'Fireblast',
  nameTw: '火焰爆發',
  element: Element.FIRE,
  cost: 2,
  baseScore: 3,
  effects: [
    {
      type: EffectType.EARN_PER_ELEMENT,
      trigger: EffectTrigger.ON_TAME,
      targetElement: Element.FIRE,
      description: 'Earn 1 point for every 2 Fire cards in your area.',
      descriptionTw: '你場上每 2 張火屬性卡，獲得 1 分。',
    },
    {
      type: EffectType.RETURN_CARD,
      trigger: EffectTrigger.PERMANENT,
      description: 'When you have 4 or more magic stones, immediately recover this card.',
      descriptionTw: '你持有 4 個以上魔法石時，立即將此卡收回手牌。',
    },
  ],
  flavorText: 'Burning chaos engulfs all.',
  flavorTextTw: '熾烈的爆炸吞噬一切，迫使敵人棄械投降。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Fireblast.jpg',
}

export const HEPHAESTUS: CardTemplate = {
  id: 'DLC_F005',
  name: 'Hephaestus',
  nameTw: '赫菲斯托斯',
  element: Element.FIRE,
  cost: 3,
  baseScore: 3,
  effects: [
    {
      type: EffectType.EXCHANGE_STONES,
      trigger: EffectTrigger.ON_SCORE,
      description: 'Lose one of: a 3-point stone / three 1-point stones / 2 points. Then earn the other two.',
      descriptionTw: '從「1 個 3 點石頭／3 個 1 點石頭／2 分」中失去 1 項，然後獲得另外 2 項。',
    },
  ],
  flavorText: 'Master craftsman of divine forge.',
  flavorTextTw: '神聖鍛造之神，精湛的技藝減輕火焰的負擔。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Hephaestus.jpg',
}

export const BELPHEGOR: CardTemplate = {
  id: 'DLC_F006',
  name: 'Belphegor',
  nameTw: '貝爾芬格',
  element: Element.FIRE,
  cost: 4,
  baseScore: 4,
  effects: [
    {
      type: EffectType.EARN_STONES,
      trigger: EffectTrigger.ON_TAME,
      stones: [{ type: StoneType.ONE, amount: 1 }],
      description: 'Earn one 1-point stone.',
      descriptionTw: '獲得 1 個 1 點石頭。',
    },
    {
      type: EffectType.REDUCE_COST,
      trigger: EffectTrigger.PERMANENT,
      targetElement: Element.FIRE,
      value: 1,
      description: 'Your Fire cards cost exactly 1 to summon.',
      descriptionTw: '你召喚火屬性卡的費用固定為 1。',
    },
  ],
  flavorText: 'Prince of sloth and innovation.',
  flavorTextTw: '懶惰與創新的王子，以最省力的方式掌握火焰。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Belphegor.jpg',
}

export const PYRO: CardTemplate = {
  id: 'DLC_D005',
  name: 'Pyro',
  nameTw: '烈焰',
  element: Element.DRAGON,
  cost: 7,
  baseScore: 7,
  effects: [
    {
      type: EffectType.CONDITIONAL_EARN,
      trigger: EffectTrigger.ON_TAME,
      value: 7,
      description: 'Earn 7 points.',
      descriptionTw: '獲得 7 分。',
    },
    {
      type: EffectType.MULTI_CHOICE,
      trigger: EffectTrigger.ON_TAME,
      targetElement: Element.FIRE,
      description: 'Choose a player. That player swaps 1 of their summoned Fire cards with this card.',
      descriptionTw: '指定一位玩家，由該玩家拿自己場上 1 張火屬性卡與此卡交換。',
    },
  ],
  flavorText: 'Inferno that devours worlds.',
  flavorTextTw: '吞噬世界的地獄烈焰，焚毀一切阻礙。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Pyro.jpg',
}

// ============================================
// WATER ELEMENT DLC CARDS (6 cards)
// ============================================

export const AKHLUT: CardTemplate = {
  id: 'DLC_W001',
  name: 'Akhlut',
  nameTw: '阿克魯特',
  element: Element.WATER,
  cost: 6,
  baseScore: 1,
  effects: [
    {
      type: EffectType.FREE_SUMMON,
      trigger: EffectTrigger.ON_TAME,
      targetElement: Element.DRAGON,
      description: 'Choose 1 discarded Dragon card and summon it for free.',
      descriptionTw: '從棄牌堆選 1 張龍屬性卡免費召喚。',
    },
  ],
  flavorText: 'Hybrid of wolf and orca.',
  flavorTextTw: '狼與虎鯨的混合體，帶來知識的流動。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Akhlut.jpg',
}

export const MELUSINE: CardTemplate = {
  id: 'DLC_W002',
  name: 'Melusine',
  nameTw: '梅呂辛',
  element: Element.WATER,
  cost: 3,
  baseScore: 2,
  effects: [
    {
      type: EffectType.DISCARD_FROM_HAND,
      trigger: EffectTrigger.ON_TAME,
      value: 3,
      description: 'Discard up to 3 cards from your hand. Earn 4 points per card discarded.',
      descriptionTw: '從手牌棄掉至多 3 張卡，每棄 1 張獲得 4 分。',
    },
  ],
  flavorText: 'Water spirit of ancient springs.',
  flavorTextTw: '古老泉源的水之精靈，賜予純淨的力量。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Melusine.jpg',
}

export const THALASSA: CardTemplate = {
  id: 'DLC_W003',
  name: 'Thalassa',
  nameTw: '塔拉薩',
  element: Element.WATER,
  cost: 4,
  baseScore: 3,
  effects: [
    {
      type: EffectType.EARN_PER_ELEMENT,
      trigger: EffectTrigger.ON_TAME,
      targetElement: Element.WATER,
      description: 'Earn 1 point for each Water card in your area.',
      descriptionTw: '你場上每 1 張水屬性卡，獲得 1 分。',
    },
    {
      type: EffectType.RETURN_CARD,
      trigger: EffectTrigger.PERMANENT,
      description: 'When you earn a 3-point stone, immediately recover this card.',
      descriptionTw: '你獲得 3 點石頭時，立即將此卡收回手牌。',
    },
  ],
  flavorText: 'Primordial sea goddess.',
  flavorTextTw: '原始海洋女神，掌控潮汐與回溯之力。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Thalassa.jpg',
}

export const SIREN: CardTemplate = {
  id: 'DLC_W004',
  name: 'Siren',
  nameTw: '賽蓮',
  element: Element.WATER,
  cost: 5,
  baseScore: 3,
  effects: [
    {
      type: EffectType.DISCARD_FROM_HAND,
      trigger: EffectTrigger.ON_SCORE,
      description: 'Discard 1 card from your hand. Then earn a 3-point stone and 2 points.',
      descriptionTw: '從手牌棄掉 1 張卡，然後獲得 1 個 3 點石頭與 2 分。',
    },
  ],
  flavorText: 'Enchanting song of the sea.',
  flavorTextTw: '迷人的海之歌聲，源源不絕的靈感湧現。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Siren.jpg',
}

export const KRAKEN: CardTemplate = {
  id: 'DLC_W005',
  name: 'Kraken',
  nameTw: '克拉肯',
  element: Element.WATER,
  cost: 5,
  baseScore: 5,
  effects: [
    {
      type: EffectType.EARN_PER_FAMILY,
      trigger: EffectTrigger.ON_TAME,
      description: 'Choose a family. Earn 2 points for each card of that family in your area.',
      descriptionTw: '選擇 1 種卡片家族，你場上每 1 張該家族的卡，獲得 2 分。',
    },
  ],
  flavorText: 'Leviathan of the abyss.',
  flavorTextTw: '深淵的利維坦，聚集同族的巨大力量。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Kraken.jpg',
}

export const TAWERET: CardTemplate = {
  id: 'DLC_W006',
  name: 'Taweret',
  nameTw: '塔沃瑞特',
  element: Element.WATER,
  cost: 0,
  baseScore: 5,
  effects: [
    {
      type: EffectType.DISCARD_FROM_HAND,
      trigger: EffectTrigger.ON_TAME,
      description: 'Discard any number of cards from your hand. Earn a 3-point stone per card discarded.',
      descriptionTw: '從手牌棄掉任意張卡，每棄 1 張獲得 1 個 3 點石頭。',
    },
  ],
  flavorText: 'Maternal protector of life.',
  flavorTextTw: '生命的慈母守護者，棲息地萬物免於傷害。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Taweret.jpg',
}

export const DEEPDIVE: CardTemplate = {
  id: 'DLC_D006',
  name: 'Deepdive',
  nameTw: '深潛',
  element: Element.DRAGON,
  cost: 7,
  baseScore: 7,
  effects: [
    {
      type: EffectType.CONDITIONAL_EARN,
      trigger: EffectTrigger.ON_TAME,
      value: 7,
      description: 'Earn 7 points.',
      descriptionTw: '獲得 7 分。',
    },
    {
      type: EffectType.MULTI_CHOICE,
      trigger: EffectTrigger.ON_TAME,
      targetElement: Element.WATER,
      description: 'Choose a player. That player swaps 1 of their summoned Water cards with this card.',
      descriptionTw: '指定一位玩家，由該玩家拿自己場上 1 張水屬性卡與此卡交換。',
    },
  ],
  flavorText: 'Dragged into the depths.',
  flavorTextTw: '潛入深海的龍影，將獵物拖入無盡深淵。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Deepdive.jpg',
}


// ============================================
// EARTH ELEMENT DLC CARDS (6 cards)
// ============================================

export const ANUBIS: CardTemplate = {
  id: 'DLC_E001',
  name: 'Anubis',
  nameTw: '阿努比斯',
  element: Element.EARTH,
  cost: 6,
  baseScore: 0,
  effects: [
    {
      type: EffectType.CONDITIONAL_AREA,
      trigger: EffectTrigger.ON_TAME,
      description: 'Discard another card in your area. Earn points equal to its printed cost.',
      descriptionTw: '棄掉你場上另 1 張卡，獲得等同該卡印刷費用的分數。',
    },
  ],
  flavorText: 'Guide of the dead.',
  flavorTextTw: '亡者的引導者，喚回失落的靈魂。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Anubis.jpg',
}

export const DUDURI: CardTemplate = {
  id: 'DLC_E002',
  name: 'Duduri',
  nameTw: '豆豆里',
  element: Element.EARTH,
  cost: 0,
  baseScore: 2,
  effects: [
    {
      type: EffectType.EXCHANGE_STONES,
      trigger: EffectTrigger.ON_TAME,
      description: 'Lose 1 point and upgrade 1 of your magic stones (1 → 3 → 6).',
      descriptionTw: '失去 1 分，並將你持有的 1 個魔法石升級（1 點→3 點→6 點）。',
    },
    {
      type: EffectType.RETURN_CARD,
      trigger: EffectTrigger.ON_SCORE,
      description: 'Recover.',
      descriptionTw: '收回手牌。',
    },
  ],
  flavorText: 'Strength in numbers.',
  flavorTextTw: '團結的小精靈，三人行必有成果。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Duduri.jpg',
}

export const MANDRAKE: CardTemplate = {
  id: 'DLC_E003',
  name: 'Mandrake',
  nameTw: '曼德拉草',
  element: Element.EARTH,
  cost: 6,
  baseScore: 2,
  effects: [
    {
      type: EffectType.CONDITIONAL_EARN,
      trigger: EffectTrigger.ON_TAME,
      value: 3,
      description: 'Earn 3 points.',
      descriptionTw: '獲得 3 分。',
    },
    {
      type: EffectType.CONDITIONAL_EARN,
      trigger: EffectTrigger.ON_SCORE,
      description: 'Discard this card or lose 2 points. Then earn a 6-point stone.',
      descriptionTw: '棄掉此卡或失去 2 分，然後獲得 1 個 6 點石頭。',
    },
  ],
  flavorText: 'Roots run deep.',
  flavorTextTw: '深根植物的呼喚，蘊含雙倍大地之力。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Mandrake.jpg',
}

export const TOTEM_POLE: CardTemplate = {
  id: 'DLC_E004',
  name: 'Totem Pole',
  nameTw: '圖騰柱',
  element: Element.EARTH,
  cost: 6,
  baseScore: 4,
  effects: [
    {
      type: EffectType.CONDITIONAL_AREA,
      trigger: EffectTrigger.PERMANENT,
      description: 'When you discard your other cards from your area, earn a 6-point stone per card discarded.',
      descriptionTw: '你棄掉場上的其他卡時，每棄 1 張獲得 1 個 6 點石頭。',
    },
  ],
  flavorText: 'Monument of ancestral spirits.',
  flavorTextTw: '祖靈的紀念碑，匯聚所有大地的祝福。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Totempole.jpg',
}

export const WENDIGO: CardTemplate = {
  id: 'DLC_E005',
  name: 'Wendigo',
  nameTw: '溫迪哥',
  element: Element.EARTH,
  cost: 7,
  baseScore: 3,
  effects: [
    {
      type: EffectType.EARN_PER_ELEMENT,
      trigger: EffectTrigger.ON_TAME,
      targetElement: Element.EARTH,
      description: 'Earn 2 points for each Earth card in your area.',
      descriptionTw: '你場上每 1 張土屬性卡，獲得 2 分。',
    },
    {
      type: EffectType.RETURN_CARD,
      trigger: EffectTrigger.PERMANENT,
      description: 'When you lose any points, immediately recover this card.',
      descriptionTw: '你失去任何分數時，立即將此卡收回手牌。',
    },
  ],
  flavorText: 'Insatiable hunger.',
  flavorTextTw: '永不滿足的飢餓怪物，掠奪豐盛的大地資源。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Wendigo.jpg',
}

export const DUDURI_KING: CardTemplate = {
  id: 'DLC_E006',
  name: 'Duduri King',
  nameTw: '豆豆里王',
  element: Element.EARTH,
  cost: 3,
  baseScore: 6,
  effects: [
    {
      type: EffectType.EXCHANGE_STONES,
      trigger: EffectTrigger.PERMANENT,
      description: 'When you sell a card, upgrade 1 of the stones you earn (1 → 3 → 6).',
      descriptionTw: '你賣出卡片時，將獲得的其中 1 個魔法石升級（1 點→3 點→6 點）。',
    },
  ],
  flavorText: 'Ruler of the tiny folk.',
  flavorTextTw: '小精靈一族的君王，與子民共創輝煌。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Duduriking.jpg',
}


// ============================================
// WIND ELEMENT DLC CARDS (4 cards)
// ============================================

export const ANZU: CardTemplate = {
  id: 'DLC_Wi001',
  name: 'Anzu',
  nameTw: '安祖鳥',
  element: Element.WIND,
  cost: 9,
  baseScore: 2,
  effects: [
    {
      type: EffectType.CONDITIONAL_HAND,
      trigger: EffectTrigger.ON_TAME,
      description: 'Briefly reveal all cards in your hand. Earn 3 points per family among the revealed cards.',
      descriptionTw: '暫時公開你所有手牌，公開的卡每 1 種卡片家族，獲得 3 分。',
    },
  ],
  flavorText: 'Divine storm bird.',
  flavorTextTw: '神聖的風暴之鳥，雙倍疾風的力量。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Anzu.jpg',
}

export const NURIKABE: CardTemplate = {
  id: 'DLC_Wi002',
  name: 'Nurikabe',
  nameTw: '塗壁',
  element: Element.WIND,
  cost: 4,
  baseScore: 3,
  effects: [
    {
      type: EffectType.DRAW_CARD,
      trigger: EffectTrigger.ON_TAME,
      value: 1,
      description: 'Draw 1 card.',
      descriptionTw: '抽 1 張卡。',
    },
    {
      type: EffectType.PUT_ON_DECK_TOP,
      trigger: EffectTrigger.ON_SCORE,
      description: 'Draw 1 card. Then put 1 card from your hand on top of the draw pile.',
      descriptionTw: '抽 1 張卡，然後從手牌選 1 張放到牌庫頂。',
    },
  ],
  flavorText: 'Invisible wall of wind.',
  flavorTextTw: '無形的風之壁障，守護手中的祕密。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Nurikabe.jpg',
}

export const RUKH: CardTemplate = {
  id: 'DLC_Wi003',
  name: 'Rukh',
  nameTw: '洛克鳥',
  element: Element.WIND,
  cost: 6,
  baseScore: 4,
  effects: [
    {
      type: EffectType.EARN_PER_FAMILY,
      trigger: EffectTrigger.ON_SCORE,
      description: 'Choose a family. Earn 1 point for each card of that family in your area.',
      descriptionTw: '選擇 1 種卡片家族，你場上每 1 張該家族的卡，獲得 1 分。',
    },
  ],
  flavorText: 'Legendary bird of vast skies.',
  flavorTextTw: '傳說中的巨鳥，帶來更多的可能性。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Rukh.jpg',
}

export const BANSHEE: CardTemplate = {
  id: 'DLC_Wi004',
  name: 'Banshee',
  nameTw: '女妖',
  element: Element.WIND,
  cost: 4,
  baseScore: 5,
  effects: [
    {
      type: EffectType.EARN_PER_FAMILY,
      trigger: EffectTrigger.ON_TAME,
      description: 'Earn 1 point for each family among the cards in your area.',
      descriptionTw: '你場上每 1 種卡片家族，獲得 1 分。',
    },
    {
      type: EffectType.RETURN_CARD,
      trigger: EffectTrigger.PERMANENT,
      description: 'When you draw a card, immediately recover this card.',
      descriptionTw: '你抽牌時，立即將此卡收回手牌。',
    },
  ],
  flavorText: 'Wailing harbinger of doom.',
  flavorTextTw: '哀號的死亡預兆，淒厲的叫聲奪取敵人的希望。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Banshee.jpg',
}

// ============================================
// DRAGON ELEMENT DLC CARDS (4 cards)
// ============================================

export const HORUS: CardTemplate = {
  id: 'DLC_D001',
  name: 'Horus',
  nameTw: '荷魯斯',
  element: Element.WIND,
  cost: 7,
  baseScore: 6,
  effects: [
    {
      type: EffectType.FREE_SUMMON,
      trigger: EffectTrigger.ON_TAME,
      description: 'Summon 1 card for free and earn points equal to its printed cost.',
      descriptionTw: '免費召喚 1 張卡，並獲得等同該卡印刷費用的分數。',
    },
  ],
  flavorText: 'Sky lord who sees all.',
  flavorTextTw: '洞察一切的天空之主，複製強者的力量。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Horus.jpg',
}

export const LOKI: CardTemplate = {
  id: 'DLC_D002',
  name: 'Loki',
  nameTw: '洛基',
  element: Element.WIND,
  cost: 7,
  baseScore: 7,
  effects: [
    {
      type: EffectType.MULTI_CHOICE,
      trigger: EffectTrigger.PERMANENT,
      description: 'During your turn, this card may count as any family.',
      descriptionTw: '在你的回合中，此卡可視為任一卡片家族。',
    },
    {
      type: EffectType.CONDITIONAL_AREA,
      trigger: EffectTrigger.ON_SCORE,
      description: 'Earn 1 point for each card in your area with a permanent effect.',
      descriptionTw: '你場上每 1 張有永久效果的卡，獲得 1 分。',
    },
  ],
  flavorText: 'Trickster of infinite forms.',
  flavorTextTw: '千變萬化的詭計之神，永恆力量的收集者。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Loki.jpg',
}

export const ROCKSCALE: CardTemplate = {
  id: 'DLC_D003',
  name: 'Rockscale',
  nameTw: '岩鱗龍',
  element: Element.DRAGON,
  cost: 8,
  baseScore: 6,
  effects: [
    {
      type: EffectType.CONDITIONAL_EARN,
      trigger: EffectTrigger.ON_TAME,
      value: 8,
      description: 'Earn 8 points.',
      descriptionTw: '獲得 8 分。',
    },
    {
      type: EffectType.MULTI_CHOICE,
      trigger: EffectTrigger.ON_TAME,
      targetElement: Element.EARTH,
      description: 'Choose a player. That player swaps 1 of their summoned Earth cards with this card.',
      descriptionTw: '指定一位玩家，由該玩家拿自己場上 1 張土屬性卡與此卡交換。',
    },
  ],
  flavorText: 'Ancient dragon of all elements.',
  flavorTextTw: '掌握四大元素的遠古巨龍，平衡萬物之力。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Rockscale.jpg',
}

export const WHISPER: CardTemplate = {
  id: 'DLC_D004',
  name: 'Whisper',
  nameTw: '低語',
  element: Element.DRAGON,
  cost: 8,
  baseScore: 8,
  effects: [
    {
      type: EffectType.CONDITIONAL_EARN,
      trigger: EffectTrigger.ON_TAME,
      value: 8,
      description: 'Earn 8 points.',
      descriptionTw: '獲得 8 分。',
    },
    {
      type: EffectType.MULTI_CHOICE,
      trigger: EffectTrigger.ON_TAME,
      targetElement: Element.WIND,
      description: 'Choose a player. That player swaps 1 of their summoned Wind cards with this card.',
      descriptionTw: '指定一位玩家，由該玩家拿自己場上 1 張風屬性卡與此卡交換。',
    },
  ],
  flavorText: 'Voice of eternal power.',
  flavorTextTw: '永恆力量的低語，喚醒沉睡的無盡潛能。',
  imageUrl: '/the-vale-of-eternity/assets/dlc/Whisper.jpg',
}

// ============================================
// COLLECTIONS
// ============================================

/**
 * All DLC cards indexed by ID
 */
export const DLC_CARDS_BY_ID: Record<string, CardTemplate> = {
  // Fire
  [ASH.id]: ASH,
  [FIRE_RAT.id]: FIRE_RAT,
  [BUL_GAE.id]: BUL_GAE,
  [FIREBLAST.id]: FIREBLAST,
  [HEPHAESTUS.id]: HEPHAESTUS,
  [BELPHEGOR.id]: BELPHEGOR,

  // Water
  [AKHLUT.id]: AKHLUT,
  [MELUSINE.id]: MELUSINE,
  [THALASSA.id]: THALASSA,
  [SIREN.id]: SIREN,
  [KRAKEN.id]: KRAKEN,
  [TAWERET.id]: TAWERET,

  // Earth
  [ANUBIS.id]: ANUBIS,
  [DUDURI.id]: DUDURI,
  [MANDRAKE.id]: MANDRAKE,
  [TOTEM_POLE.id]: TOTEM_POLE,
  [WENDIGO.id]: WENDIGO,
  [DUDURI_KING.id]: DUDURI_KING,

  // Wind
  [ANZU.id]: ANZU,
  [NURIKABE.id]: NURIKABE,
  [RUKH.id]: RUKH,
  [BANSHEE.id]: BANSHEE,
  [HORUS.id]: HORUS,
  [LOKI.id]: LOKI,

  // Dragon
  [PYRO.id]: PYRO,
  [DEEPDIVE.id]: DEEPDIVE,
  [ROCKSCALE.id]: ROCKSCALE,
  [WHISPER.id]: WHISPER,
}

/**
 * All DLC cards as an array
 */
export const ALL_DLC_CARDS: CardTemplate[] = Object.values(DLC_CARDS_BY_ID)

/**
 * DLC cards by element
 */
export const DLC_FIRE_CARDS: CardTemplate[] = [
  ASH,
  FIRE_RAT,
  BUL_GAE,
  FIREBLAST,
  HEPHAESTUS,
  BELPHEGOR,
]
export const DLC_WATER_CARDS: CardTemplate[] = [
  AKHLUT,
  MELUSINE,
  THALASSA,
  SIREN,
  KRAKEN,
  TAWERET,
]
export const DLC_EARTH_CARDS: CardTemplate[] = [
  ANUBIS,
  DUDURI,
  MANDRAKE,
  TOTEM_POLE,
  WENDIGO,
  DUDURI_KING,
]
export const DLC_WIND_CARDS: CardTemplate[] = [
  ANZU,
  NURIKABE,
  RUKH,
  BANSHEE,
  HORUS,
  LOKI,
]
export const DLC_DRAGON_CARDS: CardTemplate[] = [
  PYRO,
  DEEPDIVE,
  ROCKSCALE,
  WHISPER,
]

export default {
  DLC_CARDS_BY_ID,
  ALL_DLC_CARDS,
  DLC_FIRE_CARDS,
  DLC_WATER_CARDS,
  DLC_EARTH_CARDS,
  DLC_WIND_CARDS,
  DLC_DRAGON_CARDS,
}
