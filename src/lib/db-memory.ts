/**
 * 記憶體中的 DbBackend，資料形狀比照 Firebase Realtime Database：
 * 陣列存成以索引為鍵的物件、null 與空物件會被移除、寫入 undefined 會丟錯，
 * 讀出時鍵全為整數且夠密集的物件轉回陣列。
 *
 * 設定 persistence 時，資料以「前兩層路徑」（例如 games/<id>、roomCodes/<code>）為單位，
 * 第一次存取時 load，flush() 時把改過的單位 save；不能讀寫整個集合（路徑少於兩層）。
 */
import { applyQuery, normalizePath, type DbBackend, type QuerySpec, type TransactionOutcome } from './db'

type Tree = Record<string, unknown>

export interface Persistence {
  load(key: string): unknown
  save(key: string, value: unknown): void
}

const UNIT_DEPTH = 2
const INTEGER_KEY = /^(0|[1-9]\d*)$/

const segmentsOf = (path: string): string[] => (path === '' ? [] : normalizePath(path).split('/'))
const isTree = (value: unknown): value is Tree => value !== null && typeof value === 'object' && !Array.isArray(value)

/** 轉成 Firebase 的儲存形狀；值不存在（全被移除）時回傳 null。 */
export function toStored(value: unknown, path = ''): unknown {
  if (value === undefined) throw new Error(`不能寫入 undefined：${path || '/'}`)
  if (value === null) return null
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`不能寫入 ${value}：${path || '/'}`)
  if (typeof value !== 'object') return value
  const entries = Array.isArray(value) ? value.map((item, index) => [String(index), item] as const) : Object.entries(value)
  const stored: Tree = {}
  for (const [key, item] of entries) {
    const child = toStored(item, `${path}/${key}`)
    if (child !== null) stored[key] = child
  }
  return Object.keys(stored).length === 0 ? null : stored
}

/** 深拷貝並把鍵全為整數、且最大鍵小於數量兩倍的物件轉成陣列（缺的位置補 null）。 */
export function toPlain(value: unknown): unknown {
  if (!isTree(value)) return value
  const keys = Object.keys(value)
  if (keys.length > 0 && keys.every(key => INTEGER_KEY.test(key))) {
    const max = Math.max(...keys.map(Number))
    if (max < keys.length * 2) {
      return Array.from({ length: max + 1 }, (_, index) => (index in value ? toPlain(value[String(index)]) : null))
    }
  }
  return Object.fromEntries(keys.map(key => [key, toPlain(value[key])]))
}

interface Subscription {
  path: string
  query?: QuerySpec
  last: string | null
  onChange: (value: unknown) => void
}

const overlaps = (a: string, b: string) => a === '' || b === '' || a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)

export class MemoryBackend implements DbBackend {
  private root: Tree = {}
  private readonly loaded = new Set<string>()
  private readonly dirty = new Set<string>()
  private readonly subscriptions = new Set<Subscription>()

  constructor(private readonly persistence?: Persistence) {}

  /** 把改過的單位寫回 persistence；沒有設定 persistence 時不做事。 */
  flush(): void {
    if (!this.persistence) return
    for (const key of this.dirty) {
      const [collection, id] = key.split('/')
      const value = (this.root[collection] as Tree | undefined)?.[id]
      this.persistence.save(key, value ?? null)
    }
    this.dirty.clear()
  }

  /** 丟掉已載入的資料，下次存取時重新 load。 */
  evict(): void {
    this.root = {}
    this.loaded.clear()
    this.dirty.clear()
  }

  private unitOf(segments: string[], writing: boolean): string | null {
    if (!this.persistence) return null
    if (segments.length < UNIT_DEPTH) {
      throw new Error(`不能${writing ? '寫入' : '讀取'}整個集合：${segments.join('/') || '/'}`)
    }
    const key = segments.slice(0, UNIT_DEPTH).join('/')
    if (!this.loaded.has(key)) {
      this.loaded.add(key)
      const value = toStored(this.persistence.load(key) ?? null)
      if (value !== null) {
        const [collection, id] = segments
        this.root = { ...this.root, [collection]: { ...((this.root[collection] as Tree | undefined) ?? {}), [id]: value } }
      }
    }
    return key
  }

  private node(path: string): unknown {
    const segments = segmentsOf(path)
    this.unitOf(segments, false)
    let node: unknown = this.root
    for (const segment of segments) {
      if (!isTree(node)) return null
      node = node[segment] ?? null
    }
    return node
  }

  private place(path: string, value: unknown): void {
    const segments = segmentsOf(path)
    const unit = this.unitOf(segments, true)
    const stored = toStored(value, `/${path}`)
    const assign = (node: unknown, depth: number): unknown => {
      if (depth === segments.length) return stored
      const tree: Tree = isTree(node) ? { ...node } : {}
      const child = assign(tree[segments[depth]], depth + 1)
      if (child === null) delete tree[segments[depth]]
      else tree[segments[depth]] = child
      return Object.keys(tree).length === 0 ? null : tree
    }
    this.root = (assign(this.root, 0) as Tree | null) ?? {}
    if (unit) this.dirty.add(unit)
  }

  private notify(paths: string[]): void {
    for (const subscription of this.subscriptions) {
      if (subscription.last === null || !paths.some(path => overlaps(path, subscription.path))) continue
      const value = applyQuery(toPlain(this.node(subscription.path)), subscription.query)
      const serialized = JSON.stringify(value)
      if (serialized === subscription.last) continue
      subscription.last = serialized
      subscription.onChange(value)
    }
  }

  readNow(path: string, query?: QuerySpec): unknown {
    return applyQuery(toPlain(this.node(normalizePath(path))), query)
  }

  async read(path: string, query?: QuerySpec): Promise<unknown> {
    return this.readNow(path, query)
  }

  async write(path: string, value: unknown): Promise<void> {
    const at = normalizePath(path)
    this.place(at, value)
    this.notify([at])
  }

  async update(path: string, values: Record<string, unknown>): Promise<void> {
    const base = normalizePath(path)
    const paths = Object.keys(values).map(key => normalizePath(`${base}/${key}`))
    for (const [index, key] of Object.keys(values).entries()) {
      this.place(paths[index], values[key])
    }
    this.notify(paths)
  }

  async transaction(path: string, apply: (current: unknown) => unknown): Promise<TransactionOutcome> {
    const at = normalizePath(path)
    const next = apply(toPlain(this.node(at)))
    if (next === undefined) return { committed: false, value: toPlain(this.node(at)) }
    this.place(at, next)
    this.notify([at])
    return { committed: true, value: toPlain(this.node(at)) }
  }

  subscribe(path: string, query: QuerySpec | undefined, onChange: (value: unknown) => void, onError: (error: Error) => void): () => void {
    const at = normalizePath(path)
    const subscription: Subscription = { path: at, query, last: null, onChange }
    this.subscriptions.add(subscription)
    queueMicrotask(() => {
      if (!this.subscriptions.has(subscription)) return
      try {
        const value = applyQuery(toPlain(this.node(at)), query)
        subscription.last = JSON.stringify(value)
        onChange(value)
      } catch (error) {
        this.subscriptions.delete(subscription)
        onError(error instanceof Error ? error : new Error(String(error)))
      }
    })
    return () => {
      this.subscriptions.delete(subscription)
    }
  }
}
