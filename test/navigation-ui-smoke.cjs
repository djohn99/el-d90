const {sidebarView}=require('./navigation-helpers.cjs');
const{_electron}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const{fileView}=require('./navigation-helpers.cjs');const root=path.resolve(__dirname,'..'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'eld90-navigation-'));let app;
(async()=>{try{app=await _electron.launch({executablePath:process.env.EL_D90_APP_EXECUTABLE||require('electron'),args:[...(process.env.EL_D90_APP_EXECUTABLE?[]:[root]),'--demo'],cwd:root,env:{...process.env,ELECTRON_RUN_AS_NODE:'',EL_D90_USER_DATA:profile}});const page=await app.firstWindow();page.setDefaultTimeout(15000);await page.waitForFunction(()=>typeof state!=='undefined'&&state.initialized&&!state.loading);const errors=[];page.on('pageerror',e=>errors.push(e.message));
// Hold demo responses until assertions finish, independent of machine speed.
await page.evaluate(async () => {
  await navigate('pods');
  const original = list;
  window.pendingLists = new Map();
  window.restoreList = () => { list = original; };
  list = (kind, ...args) => {
    const result = original(kind, ...args);
    return new Promise(resolve => {
      pendingLists.set(kind, () => {
        pendingLists.delete(kind);
        resolve(result);
      });
    });
  };
});
const table = page.locator('#resource-table');
const hold = async kind => {
  await sidebarView(page, kind);
  await page.waitForFunction(k => pendingLists.has(k), kind);
};
const release = async kind => {
  await page.evaluate(k => pendingLists.get(k)(), kind);
  await page.waitForFunction(() => !state.loading);
};
const expectLoading = async () => {
  assert.equal(await table.innerText(), 'Loading resources…');
  await page.evaluate(() => filterTable());
  assert.equal(await table.innerText(), 'Loading resources…');
  assert.equal(await table.locator('tr, button, [tabindex]').count(), 0);
  assert.equal(await page.locator('#resource-count').textContent(), '');
};
const oldRow = await table.locator('tbody tr').first().elementHandle();
await hold('deployments');
await expectLoading();
assert.equal(await oldRow.evaluate(row => row.isConnected), false);
await hold('nodes');
await page.evaluate(() => pendingLists.get('deployments')());
await expectLoading();
await release('nodes');
const nodeRow = await table.locator('tbody tr').first().elementHandle();
await page.locator('#refresh').click();
await page.waitForFunction(() => pendingLists.has('nodes'));
assert.ok(await nodeRow.evaluate(row => row.isConnected && row.getClientRects().length > 0));
await release('nodes');
await page.evaluate(() => { $('search').value = 'no-such-demo-node'; filterTable(); });
assert.equal(await table.locator('tbody tr').count(), 0);
assert.ok((await table.innerText()).trim());
await hold('cronjobs');
await expectLoading();
await release('cronjobs');
assert.ok(await table.locator('tbody tr').count());
// Capture staging data before the switch and hold the actual stopStreams await.
await page.evaluate(async () => {
  restoreList();
  await setNamespaceSelection(['staging']);
  await navigate('pods');
  const originalList = list, originalInvoke = invoke;
  const releases = [];
  window.scopeTest = { releases, restore() { list = originalList; invoke = originalInvoke; } };
  list = (...args) => {
    const captured = originalList(...args);
    return new Promise(resolve => releases.push(() => resolve(captured)));
  };
  invoke = (channel, data) => channel === 'stream:stop' && data.id === 'demo-stream'
    ? new Promise(resolve => { scopeTest.finishStop = resolve; })
    : originalInvoke(channel, data);
  state.logs = 'demo-stream';
  scopeTest.oldRequest = refresh();
  scopeTest.oldId = state.readRequestId;
});
const staleControl = await table.locator('.resource-row-menu-button').first().elementHandle();
await staleControl.focus();
await page.evaluate(() => { scopeTest.change = setNamespaceSelection(['production']); });
await page.waitForFunction(() => !!scopeTest.finishStop);
assert.ok(await page.evaluate(() => scopeTest.oldId && state.readRequestId !== scopeTest.oldId));
assert.ok(await staleControl.evaluate(el => !el.isConnected && document.activeElement !== el));
await expectLoading();
await page.evaluate(async () => {
  scopeTest.releases[0]();
  await scopeTest.oldRequest;
});
await expectLoading();
await page.evaluate(() => scopeTest.finishStop());
await page.waitForFunction(() => scopeTest.releases.length === 2);
await expectLoading();
await page.evaluate(async () => {
  scopeTest.releases[1]();
  await scopeTest.change;
});
assert.ok(await page.evaluate(() => state.items.length > 0 &&
  state.items.every(item => item.metadata.namespace === 'production')));
assert.ok(await table.locator('tbody tr').count());
// A second switch can finish first. Completing the obsolete cleanup must not
// start a third request or repaint the table.
await page.evaluate(async () => {
  state.logs = 'demo-stream';
  scopeTest.finishStop = null;
  setNamespaceSelection(['staging']).then(() => { scopeTest.obsoleteDone = true; });
});
await page.waitForFunction(() => !!scopeTest.finishStop);
await page.evaluate(() => { scopeTest.latest = setNamespaceSelection([]); });
await page.waitForFunction(() => scopeTest.releases.length === 3);
await expectLoading();
await page.evaluate(async () => {
  scopeTest.releases[2]();
  await scopeTest.latest;
  scopeTest.finishStop();
});
await page.waitForFunction(() => scopeTest.obsoleteDone || scopeTest.releases.length > 3);
assert.equal(await page.evaluate(() => scopeTest.releases.length), 3);
assert.ok(await table.locator('tbody tr').count());
await page.evaluate(async () => { scopeTest.restore(); await navigate('overview'); });
console.log('PASS: late staging rows and controls stay detached through stream cleanup and filter reapplication');
console.log('PASS: delayed navigation retires rows and empty states, rejects late lists and preserves same-resource refresh');
const sidebarRows = await page.locator('.sidebar-group[data-group=CONFIG]').evaluate(group => {
  group.open = true;
  document.documentElement.style.setProperty('--ui-size', '16px');
  const rows = [...group.querySelectorAll('.nav-item')].map(row => {
    const range = document.createRange();
    range.selectNodeContents(row.lastChild);
    const box = row.getBoundingClientRect();
    const text = range.getBoundingClientRect();
    return {top: box.top, bottom: box.bottom, textTop: text.top, textBottom: text.bottom};
  });
  document.documentElement.style.removeProperty('--ui-size');
  return rows;
});
assert.ok(sidebarRows.every((row, i) => row.textTop >= row.top && row.textBottom <= row.bottom
  && (!i || row.top >= sidebarRows[i - 1].bottom)));
await page.locator('#context-trigger').click();await page.locator('#context-search').fill('US-EAST');assert.equal(await page.locator('#context-options button').count(),1);assert.equal(await page.locator('#context-options button').textContent(),'demo-us-east');await page.locator('#context-search').fill('no-such-context');assert.equal(await page.locator('#context-empty').isVisible(),true);await page.locator('#context-search').fill('us-east');await page.locator('#context-search').press('ArrowDown');await page.keyboard.press('Enter');await page.waitForFunction(()=>state.context==='demo-us-east'&&!state.loading);assert.equal(await page.locator('#context-popover').isVisible(),false);assert.match(await page.locator('#context-trigger').textContent(),/demo-us-east/);
await page.locator('#context-trigger').click();await page.locator('#context-search').fill('west');await page.locator('#context-search').press('Escape');assert.equal(await page.locator('#context-popover').isVisible(),false);await page.locator('#context-trigger').click();assert.equal(await page.locator('#context-search').inputValue(),'');await page.locator('#page-title').click();assert.equal(await page.locator('#context-popover').isVisible(),false);
for(const view of ['services','ingresses']){assert.equal(await page.locator('[data-view="'+view+'"]').evaluate(el=>el.closest('.sidebar-group').dataset.group),'NETWORK');}for(const view of ['horizontalpodautoscalers','verticalpodautoscalers.autoscaling.k8s.io'])assert.equal(await page.locator('[data-view="'+view+'"]').evaluate(el=>el.closest('.sidebar-group').dataset.group),'CONFIG');assert.equal(await page.locator('.sidebar-group[data-group=AUTOSCALING]').count(),0);assert.equal(await page.locator('.sidebar-group[data-group=ADVANCED]').count(),0);const views=await app.evaluate(({Menu})=>Menu.getApplicationMenu().items.find(item=>item.label==='File').submenu.items.filter(item=>item.id.startsWith('navigate-')).map(item=>item.id));assert.deepEqual(views,['catalog','gitops','extensions','connections','resources','changes','updates'].map(view=>'navigate-'+view));for(const view of ['catalog','gitops','extensions','connections','resources','changes','updates']){await fileView(app,view);await page.waitForFunction(view=>state.view===view&&!state.loading,view);}
await fileView(app,'connections');await page.waitForFunction(()=>state.view==='connections'&&!state.loading);for(const id of ['namespace-filter','namespace-selection','refresh','new-yaml'])assert.equal(await page.locator('#'+id).isVisible(),false);assert.deepEqual(await page.locator('#navigation > *').evaluateAll(nodes=>nodes.map(n=>n.dataset.group||n.dataset.view)),['FAVORITES','cluster','nodes','WORKLOADS','CONFIG','NETWORK','STORAGE','namespaces','events','HELM','ACCESS CONTROL','CUSTOM RESOURCES']);
const expectedGroups={WORKLOADS:['overview','pods','deployments','daemonsets','statefulsets','replicasets','replicationcontrollers','jobs','cronjobs'],NETWORK:['services','endpointslices','endpoints','ingresses','ingressclasses.networking.k8s.io','networkpolicies','forwards'],STORAGE:['persistentvolumeclaims','persistentvolumes','storageclasses'],HELM:['helm-charts','helm'],'ACCESS CONTROL':['serviceaccounts','clusterroles','roles','clusterrolebindings','rolebindings']};for(const[group,views]of Object.entries(expectedGroups))assert.deepEqual(await page.locator('.sidebar-group[data-group="'+group+'"] > .nav-item').evaluateAll(nodes=>nodes.map(n=>n.dataset.view)),views);await sidebarView(page,'helm-charts');await page.waitForFunction(()=>!state.loading);assert.equal(await page.locator('#helm-chart-browser').evaluate(n=>n.open),true);assert.equal(await page.locator('#custom-api-section > summary').count(),0);const customSection=page.locator('.sidebar-group[data-group="CUSTOM RESOURCES"]');await customSection.locator(':scope > summary').click();assert.equal(await page.locator('#custom-resource-search').isVisible(),true);const apiGroup=page.locator('.custom-api-group').first();assert.equal(await apiGroup.locator('summary').isVisible(),true);await apiGroup.locator('summary').click();const customResource=apiGroup.locator('.custom-api-resource').first();assert.equal(await customResource.isVisible(),true);const customKey=await customResource.getAttribute('data-resource-key');await customResource.click();await page.waitForFunction(key=>state.view==='resources'&&state.dynamicResource===key&&!state.loading,customKey);await customSection.locator(':scope > summary').click();assert.equal(await page.locator('#custom-resource-search').isVisible(),false);await customSection.locator(':scope > summary').click();assert.equal(await apiGroup.locator('summary').isVisible(),true);
for(const view of ['map','metrics','issues','applications','node-sessions','gateway-api','device-api','admission-api']){await fileView(app,view);await page.waitForFunction(v=>state.view===v&&!state.loading,view);}
for(const view of ['nodes','cluster','deployments']){await page.evaluate(view=>navigate(view),view);await page.waitForFunction(()=>!state.loading);assert.equal(await page.locator('#new-yaml').isVisible(),view==='deployments');}
await page.locator('#namespace-multi').click();assert.equal(await page.locator('#namespace-done').count(),0);await page.locator('#namespace-search').fill('production');await page.locator('#namespace-options input[value=production]').check();await page.waitForFunction(()=>state.namespaces.includes('production')&&!state.loading);assert.equal(await page.locator('#namespace-popover').isVisible(),true);await page.locator('#namespace-search').fill('staging');await page.locator('#namespace-options input[value=staging]').check();await page.waitForFunction(()=>state.namespaces.length===2&&!state.loading);assert.equal(await page.locator('#namespace-popover').isVisible(),true);await page.locator('#page-title').click();assert.equal(await page.locator('#namespace-popover').isVisible(),false);assert.equal(await page.locator('.namespace-chip').count(),2);assert.deepEqual(errors,[]);console.log('PASS: searchable/keyboard context selection, empty results, Escape/click-away, native File destinations, removed Advanced sidebar, scoped Create action, immediate namespace multi-selection without Done');
}finally{await app?.close();fs.rmSync(profile,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
