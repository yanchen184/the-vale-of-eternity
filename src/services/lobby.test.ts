import { describe, expect, it } from 'vitest'
import { describeLobbyError, isLobbyUid, lobbyOrigin } from './lobby'

describe('lobby', () => {
  it('isLobbyUid 只認 lobby- 開頭的 uid', () => {
    expect([isLobbyUid('lobby-abc'), isLobbyUid('abc'), isLobbyUid(null), isLobbyUid(undefined)]).toEqual([true, false, false, false])
  })

  it('lobbyOrigin 未設定時用正式大廳，去掉結尾斜線', () => {
    expect(lobbyOrigin()).toMatch(/^https?:\/\/[^/]+(:\d+)?$/)
  })

  it.each([
    [{ code: 'functions/unauthenticated', message: '票證已過期' }, '票證已過期'],
    [{ code: 'functions/unauthenticated', message: '票證簽章無效 [401]' }, '票證簽章無效'],
    [{ code: 'functions/unavailable', message: 'x' }, '登入服務暫時無法使用，請稍後再試'],
    [{ code: 'functions/internal', message: 'INTERNAL' }, '登入服務暫時無法使用，請稍後再試'],
    [{ status: 401, message: 'not signed in' }, 'not signed in'],
    [new TypeError('Failed to fetch dynamically imported module'), '無法連到遊戲王大廳，請稍後再試'],
    [undefined, '無法連到遊戲王大廳，請稍後再試'],
  ])('describeLobbyError(%o) → %s', (error, expected) => {
    expect(describeLobbyError(error)).toBe(expected)
  })
})
