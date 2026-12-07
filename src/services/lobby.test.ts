import { describe, expect, it } from 'vitest'
import { describeLobbyError, lobbyOrigin } from './lobby'

describe('lobby', () => {
  it('lobbyOrigin 未設定時用正式大廳，去掉結尾斜線', () => {
    expect(lobbyOrigin()).toMatch(/^https?:\/\/[^/]+(:\d+)?$/)
  })

  it.each([
    [{ status: 401, message: 'not signed in' }, 'not signed in'],
    [new TypeError('Failed to fetch dynamically imported module'), '無法連到遊戲王大廳，請稍後再試'],
    [undefined, '無法連到遊戲王大廳，請稍後再試'],
  ])('describeLobbyError(%o) → %s', (error, expected) => {
    expect(describeLobbyError(error)).toBe(expected)
  })
})
