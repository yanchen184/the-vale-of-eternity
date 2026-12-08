/** 卡圖：失敗重試一次、仍失敗顯示牌名；同一元件換成另一張牌時重新載入新圖。 */
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CardImage } from '../Card'
import { getCardImagePath } from '@/lib/card-images'

describe('CardImage', () => {
  it('載入失敗先重試一次，第二次失敗才顯示牌名', () => {
    render(<CardImage cardId="F001" cardName="Hestia" />)
    const first = screen.getByRole('img', { name: 'Hestia' })
    expect(first.getAttribute('src')).toBe(getCardImagePath('F001'))

    fireEvent.error(first)
    const retry = screen.getByRole('img', { name: 'Hestia' })
    expect(retry.getAttribute('src')).toBe(`${getCardImagePath('F001')}?retry=1`)

    fireEvent.error(retry)
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByTestId('card-image-fallback').textContent).toBe('Hestia')
  })

  it('換成另一張牌時不沿用上一張的失敗狀態', () => {
    const { rerender } = render(<CardImage cardId="F001" cardName="Hestia" />)
    fireEvent.error(screen.getByRole('img'))
    fireEvent.error(screen.getByRole('img'))
    expect(screen.getByTestId('card-image-fallback')).toBeTruthy()

    rerender(<CardImage cardId="W001" cardName="Kappa" />)
    const img = screen.getByRole('img', { name: 'Kappa' })
    expect(img.getAttribute('src')).toBe(getCardImagePath('W001'))
  })
})
