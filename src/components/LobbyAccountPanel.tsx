/**
 * 首頁的遊戲王大廳帳號面板：顯示大廳登入狀態，提供以大廳帳號進入與登出。
 * 以大廳帳號進入後，Firebase uid 為 lobby-<大廳 id>，玩家名稱固定為大廳暱稱。
 */
import { useCallback, useEffect, useState } from 'react'
import { LogIn, LogOut, UserCheck } from 'lucide-react'
import { auth } from '@/lib/firebase'
import { currentLobbyName, signInWithLobby, signOutLobby } from '@/services/identity'
import { describeLobbyError, goToLobbyLogin, isLobbyUid, lobbySession, type LobbyUser } from '@/services/lobby'
import { cn } from '@/lib/utils'

type Status = 'checking' | 'signed-in' | 'signed-out' | 'unreachable' | 'lobby-player'

interface LobbyAccountPanelProps {
  /** 以大廳帳號進入時回傳大廳暱稱；登出或非大廳帳號時為 null。 */
  onLobbyName: (name: string | null) => void
}

export function LobbyAccountPanel({ onLobbyName }: LobbyAccountPanelProps) {
  const [status, setStatus] = useState<Status>('checking')
  const [lobbyUser, setLobbyUser] = useState<LobbyUser | null>(null)
  const [playerName, setPlayerName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const checkLobby = useCallback(async () => {
    try {
      const user = await lobbySession()
      setLobbyUser(user)
      setStatus(user ? 'signed-in' : 'signed-out')
    } catch {
      setStatus('unreachable')
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      await auth.authStateReady()
      if (cancelled) return
      if (isLobbyUid(auth.currentUser?.uid)) {
        const name = await currentLobbyName()
        if (cancelled) return
        if (name) {
          setPlayerName(name)
          setStatus('lobby-player')
          onLobbyName(name)
          return
        }
      }
      await checkLobby()
    })()
    return () => {
      cancelled = true
    }
  }, [checkLobby, onLobbyName])

  const enter = async () => {
    setBusy(true)
    setError(null)
    try {
      const { name } = await signInWithLobby()
      setPlayerName(name)
      setStatus('lobby-player')
      onLobbyName(name)
    } catch (err) {
      setError(describeLobbyError(err))
    } finally {
      setBusy(false)
    }
  }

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
      setPlayerName(null)
      setLobbyUser(null)
      onLobbyName(null)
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

      {status === 'signed-in' && lobbyUser && (
        <button
          type="button"
          className={cn(actionClass, 'w-full justify-center bg-vale-600 hover:bg-vale-500 text-white')}
          onClick={enter}
          disabled={busy}
          data-testid="lobby-enter-button"
        >
          <LogIn className="w-4 h-4" />
          以大廳帳號「{lobbyUser.name}」進入
        </button>
      )}

      {status === 'signed-out' && (
        <button
          type="button"
          className={cn(actionClass, 'w-full justify-center bg-slate-700 hover:bg-slate-600 text-slate-100')}
          onClick={login}
          data-testid="lobby-login-button"
        >
          <LogIn className="w-4 h-4" />
          登入遊戲王大廳
        </button>
      )}

      {status === 'unreachable' && (
        <p className="text-sm text-slate-400" data-testid="lobby-unreachable">
          目前連不到遊戲王大廳，仍可用暱稱直接遊玩。
        </p>
      )}

      {status === 'lobby-player' && playerName && (
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-slate-100">
            <UserCheck className="w-4 h-4 text-emerald-400" />
            <span data-testid="lobby-player-name">{playerName}</span>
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
