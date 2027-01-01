const {chooseContext,fileView}=require('./navigation-helpers.cjs');
const {_electron}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'eld90-resource-paint-'));let app;
(async()=>{try{
 app=await _electron.launch({executablePath:process.env.EL_D90_APP_EXECUTABLE||require('electron'),args:process.env.EL_D90_APP_EXECUTABLE?[]:[root],cwd:root,env:{...process.env,ELECTRON_RUN_AS_NODE:'',EL_D90_USER_DATA:temp,EL_D90_KUBECTL:path.join(root,'test/mock-kubectl.cjs')}});
 const page=await app.firstWindow();page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await app.evaluate(({ipcMain})=>{
  global.paintProbe={next:0,reads:[],pending:new Map()};
  for(const channel of ['pods:table-data','nodes:table-data','deployments:metrics']){ipcMain.removeHandler(channel);ipcMain.handle(channel,(_event,input)=>new Promise(resolve=>{const id=++global.paintProbe.next,record={id,channel,context:input.context,requestId:input.requestId};global.paintProbe.reads.push(record);global.paintProbe.pending.set(id,{...record,resolve});}));}
  ipcMain.removeHandler('kube:list');ipcMain.handle('kube:list',(_event,input)=>{
   const suffix=input.context==='fixture-b'?'b':'a',namespace='team',metadata=name=>({name:name+'-'+suffix,namespace,uid:name+'-'+suffix+'-uid',creationTimestamp:'2026-10-31T00:00:00Z'});
   if(input.resource==='namespaces')return{items:[{kind:'Namespace',metadata:{name:'team'}}]};
   if(input.resource==='pods'){
    const pod=(name,conditions,extra={})=>({apiVersion:'v1',kind:'Pod',metadata:metadata(name),spec:{containers:[{name:'web',image:'fixture:1'}],...extra.spec},status:{phase:'Running',conditions,containerStatuses:[{name:'web',ready:true,state:{running:{}}}],...extra.status}});
    const healthy=pod('pod',[{type:'Ready',status:'True'}]);
    if(!global.paintProbe.readinessCases)return{items:[healthy]};
    const gate=pod('pod-gate',[{type:'Ready',status:'False',reason:'ReadinessGatesNotReady'}],{spec:{readinessGates:[{conditionType:'fixture.example/approved'}]}});
    if(global.paintProbe.readinessCases==='gate')return{items:[gate]};
    return{items:[healthy,gate,
     pod('pod-sidecar',[{type:'Ready',status:'False',reason:'ContainersNotReady'}],{spec:{initContainers:[{name:'proxy',restartPolicy:'Always'}]},status:{initContainerStatuses:[{name:'proxy',ready:false,state:{running:{}}}]}}),
     pod('pod-unknown',[{type:'Ready',status:'Unknown'}]),
     pod('pod-missing',undefined),
     pod('pod-completed',[{type:'Ready',status:'False',reason:'PodCompleted'}],{status:{phase:'Succeeded',containerStatuses:[{name:'web',ready:false,state:{terminated:{exitCode:0,reason:'Completed'}}}]}})
    ]};
   }
   if(input.resource==='nodes')return{items:[{apiVersion:'v1',kind:'Node',metadata:{...metadata('node'),namespace:undefined},status:{allocatable:{'ephemeral-storage':'80Gi',cpu:'2',memory:'4Gi',pods:'50'},capacity:{'ephemeral-storage':'100Gi',cpu:'2',memory:'4Gi'},conditions:[{type:'Ready',status:'True'}]}}]};
   if(input.resource==='deployments')return{items:[{apiVersion:'apps/v1',kind:'Deployment',metadata:metadata('deployment'),spec:{replicas:1,selector:{matchLabels:{app:'fixture'}}},status:{readyReplicas:1}}]};
   if(input.resource==='configmaps')return{items:[{apiVersion:'v1',kind:'ConfigMap',metadata:metadata('config'),data:{setting:'synthetic'}}]};
   return{items:[]};
  });
 });
 await page.locator('#context option[value="fixture-a"]').waitFor({state:'attached'});
 await page.evaluate(()=>{window.paintDeliveries=[];const original=invoke;invoke=async(channel,input)=>{const result=await original(channel,input);if(['pods:table-data','nodes:table-data','deployments:metrics'].includes(channel))paintDeliveries.push({channel,context:input.context,probe:result.probe});return result;};});
 const pending=()=>app.evaluate(()=>[...global.paintProbe.pending.values()].map(({id,channel,context})=>({id,channel,context})));
 const release=async(id,tag='released',cpu='250m')=>{await app.evaluate((_electron,{id,tag,cpu})=>{const entry=global.paintProbe.pending.get(id);if(!entry)throw Error('No deferred metric read '+id);global.paintProbe.pending.delete(id);const suffix=entry.context==='fixture-b'?'b':'a',metrics=entry.channel==='pods:table-data'?{['team/pod-'+suffix]:{containers:[{name:'web',cpu,memory:'64Mi'}]}}:{['node-'+suffix]:{cpu,memory:'1Gi'}};entry.resolve(entry.channel==='deployments:metrics'?{probe:tag,deployments:{['team/deployment-'+suffix]:{cpu:Number.parseInt(cpu)/1000,memory:64*1024**2,pods:1,cpuSamples:1,memorySamples:1}},warnings:[tag]}:{probe:tag,metrics,podCounts:{['node-'+suffix]:1},podsAvailable:true,warnings:[tag]});},{id,tag,cpu});await page.waitForFunction(tag=>paintDeliveries.some(r=>r.probe===tag),tag);};
 const ready=async(view,context='fixture-a')=>page.waitForFunction(({view,context})=>state.view===view&&state.context===context&&state.initialized&&!state.loading,{view,context});
 const nav=async(view,context='fixture-a')=>{await page.evaluate(view=>{window.paintNavigation=navigate(view);},view);await ready(view,context);};
 const row=async(view,suffix='a')=>page.locator((view==='overview'?'#overview-table':'#resource-table')+' [aria-label="Open '+({pods:'pod',nodes:'node',deployments:'deployment',overview:'pod'}[view])+'-'+suffix+'"]').waitFor();
 await page.evaluate(() => {
   const original = state.context;
   state.context = 'arn:aws:eks:region:account:cluster/prod-example';
   paintContext();
   if ($('production-flag').hidden) throw Error('Missing production warning');
   state.context = original;
   paintContext();
 });
 assert.equal(await page.locator('#production-flag').isVisible(), false);
 // Initial Overview must become usable although its metrics Promise has no result.
 await chooseContext(page,'fixture-a');await ready('overview');await row('overview');assert.ok((await pending()).some(r=>r.channel==='pods:table-data'));
 assert.match(await page.locator('#health-caption').innerText(), /Updated/);
 assert.equal(await page.locator('#overview-table .container-summary').first().innerText(), '1/1');
 await page.evaluate(() => {
   const results = state.overviewResults;
   beginOverview();
   if ($('health-badge').textContent !== 'Loading…' || $('health-percent').textContent !== '—') throw Error('Stale readiness');
   renderOverview(results.map((r,i) => i === 3 ? {status:'rejected',reason:new Error('Events denied')} : r));
   state.overviewResults = results;
 });
 assert.match(await page.locator('#event-freshness').innerText(), /Events denied/);
 assert.equal(await page.locator('#health-badge').innerText(), 'Healthy');
 await page.evaluate(() => renderOverview(state.overviewResults));
 for(const entry of await pending())await release(entry.id,'startup-'+entry.id);
 for(const[view,channel]of [['pods','pods:table-data'],['nodes','nodes:table-data'],['deployments','deployments:metrics'],['overview','pods:table-data']]){
  await nav('configmaps');const prior=new Set((await pending()).map(r=>r.id));await nav(view);await row(view);
  if(view==='pods'){
    assert.equal(await page.locator('#resource-table .container-summary').first().innerText(), '1/1');
    assert.equal(await page.locator('#resource-table tbody tr').first().getAttribute('aria-description'), '1/1 containers ready');
  }
  const entry=(await pending()).find(r=>r.channel===channel&&!prior.has(r.id));assert.ok(entry,view+' did not start its deferred metric read');
  assert.equal(await page.locator('#busy').isVisible(),false,view+' stayed busy waiting for optional metrics');
  // Navigation away is independently usable while the old read remains unresolved.
  await nav('configmaps');await page.getByRole('button',{name:'Open config-a',exact:true}).waitFor();assert.ok((await pending()).some(r=>r.id===entry.id));
  await release(entry.id,'old-'+view);
  assert.equal(await page.evaluate(()=>state.view),'configmaps');assert.match(await page.locator('#resource-table').textContent(),/config-a/);assert.ok(!await page.locator('#notice').textContent().then(text=>text.includes('old-'+view)));
 }
 // Same-context older generation must not replace newer measurements or warnings.
 await nav('pods');const old=(await pending()).find(r=>r.channel==='pods:table-data'&&r.context==='fixture-a');assert.ok(old);await nav('configmaps');await nav('pods');const newer=(await pending()).find(r=>r.channel==='pods:table-data'&&r.id!==old.id&&r.context==='fixture-a');assert.ok(newer);
 await release(newer.id,'newer-generation','222m');await page.waitForFunction(()=>state.podTableData?.metrics?.['team/pod-a']?.containers?.[0]?.cpu==='222m');await release(old.id,'stale-generation','999m');
 assert.equal(await page.evaluate(()=>state.podTableData.metrics['team/pod-a'].containers[0].cpu),'222m');assert.ok(!await page.locator('#notice').textContent().then(text=>text.includes('stale-generation')));
 // A response from cluster A must not repaint or mutate the visible cluster B view.
 await nav('nodes');const clusterA=(await pending()).find(r=>r.channel==='nodes:table-data'&&r.context==='fixture-a');assert.ok(clusterA);
 await chooseContext(page,'fixture-b');await ready('overview','fixture-b');await nav('nodes','fixture-b');await row('nodes','b');const clusterB=(await pending()).find(r=>r.channel==='nodes:table-data'&&r.context==='fixture-b');assert.ok(clusterB);
 await release(clusterB.id,'cluster-b-current','333m');await page.waitForFunction(()=>state.nodeTableData?.metrics?.['node-b']?.cpu==='333m');await release(clusterA.id,'cluster-a-late','999m');
 assert.equal(await page.evaluate(()=>state.context),'fixture-b');assert.equal(await page.evaluate(()=>state.nodeTableData.metrics['node-b'].cpu),'333m');assert.match(await page.locator('#resource-table').textContent(),/node-b/);assert.ok(!await page.locator('#notice').textContent().then(text=>text.includes('cluster-a-late')));
 const storage = page.locator('#resource-table td[data-node-column="disk"]').first();
 assert.match(await storage.textContent(), /80.00 GiB allocatable \/ 100.00 GiB capacity/);
 assert.equal(await storage.locator('[role="progressbar"]').count(), 0);
 await page.evaluate(() => {
   const node = structuredClone(state.items[0]);
   node.metadata.name = 'worker-' + 'a'.repeat(52) + '.example.internal';
   state.nodeTableData.metrics[node.metadata.name] = {cpu:'1250m'};
   renderTable('resource-table', [node], 'nodes');
 });
 for (const key of ['name','cpu']) {
   const cell = page.locator('#resource-table td[data-node-column="' + key + '"] .node-cell').first();
   assert.ok(await cell.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1), key + ' is clipped');
 }

 // Verify the actual Pods and Overview routes with conditions that differ from
 // the app-container count. Native sidecars retain their independent indicator.
 await app.evaluate(()=>{global.paintProbe.readinessCases='all';});
 await nav('pods','fixture-b');
 const checkReadinessRows=async target=>{
  const get=name=>page.locator(target+' [aria-label="Open '+name+'-b"]');
  for(const [name,label,tone,count] of [['pod','Running','green','1/1'],['pod-gate','Not ready · ReadinessGatesNotReady','yellow','1/1'],['pod-sidecar','Not ready · ContainersNotReady','yellow','1/1'],['pod-unknown','Readiness unknown','yellow','1/1'],['pod-missing','Readiness unknown','yellow','1/1'],['pod-completed','Completed','gray','0/1']]){
   const row=get(name);await row.waitFor();
   assert.equal(await row.locator('.container-summary').innerText(),count);
   assert.equal(await row.locator('td[data-pod-column="status"] .pill').innerText(),label);
   assert.match(await row.locator('td[data-pod-column="status"] .pill').getAttribute('class'),new RegExp('\\b'+tone+'\\b'));
  }
  assert.equal(await get('pod-sidecar').locator('.container-init.container-waiting').count(),1);
 };
 await checkReadinessRows('#resource-table');
 await nav('overview','fixture-b');await checkReadinessRows('#overview-table');
 assert.equal(await page.locator('#health-percent').innerText(),'33%');
 assert.match(await page.locator('#health-caption').innerText(),/^2 of 6 pods ready or completed/);
 assert.notEqual(await page.locator('#health-badge').innerText(),'Healthy');
 await app.evaluate(()=>{global.paintProbe.readinessCases='gate';});
 await nav('configmaps','fixture-b');await nav('overview','fixture-b');
 assert.equal(await page.locator('#health-percent').innerText(),'0%');
 assert.match(await page.locator('#health-caption').innerText(),/^0 of 1 pods ready or completed/);
 assert.notEqual(await page.locator('#health-badge').innerText(),'Healthy');
 assert.deepEqual(errors,[]);console.log('PASS: Pods/Nodes/Deployments/Overview rows and navigation complete before unresolved optional metrics; late generation/context results cannot replace newer data or warnings; Pod Ready conditions govern status and Overview independently of compact container counts');
}finally{await app?.close();fs.rmSync(temp,{recursive:true,force:true});}})().catch(error=>{console.error(error);process.exitCode=1});
