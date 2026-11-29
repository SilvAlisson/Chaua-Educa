const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(/\/js\/script\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:''}));
  const url=new URL(process.env.GAME_URL||'http://127.0.0.1:5501/');
  url.searchParams.set('clima','winter');
  await page.goto(url.toString(),{waitUntil:'domcontentloaded'});
  const result=await page.evaluate(async()=>{
   const [{ASSET_PATHS,images,loadAssets},{drawLivingTrunk,drawTreeVariant},{PERF_AB_VARIANT},{SNOW_ATLAS_BYTES,snowSystemMetrics,getSnowAtlas}]=await Promise.all([
    import('/js/assets.mjs'),import('/js/tree-art.mjs'),import('/js/perf-ab.mjs'),import('/js/winter-vfx.mjs')]);
   await loadAssets();
   const legacyKeys=Object.keys(ASSET_PATHS).filter(k=>k.startsWith('winter-caps-'));
   const canvas=document.createElement('canvas');canvas.width=1500;canvas.height=800;
   const c=canvas.getContext('2d',{willReadFrequently:true});
   const origClip=c.clip.bind(c);
   let clips=0;
   c.clip=(...args)=>{clips++;return origClip(...args);};
   const results=[];
   for(const snow of [0,.06,.22,.5,.8,1]){
    c.clearRect(0,0,canvas.width,canvas.height);
    const original=c.drawImage.bind(c);let draws=0;
    c.drawImage=(...args)=>{draws++;return original(...args);};
    drawLivingTrunk(c,{x:250,y:80,width:145,length:800,variant:1,snow});
    c.drawImage=original;
    let visible=0;const pixels=c.getImageData(180,0,200,420).data;
    for(let i=3;i<pixels.length;i+=4)if(pixels[i]>120)visible++;
    results.push({snow,draws,visible});
   }
   c.clearRect(0,0,1500,800);
   const saved=c.drawImage.bind(c);const specialSources=[];
   c.drawImage=(...args)=>{specialSources.push(args);return saved(...args);};
   drawTreeVariant(c,700,120,false,'hollow',undefined,.5,0,0,1000);
   c.drawImage=saved;
   const snowSpecialCount=specialSources.filter(a=>a[0]===images.get('tree-variants-snow')).length;
   c.clearRect(0,0,1500,800);
   const fullSources=[];
   c.drawImage=(...args)=>{fullSources.push(args);return saved(...args);};
   drawTreeVariant(c,700,120,false,'hollow',undefined,1,0,0,1000);
   c.drawImage=saved;
   getSnowAtlas();
   return {
    ab:PERF_AB_VARIANT,legacyKeys:legacyKeys.length,clips,results,
    snowSpecialCount,fullSpecialDraws:fullSources.length,
    atlasBytes:snowSystemMetrics().atlasBytes,expectedAtlasBytes:SNOW_ATLAS_BYTES
   };
  });
  assert.deepEqual(errors,[]);
  assert.equal(result.ab,'snow-v4');
  assert.equal(result.legacyKeys,0,'no legacy 85MB winter-caps sheets should be registered');
  assert.equal(result.clips,0,'snow accumulation must not trigger stencil clip allocations');
  assert.equal(result.atlasBytes,result.expectedAtlasBytes);
  assert.ok(result.results[0].draws===1&&result.results.at(-1).draws===1,'bare and full winter render in a single cap draw');
  assert.ok(result.results.every(x=>x.draws>=1&&x.draws<=9&&x.visible>2000),'all winter stages render visible art efficiently');
  assert.ok(result.snowSpecialCount>=1&&result.snowSpecialCount<=8,'partial special cap draws sliced overlay');
  assert.equal(result.fullSpecialDraws,1,'full cover special tree renders in 1 draw call');
  console.log('SNOW_V4_TREES_PASS '+JSON.stringify(result));
  await page.close();

  // Start the real fixed-step flight from the diagnostic panel and verify the exported result.
  const flight=await browser.newPage({viewport:{width:1280,height:720},acceptDownloads:true});
  const flightErrors=[];flight.on('pageerror',e=>flightErrors.push(e.message));
  const commit='1234567890abcdef1234567890abcdef12345678';
  url.searchParams.set('perf-test','1');
  url.searchParams.set('perf-replay','1');
  url.searchParams.set('perf-hz','120');
  await flight.route(url=>url.searchParams.has('chaua-build-info'),route=>route.fulfill({
   status:200,headers:{'X-Chaua-Git-Commit':commit}
  }));
  await flight.goto(url.toString(),{waitUntil:'domcontentloaded'});
  await flight.getByRole('button',{name:'Executar voo de referência'}).click();
  await flight.waitForFunction(()=>window.__CHAUA_LAST_LOG__?.replay,{},{timeout:90_000});
  const report=await flight.evaluate(()=>window.__CHAUA_LAST_LOG__);
  assert.deepEqual(flightErrors,[]);
  assert.equal(report.replay.completed,true,JSON.stringify(report.replay));
  assert.equal(report.replay.steps,4949);
  assert.ok(report.climateTimeline.some(item=>item.snow>0&&item.snow<1&&item.snowStage>0));
  assert.equal(report.snowCaps.rebuilds,0);
  assert.equal(report.snowSystem?.version,'snow-v4');
  assert.equal(report.match.score,115);
  assert.equal(report.experiments.perfAB,'snow-v4');
  assert.equal(report.provenance.gitCommit,commit);
  assert.equal(report.provenance.gitCommitSource,'build');
  assert.equal(report.frameBudget.targetHz,120);
  assert.equal(report.windowTimebase,'flight-seconds');
  assert.ok(report.byTenSecondWindow['20'].frames>0);
  assert.ok(report.device.canvas.every(size=>size>0));
  assert.equal(await flight.locator('dialog[open]').count(),0,'the replay leaves the report controls reachable');
  const [download]=await Promise.all([
   flight.waitForEvent('download'),
   flight.getByRole('button',{name:'Baixar relatório'}).click({timeout:5000})
  ]);
  assert.match(download.suggestedFilename(),/^chaua-perf-dispositivo-.*\.json$/);
  console.log('WINTER_REFERENCE_FLIGHT_PASS '+JSON.stringify(report.replay));
  await flight.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
