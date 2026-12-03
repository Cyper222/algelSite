const mediaPaths = /^\/(?:media|assets)\/(movie-scene\.mp4|piano\.mp3)$/;

export function mediaAssetPath(path) {
  const match = mediaPaths.exec(path);
  return match && '/assets/' + match[1];
}

export function mediaInterval(range, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  if (!match || size === 0 || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const suffix = Number(match[2]);
    return suffix > 0 ? [Math.max(0,size-suffix),size-1] : null;
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]),size-1) : size-1;
  return start < size && start <= end ? [start,end] : null;
}

function assetSize(headers) {
  const length = headers.get('Content-Length');
  if (length === null || !/^\d+$/.test(length)) return undefined;
  const n = Number(length);
  return Number.isSafeInteger(n) ? n : undefined;
}

function ifRangeMatches(value, headers) {
  if (!value) return true;
  if (value.startsWith('"')) return headers.get('ETag') === value;
  const modified = Date.parse(headers.get('Last-Modified') || '');
  const target = Date.parse(value);
  return Number.isFinite(modified) && Number.isFinite(target) && modified <= target;
}

function byteSlice(stream, start, end) {
  const reader = stream.getReader();
  let position = 0;
  return new ReadableStream({
    async pull(controller) {
      // Only a single upstream chunk is retained while skipping to a seek position.
      while (position <= end) {
        const {done,value} = await reader.read();
        if (done) { controller.error(new Error('Unexpected end of media'));return; }
        const offset = position;
        position += value.byteLength;
        if (position <= start) continue;
        const from = Math.max(0,start-offset);
        const to = Math.min(value.byteLength,end-offset+1);
        controller.enqueue(value.subarray(from,to));
        if (position > end) {
          controller.close();
          void reader.cancel().catch(() => undefined);
        }
        return;
      }
    },
    cancel: reason => reader.cancel(reason)
  });
}

function fixedLength(stream, size) {
  // workerd derives the outgoing Content-Length from the stream type.
  if (typeof FixedLengthStream === 'undefined') return stream;
  const fixed = new FixedLengthStream(size);
  void stream.pipeTo(fixed.writable).catch(() => undefined);
  return fixed.readable;
}

async function countBytes(response) {
  if (!response.body) return 0;
  const reader = response.body.getReader();
  let count = 0;
  for (;;) {
    const {value,done} = await reader.read();
    if (done) return count;
    count += value.byteLength;
  }
}

export async function serveMedia(request, assets, pathname) {
  if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  const url = new URL(request.url);
  url.pathname = pathname;
  const range = request.headers.get('Range');
  const headers = new Headers(request.headers);
  headers.set('Accept-Encoding','identity');
  let upstream = await assets.fetch(new Request(url,{method:request.method,headers}));
  const output = new Headers(upstream.headers);
  output.set('Accept-Ranges','bytes');
  // Reuse a native range response if the asset binding already handled the request.
  if (upstream.status !== 200 || !range || !ifRangeMatches(headers.get('If-Range'),upstream.headers)) {
    return new Response(request.method === 'HEAD' ? null : upstream.body,{status:upstream.status,headers:output});
  }
  let size = assetSize(upstream.headers);
  // An uncommon asset store may omit length even on HEAD. Count its stream and
  // reopen on a separate internal fetch; no complete film is buffered in memory.
  if (size === undefined) {
    const fullHeaders = new Headers(headers);
    fullHeaders.delete('Range');
    fullHeaders.delete('If-Range');
    const fullRequest = () => new Request(url,{method:'GET',headers:fullHeaders});
    if (request.method === 'HEAD') upstream = await assets.fetch(fullRequest());
    size = assetSize(upstream.headers) ?? await countBytes(upstream);
    if (request.method === 'GET' && upstream.bodyUsed) upstream = await assets.fetch(fullRequest());
    if (request.method === 'HEAD') void upstream.body?.cancel().catch(() => undefined);
  }
  const bytes = mediaInterval(range,size);
  if (!bytes) {
    void upstream.body?.cancel().catch(() => undefined);
    output.set('Content-Range','bytes */' + size);
    output.set('Content-Length','0');
    return new Response(null,{status:416,headers:output});
  }
  const [start,end] = bytes;
  const length = end-start+1;
  output.set('Content-Range',`bytes ${start}-${end}/${size}`);
  output.set('Content-Length',String(length));
  if (request.method === 'HEAD') return new Response(null,{status:206,headers:output});
  if (!upstream.body) return new Response(null,{status:502});
  const body = fixedLength(byteSlice(upstream.body,start,end),length);
  return new Response(body,{status:206,headers:output});
}
