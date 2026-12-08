const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const renderer = fs.readFileSync(require.resolve('../src/renderer.js'), 'utf8');
const follow = renderer.slice(renderer.indexOf('async function followDeploymentRestart'), renderer.indexOf('async function workloadAction'));

for (const failure of [false, true]) {
  test('Deployment restart shows acceptance, progress and ' + (failure ? 'failure' : 'completion'), async () => {
    const state = {context: 'test'};
    const target = {context: 'test', resource: 'deployments', namespace: 'team', name: 'app'};
    const messages = [];
    let reads = 0;
    const api = {
      state, target, clusterWorkspaces: new Map([['test', state]]), workspaceKey: context => context,
      paintRestartProgress: () => messages.push(state.restartProgress.get('team/app')?.message),
      setTimeout: resolve => resolve(),
      invoke: async (channel, request) => {
        assert.equal(channel, 'resource:rollout-status');
        assert.equal(request, target);
        if (++reads === 1) return 'Waiting for deployment "app" rollout to finish: 1 of 2 new replicas have been updated...';
        if (failure) throw Error('exceeded its progress deadline');
        return 'deployment "app" successfully rolled out';
      }
    };
    await vm.runInNewContext(follow + '\nfollowDeploymentRestart(state, target)', api);
    assert.match(messages[0], /Restart requested/);
    assert.match(messages[1], /1 of 2/);
    if (failure) {
      assert.match(messages[2], /progress deadline/);
      assert.equal(state.restartProgress.get('team/app').failed, true);
    } else {
      assert.equal(state.restartProgress.size, 0);
      assert.equal(messages[2], undefined);
    }
    assert.equal(reads, 2);
  });
}
