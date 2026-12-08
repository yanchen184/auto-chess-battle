/**
 * 為 assets 回應補上 HTTP Range（RFC 9110 §14）：Workers assets 對 Range 請求回 200 整檔，
 * Safari 播放 <video> 需要 206 Partial Content。只處理單一範圍，多重範圍照回整檔。
 */

/** 解析 Range 標頭；回傳 { start, end }、'unsatisfiable'，或 null（不處理，照回整檔） */
export function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? '').trim());
  if (!match || (match[1] === '' && match[2] === '')) return null;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (suffix === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(match[1]);
  const end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (start >= size || start > end) return 'unsatisfiable';
  return { start, end };
}

/** 依請求的 Range 把 assets 的整檔回應轉成 206／416；其餘情況加上 Accept-Ranges 後原樣回傳 */
export async function withRange(request, response) {
  if (response.status !== 200) return response;
  const headers = new Headers(response.headers);
  headers.set('Accept-Ranges', 'bytes');
  const header = request.headers.get('Range');
  if (!header || request.method !== 'GET') return new Response(response.body, { status: 200, headers });

  const body = await response.arrayBuffer();
  const range = parseRange(header, body.byteLength);
  if (range === null) return new Response(body, { status: 200, headers });
  if (range === 'unsatisfiable') {
    headers.set('Content-Range', `bytes */${body.byteLength}`);
    headers.delete('Content-Length');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${range.start}-${range.end}/${body.byteLength}`);
  headers.set('Content-Length', String(range.end - range.start + 1));
  return new Response(body.slice(range.start, range.end + 1), { status: 206, headers });
}
