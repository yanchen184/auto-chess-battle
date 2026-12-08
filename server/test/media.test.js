import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseRange, withRange } from '../src/media.js';

const bytes = Uint8Array.from({ length: 10 }, (_, i) => i);
const asset = () => new Response(bytes, { status: 200, headers: { 'Content-Type': 'video/mp4' } });
const get = (range, method = 'GET') =>
  new Request('https://example.test/media/a.mp4', { method, headers: range ? { Range: range } : {} });

describe('parseRange', () => {
  it('解析起訖、開放結尾與尾端長度', () => {
    assert.deepEqual(parseRange('bytes=0-3', 10), { start: 0, end: 3 });
    assert.deepEqual(parseRange('bytes=4-', 10), { start: 4, end: 9 });
    assert.deepEqual(parseRange('bytes=-3', 10), { start: 7, end: 9 });
    assert.deepEqual(parseRange('bytes=8-99', 10), { start: 8, end: 9 });
    assert.deepEqual(parseRange('bytes=-99', 10), { start: 0, end: 9 });
  });

  it('超出範圍或起點大於終點為 unsatisfiable', () => {
    assert.equal(parseRange('bytes=10-', 10), 'unsatisfiable');
    assert.equal(parseRange('bytes=5-2', 10), 'unsatisfiable');
    assert.equal(parseRange('bytes=-0', 10), 'unsatisfiable');
  });

  it('格式不符或多重範圍不處理', () => {
    assert.equal(parseRange(null, 10), null);
    assert.equal(parseRange('bytes=-', 10), null);
    assert.equal(parseRange('bytes=0-1,4-5', 10), null);
    assert.equal(parseRange('items=0-1', 10), null);
  });
});

describe('withRange', () => {
  it('沒有 Range 時回整檔並宣告 Accept-Ranges', async () => {
    const res = await withRange(get(), asset());
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Accept-Ranges'), 'bytes');
    assert.equal(res.headers.get('Content-Type'), 'video/mp4');
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), bytes);
  });

  it('單一範圍回 206 與對應位元組', async () => {
    const res = await withRange(get('bytes=2-5'), asset());
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('Content-Range'), 'bytes 2-5/10');
    assert.equal(res.headers.get('Content-Length'), '4');
    assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [2, 3, 4, 5]);
  });

  it('範圍超出檔案回 416', async () => {
    const res = await withRange(get('bytes=20-'), asset());
    assert.equal(res.status, 416);
    assert.equal(res.headers.get('Content-Range'), 'bytes */10');
  });

  it('多重範圍照回整檔', async () => {
    const res = await withRange(get('bytes=0-1,4-5'), asset());
    assert.equal(res.status, 200);
    assert.equal((await res.arrayBuffer()).byteLength, 10);
  });

  it('非 200 的 assets 回應原樣傳回', async () => {
    const missing = new Response('not found', { status: 404 });
    assert.equal(await withRange(get('bytes=0-1'), missing), missing);
  });
});
