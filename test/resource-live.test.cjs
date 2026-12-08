const test = require('node:test');
const assert = require('node:assert/strict');
const createLive = require('../src/resource-live');
const settle = () => new Promise(resolve => setImmediate(resolve));

test('external events coalesce, changes during a read replay, and old scopes cannot repaint', async () => {
  const input = {context:'a', resource:'pods', namespaces:['one']};
  const wanted = new Map([['one', input]]);
  const reads = [], painted = [], stopped = [];
  let callback;
  const api = {onWatch(fn) { callback = fn; return () => {}; }, async invoke(channel, value) {
    if (channel === 'watch:start') return {id:'watch'};
    if (channel === 'watch:stop') { stopped.push(value.id); return; }
    return new Promise(resolve => reads.push(resolve));
  }};
  const live = createLive(api, () => wanted, () => true, (_, items) => painted.push(items));
  live.reconcile(); await settle();
  live.reconcile();
  callback({id:'watch'}); callback({id:'watch'});
  live.reconcile();
  assert.equal(reads.length, 1);
  reads[0]({items:['created']}); await settle();
  live.reconcile();
  reads[1]({items:[]}); await settle();
  assert.deepEqual(painted, [['created'], []]);
  callback({id:'watch'}); live.reconcile();
  wanted.clear(); live.reconcile();
  reads[2]({items:['stale']}); await settle();
  assert.equal(painted.length, 2);
  assert.deepEqual(stopped, ['watch']);
  live.dispose();
});

test('indicator reflects individual namespaces and ignores status from another watch', async () => {
  let status, report;
  const input = {resource:'pods', namespaces:['a','b']};
  const api = {
    onWatch: () => () => {},
    onWatchStatus(fn) { status = fn; return () => {}; },
    async invoke(channel) { return channel === 'watch:start' ? {id:'pods'} : []; }
  };
  const live = createLive(api, () => new Map([['scope', input]]), () => false, () => {}, lanes => { report = lanes; });
  live.reconcile(); await settle();
  assert.equal(report[0].state, 'connecting');
  status({id:'pods', lanes:[{namespace:'a',state:'watching'},{namespace:'b',state:'paused',error:'Forbidden'}]});
  status({id:'old', lanes:[]});
  live.reconcile();
  assert.deepEqual(report.map(x => [x.namespace,x.state]), [['a','watching'],['b','paused']]);
  assert.equal(report[1].error, 'Forbidden');
  live.dispose();
});
