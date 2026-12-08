import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BASE_CARDS } from '@/data/cards/base-cards'
import { ALL_DLC_CARDS } from '@/data/dlc-cards'
import { getCardImagePath, PLACEHOLDER_IMAGE } from '../card-images'

const ROOT = resolve(__dirname, '../../..')
const PUBLIC = join(ROOT, 'public')
const BASE_URL = import.meta.env.BASE_URL

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

/** 網址對應到 public/ 底下的檔案是否存在 */
function servedFileExists(url: string): boolean {
  return existsSync(join(PUBLIC, url.slice(BASE_URL.length)))
}

describe('static assets', () => {
  it('每張卡（基本＋DLC）都對到 public/ 裡真的存在的卡圖', () => {
    const missing = [...BASE_CARDS, ...ALL_DLC_CARDS]
      .map(card => ({ id: card.id, url: getCardImagePath(card.id) }))
      .filter(({ url }) => url === PLACEHOLDER_IMAGE || !servedFileExists(url))
    expect(missing).toEqual([])
  })

  it('找不到卡圖時用內嵌圖，不發出網路請求', () => {
    expect(getCardImagePath('NO_SUCH_CARD')).toMatch(/^data:image\/svg\+xml,/)
  })

  it('原始碼寫死的靜態檔網址都存在於 public/', () => {
    const sources = walk(join(ROOT, 'src')).filter(f => /\.(ts|tsx)$/.test(f) && !/__tests__|\.test\./.test(f))
    const missing: string[] = []
    for (const file of sources) {
      const raw = readFileSync(file, 'utf8')
      const basePath = raw.match(/const BASE_PATH = '(\/the-vale-of-eternity)'/)?.[1]
      const text = basePath ? raw.replaceAll('${BASE_PATH}', basePath) : raw
      for (const m of text.matchAll(/\/the-vale-of-eternity\/([\w./-]+\.(?:png|webp|jpe?g|svg|gif|mp3|mp4|wav|ogg))/g)) {
        if (!existsSync(join(PUBLIC, m[1]))) missing.push(`${relative(ROOT, file)}: ${m[0]}`)
      }
    }
    expect(missing).toEqual([])
  })
})
