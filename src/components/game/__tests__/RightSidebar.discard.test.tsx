/** 超過石頭上限時的丟石按鈕：請求送出到伺服器回覆前鎖住，避免連點多丟；回覆後（成功或失敗）解鎖。 */
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { RightSidebar, type PlayerCoinInfo } from '../RightSidebar'
import { createEmptyStonePool } from '@/types/game'
import { StoneType } from '@/types/cards'
import type { StonePool } from '@/types/game'

function players(stones: Partial<StonePool>): PlayerCoinInfo[] {
  return [{ playerId: 'p1', playerName: '甲', playerColor: 'red' as PlayerCoinInfo['playerColor'], playerCoins: { ...createEmptyStonePool(), ...stones } }]
}

function sidebar(stones: Partial<StonePool>, onReturnCoin: (type: StoneType) => Promise<boolean>) {
  return (
    <RightSidebar
      playerCoins={createEmptyStonePool()}
      playerName="甲"
      isYourTurn
      phase="ACTION"
      allPlayers={players(stones)}
      currentPlayerId="p1"
      currentPlayerStoneLimit={4}
      onReturnCoin={onReturnCoin}
    />
  )
}

function deferred() {
  let resolve!: (ok: boolean) => void
  const promise = new Promise<boolean>(r => { resolve = r })
  return { promise, resolve }
}

const button = () => screen.getByTestId(`discard-stone-${StoneType.ONE}`)

describe('RightSidebar 丟石按鈕', () => {
  it('請求進行中鎖住，連點只送出一次；伺服器回覆後解鎖', async () => {
    const pending = deferred()
    const onReturnCoin = vi.fn(() => pending.promise)
    render(sidebar({ [StoneType.ONE]: 6 }, onReturnCoin))

    fireEvent.click(button())
    expect(button()).toBeDisabled()
    fireEvent.click(button())
    expect(onReturnCoin).toHaveBeenCalledTimes(1)

    await act(async () => pending.resolve(true))
    expect(button()).toBeEnabled()
  })

  it('伺服器接受後畫面上的石頭數沒變，按鈕仍解鎖', async () => {
    const onReturnCoin = vi.fn(async () => true)
    const { rerender } = render(sidebar({ [StoneType.ONE]: 6 }, onReturnCoin))
    await act(async () => fireEvent.click(button()))
    // 同一次重繪同時收到別的效果 +1 與丟石 -1，總數維持 6
    rerender(sidebar({ [StoneType.ONE]: 6 }, onReturnCoin))
    expect(button()).toBeEnabled()
    await act(async () => fireEvent.click(button()))
    expect(onReturnCoin).toHaveBeenCalledTimes(2)
  })

  it('伺服器拒絕時解鎖，可以再試', async () => {
    const onReturnCoin = vi.fn(async () => false)
    render(sidebar({ [StoneType.ONE]: 5 }, onReturnCoin))
    await act(async () => fireEvent.click(button()))
    expect(button()).toBeEnabled()
  })

  it('請求丟錯時解鎖，可以再試', async () => {
    const onReturnCoin = vi.fn(async () => { throw new Error('斷線') })
    render(sidebar({ [StoneType.ONE]: 5 }, onReturnCoin))
    await act(async () => fireEvent.click(button()))
    expect(button()).toBeEnabled()
  })

  it('石頭降到上限內時按鈕消失', async () => {
    const onReturnCoin = vi.fn(async () => true)
    const { rerender } = render(sidebar({ [StoneType.ONE]: 5 }, onReturnCoin))
    await act(async () => fireEvent.click(button()))
    rerender(sidebar({ [StoneType.ONE]: 4 }, onReturnCoin))
    expect(screen.queryByTestId(`discard-stone-${StoneType.ONE}`)).toBeNull()
  })

  it('丟石按鈕至少 44px 高', () => {
    render(sidebar({ [StoneType.ONE]: 5 }, async () => true))
    expect(button().className).toContain('min-h-[44px]')
  })
})
