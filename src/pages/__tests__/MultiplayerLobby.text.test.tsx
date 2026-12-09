/** 建房視窗說明牌庫只有基本版，擴充卡尚未開放。 */
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@/services/lobby', () => ({ lobbySession: () => Promise.resolve(null) }))
vi.mock('@/services/identity', () => ({ ensureSignedIn: () => Promise.resolve('p1') }))
vi.mock('@/services/game-service', () => ({ multiplayerGameService: {} }))

import { MultiplayerLobby } from '../MultiplayerLobby'

describe('多人大廳的牌庫說明', () => {
  it('擴充模式說明寫明僅基本版、擴充卡尚未開放', () => {
    render(<MemoryRouter><MultiplayerLobby /></MemoryRouter>)
    fireEvent.click(screen.getByText('建立遊戲房間'))
    const text = document.body.textContent ?? ''
    expect(text).toContain('僅基本版')
    expect(text).toContain('擴充卡尚未開放')
    expect(text).not.toMatch(/28\s*張\s*DLC/)
  })
})
