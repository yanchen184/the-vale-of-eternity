/** 瀏覽器到對局伺服器的唯一連線；資料庫讀取與遊戲動作都經過它。 */
import { RemoteConnection } from '@/lib/db-remote'
import { lobbyTicket } from './lobby'

function socketUrl(): string {
  const { protocol, host } = window.location
  return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/api/ws`
}

export const gameConnection = new RemoteConnection({ url: socketUrl(), ticket: lobbyTicket })
