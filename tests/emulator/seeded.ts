/** 固定種子的亂數與洗牌，讓規則模式的完整對局可重現。 */

/** mulberry32：同一個種子產生同一串 [0, 1) 的數。 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}

let reshuffleSeed: number | undefined

/** 設定之後棄牌洗回牌庫用的種子；undefined 恢復隨機洗牌。替換見 ./seeded-reshuffle。 */
export function setReshuffleSeed(seed: number | undefined): void {
  reshuffleSeed = seed
}

/** 目前種子對應的洗牌；沒設種子時回傳 undefined。 */
export function seededReshuffle(): (<T>(items: readonly T[]) => T[]) | undefined {
  return reshuffleSeed === undefined ? undefined : keyedShuffle(reshuffleSeed)
}

/**
 * 依種子與牌的內容決定順序的洗牌：同一組牌永遠洗成同一個順序，與呼叫次數無關。
 * 交易因資料已變而重跑時會再洗一次，用呼叫次數決定順序的亂數會因此錯開。
 */
export function keyedShuffle(seed: number): <T>(items: readonly T[]) => T[] {
  return items => items
    .map(item => ({ item, key: hash(`${seed}:${String(item)}`) }))
    .sort((a, b) => a.key - b.key || String(a.item).localeCompare(String(b.item)))
    .map(({ item }) => item)
}
