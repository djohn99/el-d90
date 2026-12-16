const {sidebarView}=require('./navigation-helpers.cjs');
const {chooseContext,fileView}=require('./navigation-helpers.cjs');
const { _electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'eld90-desktop-'));
const record = path.join(temporary, 'calls.jsonl');
let application;
const errors = [];
async function launch(demo = false, failure = '') {
  application = await _electron.launch({ executablePath: process.env.EL_D90_APP_EXECUTABLE || require('electron'), args: [...(process.env.EL_D90_APP_EXECUTABLE ? [] : [root]), ...(demo ? ['--demo'] : [])], cwd: root, env: { ...process.env, ELECTRON_RUN_AS_NODE: '', EL_D90_USER_DATA: path.join(temporary, 'profile-'+require('node:crypto').randomUUID()), EL_D90_TEST_FAILURE: failure, EL_D90_KUBECTL: path.join(__dirname, 'mock-kubectl.cjs'), EL_D90_HELM: path.join(__dirname,'mock-helm.cjs'), EL_D90_TEST_MULTI_CONTAINER: '1', EL_D90_TEST_RECORD: record } });
  const page = await application.firstWindow(); await page.setViewportSize({width:1460,height:940}); await page.waitForFunction(()=>document.querySelector('.version').textContent.includes('· v'));assert.equal(await page.locator('#demo-toggle').isVisible(),!process.env.EL_D90_APP_EXECUTABLE);if(process.env.EL_D90_APP_EXECUTABLE)assert.equal(await page.locator('#welcome-demo').isVisible(),false); page.on('pageerror', e => errors.push(e.message)); return page;
}
async function chooseNamespaces(page,names) {
 await page.locator('#namespace-multi').click();const options=page.locator('#namespace-options input');for(let i=0;i<await options.count();i++)await options.nth(i).setChecked(names.includes(await options.nth(i).getAttribute('value')));await page.locator('#namespace-multi').click();
}
async function expectText(page, selector, text) { await page.locator(selector).filter({ hasText: text }).waitFor(); }
async function waitFor(fn, timeout = 4000) { const end = Date.now() + timeout; while (!fn()) { if (Date.now() > end) throw new Error('Condition timed out'); await new Promise(r => setTimeout(r, 40)); } }
function calls() { return fs.existsSync(record) ? fs.readFileSync(record, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []; }
function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }
(async () => {
  try {
    let page = await launch(true);
    await page.locator('#overview').waitFor({ state: 'visible' });
    await chooseNamespaces(page,['production']);
    await expectText(page, '#metrics', '7');
    await page.getByRole('button', { name: 'View all pods ↗', exact: true }).click();
    await expectText(page, '#resource-count', '7 resources');
    await page.getByRole('searchbox', { name: 'Filter resources' }).fill('redis');
    await expectText(page, '#resource-count', '1 resource');
    await page.getByRole('button', { name: 'Open redis-cache-0', exact: true }).click();
    await page.getByRole('button', { name: 'YAML', exact: true }).click();
    await page.locator('#yaml-editor').filter({ visible: true }).waitFor();
    assert.match(await page.locator('#yaml-editor').inputValue(), /redis-cache-0/);
    await page.getByRole('button', { name: 'Apply YAML', exact: true }).click();
    await expectText(page, '#yaml-result', 'not sent');
    await page.getByRole('button', { name: 'Logs', exact: true }).click();
    await expectText(page, '#logs-output', 'DEMO');
    await page.getByRole('button', { name: 'Terminal', exact: true }).click();
    assert.equal(calls().length, 0, 'Demo must not invoke kubectl');
    await page.getByRole('button', { name: 'Close details' }).click();
    await sidebarView(page,'overview');
    await chooseNamespaces(page,[]);
    await page.screenshot({ path: path.join(root, 'research/el-d90-overview.png') });
    await application.close(); application = null;
    console.log('PASS: demo, namespace filter, search, details, YAML, logs and terminal isolation');

    page = await launch();
    await page.locator('#context option[value="fixture-a"]').waitFor({ state: 'attached' });
    assert.ok(calls().every(c => c.args[0] === 'config'), 'Launch must not contact a cluster');
    await chooseContext(page,'fixture-a');
    await page.getByRole('button', { name: 'View all pods ↗', exact: true }).click();
    await page.getByRole('button', { name: 'Open fixture-pod', exact: true }).click();
    await page.getByRole('button', { name: 'YAML', exact: true }).click();
    await page.waitForFunction(() => document.getElementById('yaml-editor').value.includes('fixture-pod'));
    await page.getByRole('button', { name: 'Validate', exact: true }).click();
    await expectText(page, '#yaml-result', 'server dry run');
    await application.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }); });
    const before = calls().filter(c => c.args.includes('apply') && !c.args.includes('--dry-run=server')).length;
    await page.getByRole('button', { name: 'Apply YAML', exact: true }).click();
    await expectText(page, '#yaml-result', 'cancelled');
    assert.equal(calls().filter(c => c.args.includes('apply') && !c.args.includes('--dry-run=server')).length, before);
    await application.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }); });
    await page.getByRole('button', { name: 'Apply YAML', exact: true }).click();
    await expectText(page, '#yaml-result', 'configured');
    await page.getByRole('button', { name: 'Logs', exact: true }).click();
    await expectText(page, '#logs-output', 'FIXTURE_LOG_CONNECTED');
    assert.deepEqual(await page.locator('#log-container option').allTextContents(), ['web', 'setup', 'debugger']);
    for (const name of ['setup', 'debugger']) {
      await page.locator('#log-container').selectOption(name);
      await waitFor(() => calls().some(({args}) => args.includes('logs') && args[args.indexOf('--container') + 1] === name));
    }
    const logPid = calls().find(c => c.args.includes('logs')).pid;
    await page.getByRole('button', { name: 'Terminal', exact: true }).click();
    await page.waitForFunction(() => (state.terminalBuffer||'').includes('FIXTURE_SHELL_CONNECTED')).catch(async error=>{console.error('Terminal fixture state:',await page.evaluate(()=>({id:state.terminal,pending:state.terminalConnecting,buffer:state.terminalBuffer,kind:state.selectedKind,button:document.querySelector('#connect-terminal').textContent,lines:Array.from({length:5},(_,i)=>state.terminalInstance.buffer.active.getLine(i)?.translateToString())})));throw error;});
    await page.locator('.xterm-helper-textarea').focus(); await page.keyboard.type('hello'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => { const b = state.terminalInstance.buffer.active; return Array.from({ length: b.length }, (_, i) => b.getLine(i)?.translateToString()).join('\n').includes('fixture received: hello'); });
    const terminalPid = calls().find(c => c.args.includes('exec')).pid;
    await page.getByRole('button', { name: 'Close details' }).click();
    await waitFor(() => !alive(logPid) && !alive(terminalPid));
    await fileView(application,'resources');
    // The native menu returns before the renderer has loaded the initial resource.
    await page.waitForFunction(() => state.view === 'resources' && !state.loading &&
      document.getElementById('resource-type').getClientRects().length > 0);
    await page.locator('#resource-type').selectOption('widgets.example.test');
    await page.getByRole('button', { name: 'Open fixture-widget', exact: true }).waitFor();
    await sidebarView(page,'metrics');
    await expectText(page, '#special-content', '0.025');
    await sidebarView(page,'helm');
    await page.getByRole('button', { name: 'Open fixture-release', exact: true }).click();
    await page.getByRole('button', { name: 'YAML', exact: true }).click();
    await page.waitForFunction(() => document.getElementById('yaml-editor').value.includes('fixture-release'));
    assert.equal(await page.locator('#apply-yaml').isDisabled(), true);
    await page.getByRole('button', { name: 'Close details' }).click();
    await sidebarView(page,'secrets');
    await page.getByRole('button', { name: 'Open fixture-secret', exact: true }).click();
    assert.equal((await page.locator('#detail-summary').textContent()).includes('DO-NOT-RETURN'), false);
    await application.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }); });
    await page.getByRole('button', { name: 'YAML', exact: true }).click();
    await page.waitForFunction(() => document.getElementById('yaml-editor').value.includes('reveal cancelled'));
    await page.getByRole('button', { name: 'Close details' }).click();
    await sidebarView(page,'deployments');
    await page.getByRole('button', { name: 'Open fixture-deployment', exact: true }).click();
    await page.getByRole('button',{name:'Logs',exact:true}).click();
    await expectText(page,'#logs-output','fixture-pod-a');await expectText(page,'#logs-output','fixture-pod-b');
    assert.equal(await page.locator('#log-container').inputValue(),'*');
    await expectText(page,'#logs-output','pod/fixture-pod-a/web');
    await page.getByRole('button',{name:'Details',exact:true}).click();
    await page.locator('#scale-replicas').fill('3');
    await page.locator('#scale-resource').click();
    await expectText(page, '#action-result', 'cancelled');
    assert.equal(calls().some(c => c.args[0] === 'scale'), false);
    await page.getByRole('button', { name: 'Close details' }).click();
    await sidebarView(page,'pods');
    await page.getByRole('button', { name: 'Open fixture-pod', exact: true }).click();
    await page.locator('[data-tab="forward"]').click();
    await page.locator('#forward-local').fill('18080'); await page.locator('#forward-remote').fill('80');
    await page.locator('#start-forward').click(); await expectText(page, '#forward-result', '127.0.0.1:18080');
    await page.getByRole('button', { name: 'Close details' }).click();
    await sidebarView(page,'forwards');
    await expectText(page, '#special-content', 'fixture-pod');
    await page.locator('.stop-forward').click(); await expectText(page, '#special-content', 'stopped');
    console.log('PASS: dynamic API/CRD browsing, metrics, Helm 4 manifests, secret reveal cancellation, workload confirmation and port-forward lifecycle');
    await chooseContext(page,'fixture-b');
    await expectText(page, '#connection', 'Connected');
    assert.ok(calls().filter(c => !['config','helm'].includes(c.args[0])).every(c => c.args.includes('--context')));
    assert.ok(calls().some(c => c.args.includes('fixture-b')));
    assert.deepEqual(errors, []);
    console.log('PASS: startup isolation, context switching, live fixture resources, validation, cancel/apply, logs, interactive PTY input and process cleanup');
    await application.close(); application = null;
    page = await launch(false, 'pods');
    await page.locator('#context option[value="fixture-a"]').waitFor({state:'attached'}); await chooseContext(page,'fixture-a');
    await expectText(page, '#health-badge', 'Unavailable'); await expectText(page, '#connection', 'partial');
    assert.ok((await page.locator('#metrics').textContent()).includes('Unavailable'));
    await expectText(page, '#overview-table', 'Pods unavailable');
    await application.close(); application = null;
    page = await launch(false, 'namespaces');
    await page.locator('#context option[value="fixture-a"]').waitFor({state:'attached'}); await chooseContext(page,'fixture-a');
    await page.locator('#namespace-warning').waitFor({state:'visible'});
    await page.locator('#namespace-input').fill('team'); await page.locator('#use-namespace').click();
    await page.getByRole('button',{name:'Open fixture-pod',exact:true}).waitFor();
    assert.equal(await page.locator('#namespace-warning').isVisible(),true);
    console.log('PASS: unavailable pod requests never appear empty/healthy; namespace RBAC failures persist and manual namespace works');
    await application.close(); application = null;
  } finally { if (application) await application.close(); fs.rmSync(temporary, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
