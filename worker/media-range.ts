/**
 * 靜態資產不處理 Range（帶 Range 仍回 200 整檔），影片因此無法拖曳進度。
 * 這裡把資產回應依單段 Range 切成 206；多段或無法解析的 Range 回 200 整檔（RFC 9110 允許忽略）。
 */
const RANGE = /^bytes=(\d*)-(\d*)$/

export async function withRange(request: Request, asset: Response): Promise<Response> {
  if (asset.status !== 200) return asset
  const body = new Uint8Array(await asset.arrayBuffer())
  const size = body.byteLength
  const headers = new Headers(asset.headers)
  headers.set('Accept-Ranges', 'bytes')
  const isHead = request.method === 'HEAD'

  const match = RANGE.exec(request.headers.get('Range') ?? '')
  const [, from = '', to = ''] = match ?? []
  const start = from === '' ? size - Number(to) : Number(from)
  const end = from === '' ? size - 1 : to === '' ? size - 1 : Math.min(Number(to), size - 1)
  const valid = match !== null && (from !== '' || to !== '') && (to === '' || from === '' || Number(to) >= start)

  if (!valid) {
    headers.set('Content-Length', String(size))
    return new Response(isHead ? null : body, { status: 200, headers })
  }
  if (start >= size || (from === '' && Number(to) === 0)) {
    headers.delete('Content-Length')
    headers.set('Content-Range', `bytes */${size}`)
    return new Response(null, { status: 416, headers })
  }
  const first = Math.max(0, start)
  headers.set('Content-Range', `bytes ${first}-${end}/${size}`)
  headers.set('Content-Length', String(end - first + 1))
  return new Response(isHead ? null : body.slice(first, end + 1), { status: 206, headers })
}
