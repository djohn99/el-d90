const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { render, cells, containerStates } = require('../src/pod-table-ui.js');

// Exercise the production renderer functions without launching Electron (as in
// deployment-restart-progress.test.cjs); the desktop smoke also covers the DOM.
const renderer = fs.readFileSync(require.resolve('../src/renderer.js'), 'utf8');
const healthSource = renderer.slice(renderer.indexOf('function health('), renderer.indexOf('const pill ='));
const overviewSource = renderer.slice(renderer.indexOf('function renderOverview('), renderer.indexOf('async function loadPodTableData('));
const elements = new Map();
const element = id => {
  if (!elements.has(id)) elements.set(id, { style: { setProperty() {} }, replaceChildren() {} });
  return elements.get(id);
};
const sandbox = {
  $: element,
  state: { demo: true, namespaces: [], namespacesKnown: false },
  sectionState: () => 'Sample data', escape: String, age: () => '',
  renderTable() {}
};
vm.createContext(sandbox);
vm.runInContext(healthSource + overviewSource, sandbox);
const health = pod => sandbox.health(pod);

const regular = {name: 'web', ready: true, state: {running: {}}, restartCount: 0};
function pod(ready, extra = {}) {
  return {
    kind: 'Pod', metadata: {name: 'fixture', namespace: 'team'},
    spec: {containers: [{name: 'web'}], ...extra.spec},
    status: {phase: 'Running', containerStatuses: [regular],
      ...(ready ? {conditions: [ready]} : {}), ...extra.status}
  };
}
const healthy = pod({type: 'Ready', status: 'True'});
const gate = pod({type: 'Ready', status: 'False', reason: 'ReadinessGatesNotReady'}, {
  spec: {readinessGates: [{conditionType: 'fixture.example/approved'}]}
});
const sidecar = pod({type: 'Ready', status: 'False', reason: 'ContainersNotReady'}, {
  spec: {initContainers: [{name: 'proxy', restartPolicy: 'Always'}]},
  status: {initContainerStatuses: [{name: 'proxy', ready: false, state: {running: {}}}]}
});
const unknown = pod({type: 'Ready', status: 'Unknown'});
const missing = pod();
const completed = pod({type: 'Ready', status: 'False', reason: 'PodCompleted'}, {
  status: {phase: 'Succeeded', containerStatuses: [{...regular, ready: false, state: {terminated: {exitCode: 0, reason: 'Completed'}}}]}
});

test('Running is healthy only when Kubernetes reports Pod Ready=True', () => {
  assert.equal(health(healthy).ready, true);
  assert.equal(health(healthy).tone, 'green');
  for (const p of [gate, sidecar]) {
    assert.equal(health(p).ready, false);
    assert.equal(health(p).tone, 'yellow');
    assert.match(health(p).label, /Not ready/);
    assert.ok(health(p).label.includes(p.status.conditions[0].reason));
    assert.equal(cells(p).containers.split(' · ')[0], '1/1');
  }
  assert.equal(containerStates(sidecar).at(-1).tone, 'waiting');
  for (const p of [missing, unknown]) {
    assert.equal(health(p).ready, false);
    assert.equal(health(p).tone, 'yellow');
    assert.equal(health(p).label, 'Readiness unknown');
  }
});

test('completed Jobs stay completed and container failures retain precedence', () => {
  assert.equal(health(completed).label, 'Completed');
  assert.equal(health(completed).tone, 'gray');
  assert.equal(health(completed).ready, true);
  const crash = pod({type: 'Ready', status: 'False'}, {
    status: {containerStatuses: [{...regular, ready: false, state: {waiting: {reason: 'CrashLoopBackOff'}}}]}
  });
  assert.equal(health(crash).label, 'CrashLoopBackOff');
  assert.equal(health(crash).tone, 'red');
  const pending = pod(null, {status: {phase: 'Pending', containerStatuses: [{...regular, ready: false, state: {waiting: {reason: 'ContainerCreating'}}}]}});
  assert.equal(health(pending).label, 'ContainerCreating');
  assert.equal(health(pending).tone, 'yellow');
});

test('Pods and Overview keep compact counts but do not misclassify unready Pods', () => {
  const table = {innerHTML: '', querySelectorAll: () => []};
  render(table, [healthy, gate, sidecar, missing, unknown, completed], {}, {
    health, escape: String, age: () => '', enhance() {}
  });
  assert.equal((table.innerHTML.match(/class="container-summary">1\/1</g) || []).length, 5);
  assert.equal((table.innerHTML.match(/class="pill green">Running</g) || []).length, 1);
  assert.match(table.innerHTML, /pill yellow">Not ready · ReadinessGatesNotReady/);
  assert.match(table.innerHTML, /pill yellow">Not ready · ContainersNotReady/);
  assert.equal((table.innerHTML.match(/pill yellow">Readiness unknown/g) || []).length, 2);
  assert.match(table.innerHTML, /pill gray">Completed/);
  const fulfilled = items => ({status: 'fulfilled', value: {items}});
  const overview = pods => sandbox.renderOverview([fulfilled(pods), fulfilled([]), fulfilled([]), fulfilled([])]);
  for (const p of [gate, sidecar, missing, unknown]) {
    overview([p]);
    assert.notEqual(element('health-badge').textContent, 'Healthy');
    assert.equal(element('health-percent').textContent, '0%');
    assert.match(element('health-caption').textContent, /^0 of 1 pods ready or completed/);
  }
  overview([healthy, completed, gate, sidecar, unknown, missing]);
  assert.equal(element('health-percent').textContent, '33%');
  assert.match(element('health-caption').textContent, /^2 of 6 pods ready or completed/);
  overview([healthy, completed]);
  assert.equal(element('health-badge').textContent, 'Healthy');
  assert.match(element('health-caption').textContent, /^2 of 2 pods ready or completed/);
});
