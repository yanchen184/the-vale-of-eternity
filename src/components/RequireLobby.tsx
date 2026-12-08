/**
 * 遊戲頁面的入口檢查：只有已登入遊戲王大廳的玩家能進入。
 * 未登入時留在原網址顯示登入提示，登入後大廳會帶回這個網址；大廳連不上時可重試。
 * 通過檢查後，子頁面以 useLobbyUser() 取得大廳帳號。
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { describeLobbyError, goToLobbyLogin, lobbySession, type LobbyUser } from '@/services/lobby'
import { LobbyUserContext } from './lobby-user-context'

type State =
  | { status: 'checking' }
  | { status: 'denied' }
  | { status: 'unreachable'; message: string }
  | { status: 'allowed'; user: LobbyUser }

const PRIMARY_BUTTON =
  'min-h-[44px] px-6 rounded-xl bg-vale-600 hover:bg-vale-500 text-white font-semibold transition-colors'
const SECONDARY_BUTTON =
  'min-h-[44px] px-6 rounded-xl border border-slate-600 text-slate-200 hover:bg-slate-800 inline-flex items-center justify-center transition-colors'

export function RequireLobby({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'checking' })
  const [attempt, setAttempt] = useState(0)
  const [redirecting, setRedirecting] = useState(false)

  useEffect(() => {
    let cancelled = false
    setState({ status: 'checking' })
    lobbySession()
      .then(user => !cancelled && setState(user ? { status: 'allowed', user } : { status: 'denied' }))
      .catch(error => !cancelled && setState({ status: 'unreachable', message: describeLobbyError(error) }))
    return () => {
      cancelled = true
    }
  }, [attempt])

  const login = () => {
    setRedirecting(true)
    goToLobbyLogin().catch(error => {
      setRedirecting(false)
      setState({ status: 'unreachable', message: describeLobbyError(error) })
    })
  }

  if (state.status === 'allowed') {
    return <LobbyUserContext.Provider value={state.user}>{children}</LobbyUserContext.Provider>
  }

  if (state.status === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400" data-testid="lobby-checking">
        確認遊戲王大廳登入狀態中…
      </div>
    )
  }

  const denied = state.status === 'denied'
  return (
    <div
      className="min-h-screen flex items-center justify-center bg-slate-900 px-4"
      data-testid="lobby-gate"
      data-status={state.status}
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-800/80 p-6 text-center shadow-xl">
        <h1 className="text-xl font-bold text-slate-100 mb-2">
          {denied ? '先登入遊戲王大廳' : '連不上遊戲王大廳'}
        </h1>
        <p className="text-sm text-slate-400 mb-6">
          {denied ? '登入後會回到這個頁面，接著進入對局。' : state.message}
        </p>
        <div className="flex flex-col gap-3">
          {denied ? (
            <button type="button" className={PRIMARY_BUTTON} onClick={login} disabled={redirecting} data-testid="lobby-gate-login">
              {redirecting ? '前往大廳登入…' : '前往大廳登入'}
            </button>
          ) : (
            <button type="button" className={PRIMARY_BUTTON} onClick={() => setAttempt(n => n + 1)} data-testid="lobby-gate-retry">
              重試
            </button>
          )}
          <Link to="/" className={SECONDARY_BUTTON} data-testid="lobby-gate-home">
            回首頁
          </Link>
        </div>
      </div>
    </div>
  )
}

export default RequireLobby
