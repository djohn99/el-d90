const{_electron}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'eld90-resize-'));let app;
(async()=>{try{app=await _electron.launch({executablePath:process.env.EL_D90_APP_EXECUTABLE||require('electron'),args:[...(process.env.EL_D90_APP_EXECUTABLE?[]:[root]),'--demo'],cwd:root,env:{...process.env,ELECTRON_RUN_AS_NODE:'',EL_D90_USER_DATA:temp}});const page=await app.firstWindow();page.setDefaultTimeout(15000);await page.waitForFunction(()=>typeof state!=='undefined'&&state.initialized&&!state.loading);const nav=async view=>{await page.evaluate(view=>navigate(view),view);await page.waitForFunction(()=>!state.loading);};await nav('deployments');assert.equal(await page.locator('#namespace-filter').isVisible(),true);assert.equal(await page.locator('#namespace-selection').isVisible(),false);assert.ok((await page.locator('.page-heading').boundingBox()).height<70);const handle=()=>page.locator('#resource-table [aria-label="Resize Name column"]'),width=()=>page.locator('#resource-table th').first().evaluate(e=>e.getBoundingClientRect().width);assert.equal(await page.locator('#resource-table .table-resize-hint').count(),0);assert.equal(await handle().evaluate(e=>getComputedStyle(e,'::before').opacity),'0');await handle().hover();assert.equal(await handle().evaluate(e=>getComputedStyle(e,'::before').opacity),'1');const fits=()=>page.locator('#resource-table').evaluate(panel=>[panel,...panel.querySelectorAll('.virtual-table-scroll')].every(el=>el.scrollWidth<=el.clientWidth+1));assert.ok(await fits());const before=await width(),box=await handle().boundingBox();await page.mouse.move(box.x+2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+132,box.y+box.height/2,{steps:10});await page.mouse.up();assert.equal(await handle().evaluate(e=>e.classList.contains('is-resizing')),false);await page.screenshot({path:'/tmp/el-d90-visible-resize.png'});const after=await width();assert.ok(after>before+90,`drag did not enlarge ${before} → ${after}`);assert.ok(await fits(),'resizing overflowed the table');assert.equal(await page.locator('#resource-table th[aria-sort]').count(),0,'drag sorted the table');await page.evaluate(()=>navigate('pods'));await page.evaluate(()=>navigate('deployments'));assert.ok(Math.abs(await width()-after)<3,'width did not survive navigation');await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].reload());await page.waitForFunction(()=>typeof state!=='undefined'&&state.initialized&&!state.loading);await nav('deployments');assert.ok(Math.abs(await width()-after)<3,'width did not survive reload');await handle().focus();await handle().press('ArrowRight');assert.ok(await width()>after+5);await page.locator('#resource-table .node-column-picker summary').click();await page.getByRole('checkbox',{name:'Show Namespace column',exact:true}).uncheck();await page.getByRole('checkbox',{name:'Show Namespace column',exact:true}).check();assert.ok(await width()>after+5);await page.locator('#resource-table .node-column-picker summary').click();await handle().dblclick();assert.ok(Math.abs(await width()-before)<3);await page.locator('#resource-table .sort-column').first().click();assert.equal(await page.locator('#resource-table th').first().getAttribute('aria-sort'),'ascending');await nav('nodes');assert.equal(await page.locator('#namespace-filter').isVisible(),false);assert.equal(await page.locator('#namespace-selection').isVisible(),false);assert.ok(await page.locator('#resource-table [role=separator]').count()>5);// Exercise compact layouts even on displays with a larger native minimum.
await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setMinimumSize(900,600));
for(const windowWidth of [1024,1080,1460,1800]){
  await app.evaluate(({BrowserWindow},value)=>BrowserWindow.getAllWindows()[0].setContentSize(value,value===1024?664:850),windowWidth);
  await page.waitForFunction(value=>innerWidth===value && (value!==1024 || innerHeight===664),windowWidth);
  for(const view of ['nodes','pods','deployments','cronjobs','services','events']){
    await nav(view);
    assert.ok(await fits(),view+' overflows at '+windowWidth);
    if(['deployments','cronjobs'].includes(view)){
      const headers=page.locator('#resource-table th:visible .resource-heading');
      assert.ok(await headers.count()>5);
      const clipped=await headers.evaluateAll(buttons=>buttons.filter(button=>
        getComputedStyle(button).whiteSpace!=='nowrap' ||
        button.title!==button.getAttribute('aria-label') ||
        button.scrollWidth>button.clientWidth+1
      ).map(button=>button.title));
      assert.deepEqual(clipped,[],view+' clipped headers at '+windowWidth);
      assert.equal(await headers.filter({hasText:'Actions'}).getAttribute('data-short'),'Actions');
    }
    const issues=await page.evaluate(()=>{
      const failures=[];
      for(const el of document.querySelectorAll('#resource-table td, #resource-table .sort-column, .resource-filters label, .resource-filters input')){
        if(!el.clientWidth)continue;
        const size=parseFloat(getComputedStyle(el).fontSize);
        if(size<(el.matches('td,input')?13:12))failures.push(el.tagName+' too small');
        if(el.matches('.sort-column')){
          if(el.clientHeight>Math.ceil(size*2.6))failures.push('Tall header '+el.title);
          if((el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1)&&!el.title)failures.push('Missing full header');
        }
        if(el.matches('label')&&el.scrollWidth>el.clientWidth+1)failures.push('Filter overflow');
      }
      return failures;
    });
    assert.deepEqual(issues,[],view+' typography at '+windowWidth);
    if(view==='nodes'){
      const picker=page.locator('#resource-table .node-column-picker summary');
      await picker.click();
      for(const checkbox of await page.locator('#resource-table .node-column-picker input:not(:disabled)').all())await checkbox.check();
      await picker.click();
      assert.ok(await fits(),'Nodes with all columns overflows at '+windowWidth);
    }
  }
}
console.log('PASS: actual pointer resizing, keyboard adjustment, reset, sort isolation, column visibility, per-resource storage, navigation/reload persistence and fit at four window widths');}finally{await app?.close();fs.rmSync(temp,{recursive:true,force:true});}})().catch(error=>{console.error(error);process.exitCode=1;});
