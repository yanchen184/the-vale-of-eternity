/**
 * 首頁的遊戲王大廳帳號面板：本遊戲唯一的登入入口。
 * 已登入大廳時回傳大廳暱稱，玩家名稱固定為它；未登入時只提供「登入遊戲王大廳」。
 */
import { useCallback, useEffect, useState } from 'react'
import { LogIn, LogOut, RotateCw, UserCheck } from 'lucide-react'
import { signOutLobby } from '@/services/identity'
import { describeLobbyError, goToLobbyLogin, lobbySession, type LobbyUser } from '@/services/lobby'
import { cn } from '@/lib/utils'

type Status = 'checking' | 'signed-in' | 'signed-out' | 'unreachable'

interface LobbyAccountPanelProps {
  /** 已登入大廳時回傳大廳暱稱；未登入或連不到大廳時為 null。 */
  onLobbyName: (name: string | null) => void
}

export function LobbyAccountPanel({ onLobbyName }: LobbyAccountPanelProps) {
  const [status, setStatus] = useState<Status>('checking')
  const [lobbyUser, setLobbyUser] = useState<LobbyUser | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const checkLobby = useCallback(async () => {
    setStatus('checking')
    try {
      const user = await lobbySession()
      setLobbyUser(user)
      setStatus(user ? 'signed-in' : 'signed-out')
      onLobbyName(user?.name ?? null)
    } catch {
      setLobbyUser(null)
      setStatus('unreachable')
      onLobbyName(null)
    }
  }, [onLobbyName])

  useEffect(() => {
    void checkLobby()
  }, [checkLobby])

  const login = async () => {
    setError(null)
    try {
      await goToLobbyLogin()
    } catch (err) {
      setError(describeLobbyError(err))
    }
  }

  const logout = async () => {
    setBusy(true)
    setError(null)
    try {
      await signOutLobby()
      await checkLobby()
    } catch (err) {
      setError(describeLobbyError(err))
    } finally {
      setBusy(false)
    }
  }

  const actionClass = cn(
    'inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm transition-colors',
    'focus:outline-none focus:ring-2 focus:ring-vale-400 disabled:opacity-50 disabled:cursor-not-allowed'
  )

  return (
    <section
      className="w-full rounded-xl border border-slate-700/60 bg-slate-900/60 backdrop-blur p-4 space-y-3"
      data-testid="lobby-account-panel"
      data-status={status}
      aria-label="遊戲王大廳帳號"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-slate-300">遊戲王大廳帳號</span>
        {status === 'checking' && <span className="text-xs text-slate-500">確認登入狀態中…</span>}
      </div>

      {status === 'signed-out' && (
        <button
          type="button"
          className={cn(actionClass, 'w-full justify-center bg-vale-600 hover:bg-vale-500 text-white')}
          onClick={login}
          data-testid="lobby-login-button"
        >
          <LogIn className="w-4 h-4" />
          登入遊戲王大廳
        </button>
      )}

      {status === 'unreachable' && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-slate-400" data-testid="lobby-unreachable">
            目前連不到遊戲王大廳，登入後才能遊玩。
          </p>
          <button
            type="button"
            className={cn(actionClass, 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600')}
            onClick={() => void checkLobby()}
            data-testid="lobby-retry-button"
          >
            <RotateCw className="w-4 h-4" />
            重試
          </button>
        </div>
      )}

      {status === 'signed-in' && lobbyUser && (
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-slate-100">
            <UserCheck className="w-4 h-4 text-emerald-400" />
            <span data-testid="lobby-player-name">{lobbyUser.name}</span>
          </span>
          <button
            type="button"
            className={cn(actionClass, 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600')}
            onClick={logout}
            disabled={busy}
            data-testid="lobby-logout-button"
          >
            <LogOut className="w-4 h-4" />
            登出
          </button>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-400" role="alert" data-testid="lobby-error">
          {error}
        </p>
      )}
    </section>
  )
}

export default LobbyAccountPanel
