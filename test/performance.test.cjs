const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),kube=require('../src/kube.cjs');
test('simultaneous identical list reads share one process, return independent data and never cache later refreshes',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eld90-list-perf-')),binary=path.join(dir,'kubectl'),record=path.join(dir,'calls'),old=process.env.EL_D90_KUBECTL;
 fs.writeFileSync(binary,`#!/usr/bin/env node\nconst fs=require('fs'),a=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(record)},a.join(' ')+'\\n');console.log(JSON.stringify({items:[{kind:'Pod',metadata:{name:'pod',namespace:'team'}}]}));`,{mode:0o755});process.env.EL_D90_KUBECTL=binary;
 try {
  // Process startup can take longer than the sharing window on busy runners.
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const input = {context:'offline', namespaces:['team'], resource:'pods'};
  const calls = () => fs.readFileSync(record,'utf8').trim().split('\n').length;
  const first = kube.list(input);
  now += 99;
  const second = kube.list(input);
  const [a,b] = await Promise.all([first, second]);
  assert.equal(calls(), 1);
  a.items[0].metadata.name = 'edited';
  assert.equal(b.items[0].metadata.name, 'pod');

  await kube.list(input);
  assert.equal(calls(), 2, 'completed reads are never cached');

  const pending = kube.list(input);
  now += 100;
  await Promise.all([pending, kube.list(input)]);
  assert.equal(calls(), 4, 'an expired pending read cannot satisfy a refresh');

  await Promise.all([kube.list({...input,context:'other'}), kube.list({...input,namespaces:['other']})]);
  assert.equal(calls(), 6);
 } finally {
  if(old===undefined) delete process.env.EL_D90_KUBECTL;
  else process.env.EL_D90_KUBECTL=old;
  fs.rmSync(dir,{recursive:true,force:true});
 }
});
