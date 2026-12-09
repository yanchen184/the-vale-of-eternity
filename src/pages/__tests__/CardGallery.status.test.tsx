/** 圖鑑不顯示效果實作狀態；擴充卡統一標示「擴充・未開放」。 */
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CardGallery } from '../CardGallery'
import { ALL_DLC_CARDS } from '@/data/dlc-cards'

const renderGallery = () => render(<MemoryRouter><CardGallery /></MemoryRouter>)

describe('卡牌圖鑑的狀態標示', () => {
  it('基本牌頁不出現任何未實現字樣', () => {
    const { container } = renderGallery()
    expect(container.textContent).not.toMatch(/未實現|未實作|部分實現/)
  })

  it('擴充卡每張都標「擴充・未開放」，且不出現未實現字樣', () => {
    const { container } = renderGallery()
    fireEvent.click(screen.getByTestId('tab-dlc'))
    expect(screen.getAllByText('擴充・未開放')).toHaveLength(ALL_DLC_CARDS.length)
    expect(container.textContent).not.toMatch(/未實現|未實作|部分實現/)
  })
})
