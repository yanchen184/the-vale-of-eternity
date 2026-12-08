/** 超過石頭上限時的丟石按鈕：送出後到新石頭數回來前鎖住，避免連點多丟；失敗時解鎖。 */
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

describe('RightSidebar 丟石按鈕', () => {
  it('送出後鎖住，石頭數更新後才能再丟下一顆', async () => {
    const onReturnCoin = vi.fn(async () => true)
    const { rerender } = render(sidebar({ [StoneType.ONE]: 6 }, onReturnCoin))
    const button = () => screen.getByTestId(`discard-stone-${StoneType.ONE}`)

    await act(async () => fireEvent.click(button()))
    expect(button()).toBeDisabled()
    fireEvent.click(button())
    expect(onReturnCoin).toHaveBeenCalledTimes(1)

    rerender(sidebar({ [StoneType.ONE]: 5 }, onReturnCoin))
    expect(button()).toBeEnabled()
    await act(async () => fireEvent.click(button()))
    expect(onReturnCoin).toHaveBeenCalledTimes(2)

    rerender(sidebar({ [StoneType.ONE]: 4 }, onReturnCoin))
    expect(screen.queryByTestId(`discard-stone-${StoneType.ONE}`)).toBeNull()
  })

  it('之後回合石頭數又回到同一個值時按鈕仍可按', async () => {
    const onReturnCoin = vi.fn(async () => true)
    const { rerender } = render(sidebar({ [StoneType.ONE]: 5 }, onReturnCoin))
    const button = () => screen.getByTestId(`discard-stone-${StoneType.ONE}`)
    await act(async () => fireEvent.click(button()))
    rerender(sidebar({ [StoneType.ONE]: 4 }, onReturnCoin))
    rerender(sidebar({ [StoneType.ONE]: 5 }, onReturnCoin))
    expect(button()).toBeEnabled()
  })

  it('伺服器拒絕時解鎖，可以再試', async () => {
    const onReturnCoin = vi.fn(async () => false)
    render(sidebar({ [StoneType.ONE]: 5 }, onReturnCoin))
    const button = screen.getByTestId(`discard-stone-${StoneType.ONE}`)
    await act(async () => fireEvent.click(button))
    expect(button).toBeEnabled()
  })

  it('丟石按鈕至少 44px 高', () => {
    render(sidebar({ [StoneType.ONE]: 5 }, async () => true))
    expect(screen.getByTestId(`discard-stone-${StoneType.ONE}`).className).toContain('min-h-[44px]')
  })
})
