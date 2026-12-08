// A watch invalidates the visible list. Coalesce bursts and retain invalidations
// received during a read so the next snapshot includes the newest event.
function createResourceLive(api, scopes, canRead, apply, report = () => {}) {
  const active = new Map();
  const stop = id => api.invoke('watch:stop', {id}).catch(() => {});
  function reconcile() {
    const wanted = scopes();
    for (const [key, sub] of active) {
      if (wanted.has(key)) continue;
      active.delete(key);
      if (sub.id) stop(sub.id);
    }
    for (const [key, input] of wanted) {
      if (active.has(key)) continue;
      const sub = {input, dirty:false, reading:false};
      active.set(key, sub);
      api.invoke('watch:start', input).then(({id}) => {
        if (active.get(key) !== sub) return stop(id);
        sub.id = id;
        if (api.onWatchStatus) api.invoke('watch:status', {}).then(groups => {
          const group = groups.find(group => group.id === id);
          if (!sub.lanes && group) sub.lanes = group.lanes;
        }).catch(() => {});
        sub.dirty = true;
      }).catch(error => { sub.lanes = [{state:'paused', error:error.message}]; sub.retryAt = Date.now() + 30000; });
    }
    report([...active.values()].flatMap(sub => (sub.lanes || [{state:'connecting'}]).map(lane => ({
      ...lane, resource:sub.input.resource
    }))));
    for (const [key, sub] of active) {
      if (sub.retryAt && Date.now() >= sub.retryAt) active.delete(key);
      if (!sub.dirty || sub.reading || !canRead()) continue;
      sub.dirty = false;
      sub.reading = true;
      api.invoke('kube:list', sub.input).then(result => {
        if (active.get(key) !== sub || !scopes().has(key)) return;
        if (!canRead()) { sub.dirty = true; return; }
        if (!result.warnings?.length) apply(sub.input, result.items);
      }).catch(() => {}).finally(() => { sub.reading = false; });
    }
  }
  const stopStatus = api.onWatchStatus?.(event => {
    for (const sub of active.values()) {
      if (sub.id === event.id) sub.lanes = event.lanes || [{state:event.state, error:event.error}];
    }
  });
  const unsubscribe = api.onWatch(event => {
    for (const sub of active.values()) if (sub.id === event.id) sub.dirty = true;
  });
  return {reconcile, dispose() {
    unsubscribe();
    stopStatus?.();
    for (const sub of active.values()) if (sub.id) stop(sub.id);
    active.clear();
  }};
}
if (typeof module !== 'undefined') module.exports = createResourceLive;
