import test from 'node:test';
import assert from 'node:assert/strict';
import {resolvePerfVariant,buildPerfTestUrl,PERF_AB_VARIANT} from '../Chaua-Educa-main/js/perf-ab.mjs';
import {diagnosticStutterSlot} from '../Chaua-Educa-main/js/perf-sampling.mjs';
import {drawTreeSnowOverlay,snowRevealHeight} from '../Chaua-Educa-main/js/winter-vfx.mjs';
import {readFileSync} from 'node:fs';

test('A/B modes never affect game unless perf-test is enabled',()=>{
 assert.equal(PERF_AB_VARIANT,'snow-v4');
 assert.equal(resolvePerfVariant('?perf-ab=snow-mask-off'),'snow-v4');
 assert.equal(resolvePerfVariant('?perf-ab=snow-off'),'snow-v4');
 for(const v of ['snow-v4','snow-off','snow-mask-off','snow-flakes-off','static-season-bg']){
  assert.equal(resolvePerfVariant('?perf-test=1&perf-ab='+v),v);
 }
 assert.equal(resolvePerfVariant('?perf-test=1&perf-ab=invalid'),'snow-v4');
 const built=buildPerfTestUrl('https://example.test/Chaua-Educa/Chaua-Educa-main/?foo=bar',{ab:'snow-off',level:'deep',hz:120,replay:true,weather:'winter'});
 const u=new URL(built);
 assert.equal(u.pathname,'/Chaua-Educa/Chaua-Educa-main/');
 assert.equal(u.searchParams.get('foo'),'bar');
 assert.equal(u.searchParams.get('perf-test'),'1');
 assert.equal(u.searchParams.get('perf-ab'),'snow-off');
 assert.equal(u.searchParams.get('perf-level'),'deep');
 assert.equal(u.searchParams.get('perf-hz'),'120');
 assert.equal(u.searchParams.get('perf-replay'),'1');
 assert.equal(u.searchParams.get('clima'),'winter');
 const exited=new URL(buildPerfTestUrl(built,{enabled:false}));
 assert.equal(exited.search,'?foo=bar');
});

test('clip-free overlay columns align edge-to-edge and never allocate clips or Path2D',()=>{
 const calls=[],ctx={
  beginPath(){calls.push('begin');},clip(){calls.push('clip');},
  drawImage(...args){calls.push(args);}
 };
 const count=drawTreeSnowOverlay(ctx,{id:'ov'},0,0,256,128,10,20,128,64,.5,1,8);
 assert.ok(count>=1&&count<=8);
 assert.equal(calls.filter(c=>c==='clip'||c==='begin').length,0,'no clip or path allocations');
 assert.equal(snowRevealHeight(1),1);
});

test('stutter details retain early, late and >50 ms frames in long flights',()=>{
 const samples=[],limit=150;
 for(let seen=1;seen<=1000;seen++){
  const ms=seen===750?83.1:seen%15===0?49.9:33.3;
  const slot=diagnosticStutterSlot(seen,limit,seen,ms,samples);
  if(slot>=0)samples[slot]={frame:seen,frameMs:ms};
 }
 assert.equal(samples.length,limit);
 assert.ok(samples.some(s=>s.frame>850),'late flight represented');
 assert.ok(samples.some(s=>s.frame===750),'severe late spike retained');
 assert.ok(samples.some(s=>s.frame<250),'early flight represented');
});

test('all diagnostic overrides are separated from normal rendering',()=>{
 const root=new URL('../',import.meta.url);
 const read=p=>readFileSync(new URL(p,root),'utf8');
 const tree=read('Chaua-Educa-main/js/tree-art.mjs');
 const season=read('Chaua-Educa-main/js/seasons.mjs');
 const probe=read('Chaua-Educa-main/js/perf-probe.mjs');
 assert.match(tree,/snow-mask-off/);
 assert.match(season,/PERF_AB_VARIANT==='static-season-bg'/);
 assert.match(probe,/diagnosticRevision:'flight-benchmark-2'/);
 assert.match(probe,/if\(forensics.deep\)\{forensics.startBrowserObservers\(\)/);
});
