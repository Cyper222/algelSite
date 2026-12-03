import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaAssetPath,serveMedia } from './media.mjs';

const original = Uint8Array.from({length:400},(_,i) => i % 251);
function fullAsset(includeLength=true) {
  return {
    async fetch(request) {
      assert.equal(new URL(request.url).pathname,'/assets/movie-scene.mp4');
      const headers = {'Content-Type':'video/mp4', ETag:'"movie"'};
      if (includeLength) headers['Content-Length']=String(original.length);
      const body = request.method === 'HEAD' ? null : new ReadableStream({
        start(c) {
          for (let i=0;i<original.length;i+=17) c.enqueue(original.subarray(i,i+17));
          c.close();
        }
      });
      return new Response(body,{status:200,headers});
    }
  };
}
test('media alias, direct filename, pass-through and full-body asset range adaptation',async () => {
  for (const prefix of ['media','assets']) {
    for(const name of ['movie-scene.mp4','piano.mp3']) assert.equal(mediaAssetPath('/'+prefix+'/'+name),'/assets/'+name);
  }
  assert.equal(mediaAssetPath('/media/private.jpg'),null);
  for (const availableLength of [true,false]) {
    const asset=fullAsset(availableLength);
    const get=(range,method='GET',extra={}) => serveMedia(
      new Request('https://postcard.example/media/movie-scene.mp4',{method,headers:{...(range?{Range:range}:{}),...extra}}),
      asset,'/assets/movie-scene.mp4');
    const plain=await get(null);assert.equal(plain.status,200);assert.deepEqual(new Uint8Array(await plain.arrayBuffer()),original);
    for(const [range,start,end] of [['bytes=0-1',0,1],['bytes=13-57',13,57],['bytes=-30',370,399],['bytes=50-',50,399],['bytes=15-900',15,399],['bytes=0-',0,399]]) {
      const response=await get(range);
      assert.equal(response.status,206);assert.equal(response.headers.get('Content-Range'),`bytes ${start}-${end}/400`);
      assert.equal(response.headers.get('Content-Length'),String(end-start+1));
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()),original.subarray(start,end+1));
      const head=await get(range,'HEAD');
      assert.equal(head.status,206);assert.equal(head.body,null);assert.equal(head.headers.get('Content-Length'),String(end-start+1));
    }
    for (const range of ['bytes=400-','bytes=6-5','bytes=-0','bytes=','bytes=0-4,9-20']) {
      const response=await get(range);assert.equal(response.status,416);assert.equal(response.headers.get('Content-Range'),'bytes */400');
    }
    assert.equal((await get('bytes=0-1','GET',{'If-Range':'"older"'})).status,200);
    assert.equal((await get('bytes=0-1','GET',{'If-Range':'"movie"'})).status,206);
  }
});
