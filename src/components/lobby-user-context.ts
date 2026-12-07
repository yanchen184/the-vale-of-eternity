import { createContext, useContext } from 'react'
import type { LobbyUser } from '@/services/lobby'

export const LobbyUserContext = createContext<LobbyUser | null>(null)

/** 取得 RequireLobby 已確認的大廳帳號。 */
export function useLobbyUser(): LobbyUser {
  const user = useContext(LobbyUserContext)
  if (!user) throw new Error('useLobbyUser 只能用在 RequireLobby 之內')
  return user
}
