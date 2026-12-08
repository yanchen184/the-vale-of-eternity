/**
 * 遊戲資料庫的存取介面，函式名稱與行為比照 firebase/database（ref、get、set、update、runTransaction、onValue…），
 * 讓遊戲規則程式碼在瀏覽器與 Cloudflare Worker 共用。實際讀寫由 Database 設定的 DbBackend 執行：
 * 伺服器與測試用 db-memory.ts，瀏覽器用 db-remote.ts。
 */

/** 伺服器拒絕讀取（呼叫者不是該房間成員）時的錯誤訊息。 */
export const READ_DENIED = '沒有讀取權限'

export interface QuerySpec {
  orderByChild?: string
  limitToLast?: number
}

export interface TransactionOutcome {
  committed: boolean
  value: unknown
}

export interface DbBackend {
  read(path: string, query?: QuerySpec): Promise<unknown>
  write(path: string, value: unknown): Promise<void>
  update(path: string, values: Record<string, unknown>): Promise<void>
  /** apply 回傳 undefined 表示放棄寫入。 */
  transaction(path: string, apply: (current: unknown) => unknown): Promise<TransactionOutcome>
  /** 先以目前的值呼叫 onChange，之後每次變動再呼叫；回傳取消訂閱的函式。 */
  subscribe(path: string, query: QuerySpec | undefined, onChange: (value: unknown) => void, onError: (error: Error) => void): () => void
}

export class Database {
  private current: DbBackend | null = null

  use(backend: DbBackend): void {
    this.current = backend
  }

  get backend(): DbBackend {
    if (!this.current) throw new Error('資料庫尚未設定')
    return this.current
  }
}

export interface DatabaseReference {
  readonly db: Database
  readonly path: string
  readonly key: string | null
}

export interface Query {
  readonly ref: DatabaseReference
  readonly spec: QuerySpec
}

type Target = DatabaseReference | Query

const isQuery = (target: Target): target is Query => 'spec' in target

export function normalizePath(path: string): string {
  return path.split('/').filter(Boolean).join('/')
}

export function ref(db: Database, path = ''): DatabaseReference {
  const normalized = normalizePath(path)
  const segments = normalized.split('/')
  return { db, path: normalized, key: normalized === '' ? null : segments[segments.length - 1] }
}

export function child(parent: DatabaseReference, path: string): DatabaseReference {
  return ref(parent.db, `${parent.path}/${path}`)
}

type QueryConstraint = (spec: QuerySpec) => QuerySpec

export const orderByChild = (path: string): QueryConstraint => spec => ({ ...spec, orderByChild: path })
export const limitToLast = (limit: number): QueryConstraint => spec => ({ ...spec, limitToLast: limit })

export function query(target: DatabaseReference, ...constraints: QueryConstraint[]): Query {
  return { ref: target, spec: constraints.reduce<QuerySpec>((spec, apply) => apply(spec), {}) }
}

/** Firebase 的鍵排序：整數鍵依數值在前，其餘依字串。 */
const INTEGER_KEY = /^(0|-?[1-9]\d{0,8})$/
export function compareKeys(a: string, b: string): number {
  const ai = INTEGER_KEY.test(a)
  const bi = INTEGER_KEY.test(b)
  if (ai && bi) return Number(a) - Number(b)
  if (ai) return -1
  if (bi) return 1
  return a < b ? -1 : a > b ? 1 : 0
}

function childValue(value: unknown, path: string): unknown {
  let node = value
  for (const segment of normalizePath(path).split('/')) {
    if (node === null || typeof node !== 'object') return null
    node = (node as Record<string, unknown>)[segment] ?? null
  }
  return node
}

/** 依 orderByChild 排序的鍵；子值相同或不存在時依鍵排序（null 最前，與 Firebase 一致）。 */
export function orderedKeys(value: unknown, spec: QuerySpec = {}): string[] {
  if (value === null || typeof value !== 'object') return []
  const keys = Object.keys(value as Record<string, unknown>)
  if (!spec.orderByChild) return keys.sort(compareKeys)
  const rank = (v: unknown): [number, unknown] =>
    v === null || v === undefined ? [0, null] : typeof v === 'boolean' ? [1, v] : typeof v === 'number' ? [2, v] : typeof v === 'string' ? [3, v] : [4, null]
  return keys.sort((a, b) => {
    const [ra, va] = rank(childValue((value as Record<string, unknown>)[a], spec.orderByChild!))
    const [rb, vb] = rank(childValue((value as Record<string, unknown>)[b], spec.orderByChild!))
    if (ra !== rb) return ra - rb
    if (va !== vb && va !== null && vb !== null) return (va as number | string) < (vb as number | string) ? -1 : 1
    return compareKeys(a, b)
  })
}

/** 套用查詢條件，回傳只含符合鍵的物件；沒有符合時回傳 null。 */
export function applyQuery(value: unknown, spec?: QuerySpec): unknown {
  if (!spec || (spec.orderByChild === undefined && spec.limitToLast === undefined)) return value
  if (value === null || typeof value !== 'object') return null
  let keys = orderedKeys(value, spec)
  if (spec.limitToLast !== undefined) keys = keys.slice(Math.max(0, keys.length - spec.limitToLast))
  if (keys.length === 0) return null
  const source = value as Record<string, unknown>
  return Object.fromEntries(keys.map(key => [key, source[key]]))
}

export class DataSnapshot {
  constructor(
    readonly key: string | null,
    private readonly value: unknown,
    private readonly spec?: QuerySpec
  ) {}

  exists(): boolean {
    return this.value !== null && this.value !== undefined
  }

  val(): any {
    return this.value ?? null
  }

  /** 依查詢順序（沒有查詢時依鍵）逐一呼叫；callback 回傳 true 時停止。 */
  forEach(callback: (child: DataSnapshot) => boolean | void): boolean {
    for (const key of orderedKeys(this.value, this.spec)) {
      const childData = (this.value as Record<string, unknown>)[key]
      if (callback(new DataSnapshot(key, childData)) === true) return true
    }
    return false
  }
}

export interface TransactionResult {
  committed: boolean
  snapshot: DataSnapshot
}

const targetRef = (target: Target): DatabaseReference => (isQuery(target) ? target.ref : target)
const targetSpec = (target: Target): QuerySpec | undefined => (isQuery(target) ? target.spec : undefined)

export async function get(target: Target): Promise<DataSnapshot> {
  const at = targetRef(target)
  const value = await at.db.backend.read(at.path, targetSpec(target))
  return new DataSnapshot(at.key, value, targetSpec(target))
}

export function set(target: DatabaseReference, value: unknown): Promise<void> {
  return target.db.backend.write(target.path, value)
}

export function update(target: DatabaseReference, values: Record<string, unknown>): Promise<void> {
  return target.db.backend.update(target.path, values)
}

export function remove(target: DatabaseReference): Promise<void> {
  return target.db.backend.write(target.path, null)
}

export async function runTransaction(
  target: DatabaseReference,
  apply: (current: any) => unknown
): Promise<TransactionResult> {
  const outcome = await target.db.backend.transaction(target.path, apply)
  return { committed: outcome.committed, snapshot: new DataSnapshot(target.key, outcome.value) }
}

const PUSH_CHARS = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz'
let lastPushTime = 0
let lastRandom: number[] = []

/** Firebase 格式的 push 鍵：前 8 碼為毫秒時間，同一毫秒內遞增，字串排序即建立順序。 */
export function pushKey(now = Date.now()): string {
  const sameTime = now === lastPushTime
  lastPushTime = now
  let time = now
  const timeChars = new Array<string>(8)
  for (let i = 7; i >= 0; i--) {
    timeChars[i] = PUSH_CHARS.charAt(time % 64)
    time = Math.floor(time / 64)
  }
  if (!sameTime) {
    lastRandom = Array.from({ length: 12 }, () => Math.floor(Math.random() * 64))
  } else {
    let i = 11
    for (; i >= 0 && lastRandom[i] === 63; i--) lastRandom[i] = 0
    if (i >= 0) lastRandom[i]++
  }
  return timeChars.join('') + lastRandom.map(n => PUSH_CHARS.charAt(n)).join('')
}

export async function push(parent: DatabaseReference, value: unknown): Promise<DatabaseReference> {
  const created = child(parent, pushKey())
  await set(created, value)
  return created
}

type Listener = { db: Database; unsubscribe: () => void }
const listeners = new Map<string, Listener[]>()
const listenerKey = (target: DatabaseReference) => target.path

export function onValue(
  target: Target,
  callback: (snapshot: DataSnapshot) => void,
  onError?: (error: Error) => void
): () => void {
  const at = targetRef(target)
  const spec = targetSpec(target)
  let active = true
  const stop = at.db.backend.subscribe(
    at.path,
    spec,
    value => active && callback(new DataSnapshot(at.key, value, spec)),
    error => active && onError?.(error)
  )
  const entry: Listener = {
    db: at.db,
    unsubscribe: () => {
      if (!active) return
      active = false
      stop()
      const list = listeners.get(listenerKey(at)) ?? []
      listeners.set(listenerKey(at), list.filter(item => item !== entry))
    },
  }
  listeners.set(listenerKey(at), [...(listeners.get(listenerKey(at)) ?? []), entry])
  return entry.unsubscribe
}

/** 取消這個位置上（含查詢）以 onValue 註冊的所有訂閱。 */
export function off(target: Target): void {
  const at = targetRef(target)
  for (const entry of listeners.get(listenerKey(at)) ?? []) {
    if (entry.db === at.db) entry.unsubscribe()
  }
}
