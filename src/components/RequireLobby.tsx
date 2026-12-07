/**
 * 遊戲頁面的入口檢查：只有已登入遊戲王大廳的玩家能進入，否則回首頁登入。
 * 通過檢查後，子頁面以 useLobbyUser() 取得大廳帳號。
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { lobbySession, type LobbyUser } from '@/services/lobby'
import { LobbyUserContext } from './lobby-user-context'

type State = { status: 'checking' } | { status: 'denied' } | { status: 'allowed'; user: LobbyUser }

export function RequireLobby({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'checking' })

  useEffect(() => {
    let cancelled = false
    lobbySession()
      .then(user => !cancelled && setState(user ? { status: 'allowed', user } : { status: 'denied' }))
      .catch(() => !cancelled && setState({ status: 'denied' }))
    return () => {
      cancelled = true
    }
  }, [])

  if (state.status === 'denied') return <Navigate to="/" replace />
  if (state.status === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400" data-testid="lobby-checking">
        確認遊戲王大廳登入狀態中…
      </div>
    )
  }
  return <LobbyUserContext.Provider value={state.user}>{children}</LobbyUserContext.Provider>
}

export default RequireLobby
