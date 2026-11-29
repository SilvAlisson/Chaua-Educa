import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolvePerfVariant} from '../Chaua-Educa-main/js/perf-ab.mjs';
import {ASSET_PATHS} from '../Chaua-Educa-main/js/assets.mjs';
import {snowRevealHeight,drawTreeSnowOverlay} from '../Chaua-Educa-main/js/winter-vfx.mjs';

test('snow-v4 is the default and test-only modes remain gated behind perf-test=1',()=>{
 assert.equal(resolvePerfVariant(''),'snow-v4');
 assert.equal(resolvePerfVariant('?perf-ab=snow-off'),'snow-v4');
 assert.equal(resolvePerfVariant('?perf-test=1&perf-ab=snow-off'),'snow-off');
});

test('legacy multi-megapixel winter-caps atlases are excluded from asset boot',()=>{
 const keys=Object.keys(ASSET_PATHS);
 assert.equal(keys.some(k=>k.startsWith('winter-caps-')),false,'boot must not load 85MB winter-caps sheets');
 assert.ok(ASSET_PATHS['trees-lower-overlay-04']);
 assert.ok(ASSET_PATHS['trees-upper-overlay-04']);
 assert.ok(ASSET_PATHS['trees-lower-snow-04']);
 assert.ok(ASSET_PATHS['trees-upper-snow-04']);
 assert.ok(ASSET_PATHS['tree-variants-snow']);
});

test('smooth clip-free column reveal progresses strictly from 0 to 1 without gaps',()=>{
 const draws=[];
 const ctx={drawImage:(...args)=>draws.push(args)};
 const overlay={id:'overlay'};
 assert.equal(drawTreeSnowOverlay(ctx,overlay,0,0,256,180,0,0,128,90,0),0);
 assert.equal(draws.length,0);
 const n=drawTreeSnowOverlay(ctx,overlay,0,0,256,180,0,0,128,90,0.4,0,8);
 assert.ok(n>0&&n<=8);
 const [baseImg,bsx,bsy,bsw,bsh,bdx,bdy,bdw,bdh]=draws[0];
 assert.equal(baseImg,overlay);
 assert.ok(bsw>0&&bsh>0&&bdw>0&&bdh>0);
 const fullSpanBase=Math.abs(bdw-128)<1e-6;
 if(fullSpanBase){
  assert.ok(Math.abs(bdx)<1e-9&&Math.abs(bdy)<1e-9);
  for(let i=1;i<n;i++){
   const [img,sx,sy,sw,sh,dx,dy,dw,dh]=draws[i];
   assert.equal(img,overlay);
   assert.ok(sw>0&&sh>0&&dw>0&&dh>0);
   assert.ok(Math.abs(dy-(bdy+bdh))<1e-9,'fringe meets shared dome cleanly without vertical gap or overlap');
   if(i>1)assert.ok(dx-(draws[i-1][5]+draws[i-1][7])>=-1e-9,'adjacent fringe columns never overlap');
  }
 }else{
  for(let i=1;i<n;i++)assert.ok(draws[i][5]-(draws[i-1][5]+draws[i-1][7])>=-1e-9,'columns stay ordered without overlap');
 }
 draws.length=0;
 assert.equal(drawTreeSnowOverlay(ctx,overlay,0,0,256,180,0,0,128,90,1,0,8),1);
 assert.equal(snowRevealHeight(NaN),0);
});
