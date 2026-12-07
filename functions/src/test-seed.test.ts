// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { drawCards } from '@/services/round-transition'
import { emulatorTestSeed, withTestSeed } from './test-seed'

const EMULATOR = { FUNCTIONS_EMULATOR: 'true' } as NodeJS.ProcessEnv

describe('emulatorTestSeed', () => {
  it('functions emulator 讀取整數 testSeed', () => {
    expect(emulatorTestSeed({ testSeed: 4 }, EMULATOR)).toBe(4)
  })

  it('正式環境忽略 testSeed', () => {
    expect(emulatorTestSeed({ testSeed: 4 }, {} as NodeJS.ProcessEnv)).toBeUndefined()
    expect(emulatorTestSeed({ testSeed: 4 }, { FUNCTIONS_EMULATOR: 'false' } as NodeJS.ProcessEnv)).toBeUndefined()
  })

  it('非整數或缺少時視為沒有種子', () => {
    expect(emulatorTestSeed({ testSeed: 1.5 }, EMULATOR)).toBeUndefined()
    expect(emulatorTestSeed({ testSeed: '4' }, EMULATOR)).toBeUndefined()
    expect(emulatorTestSeed(null, EMULATOR)).toBeUndefined()
  })
})

describe('withTestSeed', () => {
  const random = Math.random
  afterEach(() => {
    Math.random = random
  })

  const reshuffled = () => drawCards([], ['a', 'b', 'c', 'd', 'e', 'f'], 6).drawn

  it('同一種子的棄牌洗回順序相同，結束後恢復隨機洗牌', async () => {
    const first = await withTestSeed(7, false, async () => reshuffled())
    const second = await withTestSeed(7, false, async () => reshuffled())
    expect(second).toEqual(first)
    expect(Math.random).toBe(random)
  })

  it('開局時 Math.random 改用固定種子，結束或失敗後還原', async () => {
    const a = await withTestSeed(3, true, async () => [Math.random(), Math.random()])
    const b = await withTestSeed(3, true, async () => [Math.random(), Math.random()])
    expect(b).toEqual(a)
    await expect(withTestSeed(3, true, async () => { throw new Error('x') })).rejects.toThrow('x')
    expect(Math.random).toBe(random)
  })

  it('沒有種子時直接執行', async () => {
    await withTestSeed(undefined, true, async () => {
      expect(Math.random).toBe(random)
    })
  })
})
