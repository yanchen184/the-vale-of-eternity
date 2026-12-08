import { describe, expect, it } from 'vitest'
import { withRange } from '../../worker/media-range'

const BYTES = new Uint8Array(Array.from({ length: 100 }, (_, i) => i))
const asset = () => new Response(BYTES, { headers: { 'Content-Type': 'video/mp4' } })
const req = (range?: string, method = 'GET') =>
  new Request('https://vale.yanchen.app/the-vale-of-eternity/media/a.mp4', { method, headers: range ? { Range: range } : {} })

describe('媒體檔 Range 請求', () => {
  it('沒帶 Range 回 200 整檔並宣告 Accept-Ranges', async () => {
    const res = await withRange(req(), asset())
    expect(res.status).toBe(200)
    expect(res.headers.get('Accept-Ranges')).toBe('bytes')
    expect(res.headers.get('Content-Length')).toBe('100')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES)
  })

  it('bytes=10-19 回 206 與對應片段', async () => {
    const res = await withRange(req('bytes=10-19'), asset())
    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Range')).toBe('bytes 10-19/100')
    expect(res.headers.get('Content-Length')).toBe('10')
    expect(res.headers.get('Content-Type')).toBe('video/mp4')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES.slice(10, 20))
  })

  it('開放結尾 bytes=90- 取到最後', async () => {
    const res = await withRange(req('bytes=90-'), asset())
    expect(res.headers.get('Content-Range')).toBe('bytes 90-99/100')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES.slice(90))
  })

  it('結尾超出檔案大小時截到最後一個位元組', async () => {
    const res = await withRange(req('bytes=0-1000'), asset())
    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Range')).toBe('bytes 0-99/100')
  })

  it('後綴 bytes=-5 取最後 5 個位元組', async () => {
    const res = await withRange(req('bytes=-5'), asset())
    expect(res.headers.get('Content-Range')).toBe('bytes 95-99/100')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES.slice(95))
  })

  it('起點超出檔案回 416', async () => {
    const res = await withRange(req('bytes=100-'), asset())
    expect(res.status).toBe(416)
    expect(res.headers.get('Content-Range')).toBe('bytes */100')
  })

  it('無法解析或多段的 Range 回 200 整檔', async () => {
    for (const range of ['bytes=a-b', 'bytes=0-1,5-6', 'items=0-1', 'bytes=5-2']) {
      const res = await withRange(req(range), asset())
      expect(res.status).toBe(200)
    }
  })

  it('HEAD 回大小但沒有內容', async () => {
    const res = await withRange(req(undefined, 'HEAD'), asset())
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Length')).toBe('100')
    expect(res.body).toBeNull()
  })

  it('非 200 的資產回應原樣傳回', async () => {
    const missing = new Response('Not Found', { status: 404 })
    expect(await withRange(req('bytes=0-1'), missing)).toBe(missing)
  })
})
