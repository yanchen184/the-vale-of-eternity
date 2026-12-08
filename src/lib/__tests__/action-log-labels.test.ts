import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ACTION_LABELS, getActionLabel } from '../action-log-labels'

const read = (path: string) => readFileSync(resolve(__dirname, '../..', path), 'utf8')

/** 寫入行動紀錄的所有代碼：addActionLog 的第 4 個參數，以及服務層直接組出的 action 欄位 */
function emittedActionCodes(): string[] {
  const sources = [read('pages/MultiplayerGame.tsx'), read('services/multiplayer-game.ts')]
  const codes = new Set<string>()
  for (const source of sources) {
    for (const m of source.matchAll(/addActionLog\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*'([a-z_]+)'/g)) codes.add(m[1])
    for (const m of source.matchAll(/^\s*action: ([^\n]+),\s*$/gm)) {
      for (const lit of m[1].matchAll(/(?:^|[?:]\s*)'([a-z_]+)'/g)) codes.add(lit[1])
    }
  }
  return [...codes].sort()
}

describe('action log labels', () => {
  it('掃得到寫入點（含召喚效果 card_effect）', () => {
    const codes = emittedActionCodes()
    expect(codes).toContain('card_effect')
    expect(codes).toContain('tame')
    expect(codes.length).toBeGreaterThanOrEqual(10)
  })

  it('每個寫入的代碼都有中文名稱', () => {
    const missing = emittedActionCodes().filter(code => !(code in ACTION_LABELS))
    expect(missing).toEqual([])
  })

  it('card_effect 顯示為中文；未知代碼不顯示原始代碼', () => {
    expect(getActionLabel('card_effect')).toBe('召喚效果')
    expect(getActionLabel('some_new_code')).toBe('其他動作')
  })
})
