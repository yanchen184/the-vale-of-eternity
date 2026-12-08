import { rankFinalStandings, type FinalRankingInput, type FinalStanding } from './final-ranking'

export interface LoadRetryOptions {
  /** 單次讀取的逾時毫秒數 */
  timeoutMs: number
  /** 總嘗試次數（含第一次） */
  attempts: number
  /** 兩次嘗試之間的等待毫秒數 */
  retryDelayMs: number
}

export const DEFAULT_FINAL_STANDINGS_OPTIONS: LoadRetryOptions = {
  timeoutMs: 5000,
  attempts: 3,
  retryDelayMs: 1000,
}

export type FinalStandingsResult<T extends FinalRankingInput> =
  | { source: 'server'; standings: FinalStanding<T>[] }
  | { source: 'local'; standings: FinalStanding<T>[]; error: string }

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`讀取逾時（${timeoutMs} ms）`)), timeoutMs)
    promise.then(
      value => { clearTimeout(timer); resolve(value) },
      error => { clearTimeout(timer); reject(error) },
    )
  })
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/** 每次嘗試都有逾時；全部失敗時丟出最後一次的錯誤 */
export async function loadWithRetry<T>(load: () => Promise<T>, options: LoadRetryOptions): Promise<T> {
  let lastError: unknown = new Error('未嘗試讀取')
  for (let attempt = 1; attempt <= options.attempts; attempt++) {
    try {
      return await withTimeout(load(), options.timeoutMs)
    } catch (error) {
      lastError = error
      if (attempt < options.attempts) await sleep(options.retryDelayMs)
    }
  }
  throw new Error(errorMessage(lastError))
}

/**
 * 先向伺服器讀最終名次；讀不到時改用本機已同步的玩家資料排名，並附上錯誤原因。
 * 本機也沒有玩家資料時丟出錯誤。
 */
export async function loadFinalStandings<T extends FinalRankingInput>(
  load: () => Promise<FinalStanding<T>[]>,
  localPlayers: readonly T[],
  options: LoadRetryOptions = DEFAULT_FINAL_STANDINGS_OPTIONS,
): Promise<FinalStandingsResult<T>> {
  try {
    return { source: 'server', standings: await loadWithRetry(load, options) }
  } catch (error) {
    if (localPlayers.length === 0) throw error
    return { source: 'local', standings: rankFinalStandings(localPlayers), error: errorMessage(error) }
  }
}
