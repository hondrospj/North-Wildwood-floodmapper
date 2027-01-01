import { readAppSource } from './app_source.mjs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const html=readAppSource(new URL('../index.html',import.meta.url));
const source=html.slice(html.indexOf('    const rasterObjectUrlUsers ='),html.indexOf('    function cacheBathtubStageOverlay('));
const callbacks=[],revoked=[];
const context=vm.createContext({Map,Set,window:{setTimeout(fn){callbacks.push(fn);return callbacks.length}},URL:{revokeObjectURL(url){revoked.push(url)}},currentFloodLayer:null,pendingFloodLayer:null,preloadPromiseCache:new Map(),drainageRasterImageCache:new Map(),exportImageElementCache:new Map()});
vm.runInContext(source,context);
const flush=()=>{while(callbacks.length)callbacks.shift()()};
// An evicted image can be handed between promise continuations before cleanup.
context.retireRasterObjectUrl('blob:handoff');
const first=context.retainRasterObjectUrl('blob:handoff');
const second=context.retainRasterObjectUrl('blob:handoff');
flush();assert.deepEqual(revoked,[]);
first();first();flush();assert.deepEqual(revoked,[],'One consumer cannot release another consumer’s image');
second();flush();assert.deepEqual(revoked,['blob:handoff']);
// Displayed and pending map layers remain valid even after their cache entry is gone.
for(const key of ['currentFloodLayer','pendingFloodLayer']){
 const url='blob:'+key;context[key]={_url:url};context.preloadPromiseCache.set(url,'loaded');context.drainageRasterImageCache.set(url,'decoded');context.exportImageElementCache.set(url,'decoded');
 context.retireRasterObjectUrl(url);flush();assert.ok(!revoked.includes(url));
 context[key]=null;context.scheduleRasterObjectUrlCleanup();flush();assert.ok(revoked.includes(url));
 for(const cache of ['preloadPromiseCache','drainageRasterImageCache','exportImageElementCache'])assert.equal(context[cache].has(url),false,'Retired URLs must not remain in a successful-load cache');
}
context.retireRasterObjectUrl('https://example.test/image.webp');flush();assert.equal(revoked.length,3);

vm.runInContext(html.slice(html.indexOf('    function awaitRasterRequest('), html.indexOf('    function getDrainageRasterImage(')) +
  html.slice(html.indexOf('    function cacheRasterComposite('), html.indexOf('    async function getFillingInterpolatedOverlayRecord(')), context);
const cached = (cache, key, fallback, build) => context.getCachedRasterComposite(cache, key, 1, fallback, build, 'test');
const unexpectedBuild = () => assert.fail('A known unchanged frame should reuse its caller’s base raster');

// Evicting either cache independently must never invalidate the other.
{
  const bases = new Map(), filling = new Map();
  const first = await cached(bases, '4.1', null, async () => ({url: 'blob:base-a'}));
  assert.equal(await cached(filling, '4.12', first, async () => first), first);
  await cached(bases, '4.2', null, async () => ({url: 'blob:base-b'}));
  flush();
  assert.ok(revoked.includes(first.url));
  const refreshed = await cached(bases, '4.1', null, async () => ({url: 'blob:base-c'}));
  assert.equal(await cached(filling, '4.12', refreshed, unexpectedBuild), refreshed);
  await cached(filling, '4.13', refreshed, async () => ({url: 'blob:composite'}));
  flush();
  assert.deepEqual(revoked.filter(url => url.startsWith('blob:base-')), ['blob:base-a', 'blob:base-b']);
}

// One canceled export cannot release another caller's base, or return the
// canceled caller's old base when the shared build finds no changed pixels.
{
  const drainage = new Map();
  const oldBase = {url: 'blob:old-base'}, newBase = {url: 'blob:new-base'};
  let cancel, finish;
  context.window.setInterval = fn => { cancel = fn; return 1; };
  context.window.clearInterval = () => {};
  context.exportInProgress = true;
  context.exportCancelRequested = false;
  const pending = cached(drainage, 'ebb', oldBase, () => new Promise(resolve => { finish = resolve; }));
  context.exportInProgress = false;
  const joined = cached(drainage, 'ebb', newBase, unexpectedBuild);
  context.retireRasterObjectUrl(oldBase.url);
  context.retireRasterObjectUrl(newBase.url);
  flush();
  assert.ok(!revoked.includes(oldBase.url) && !revoked.includes(newBase.url));
  context.exportCancelRequested = true;
  cancel();
  await assert.rejects(pending, {name: 'AbortError'});
  flush();
  assert.ok(revoked.includes(oldBase.url) && !revoked.includes(newBase.url));
  context.exportCancelRequested = false;
  finish(oldBase);
  assert.equal(await joined, newBase);
  const release = context.retainRasterObjectUrl(newBase.url);
  flush();
  assert.ok(!revoked.includes(newBase.url));
  release();
  flush();
  assert.ok(revoked.includes(newBase.url));
}
console.log('Passed raster lifetime across concurrent consumers, cache eviction, active/pending layers, and cleanup');
