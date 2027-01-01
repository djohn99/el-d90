/* Original el-d90 implementation. No Lens source or assets are used. */
const $ = id => document.getElementById(id);
const API_VIEWS={'gateway-api':{title:'Gateway API',resources:['gateways.gateway.networking.k8s.io','gatewayclasses.gateway.networking.k8s.io','httproutes.gateway.networking.k8s.io','grpcroutes.gateway.networking.k8s.io','tcproutes.gateway.networking.k8s.io','tlsroutes.gateway.networking.k8s.io','udproutes.gateway.networking.k8s.io','referencegrants.gateway.networking.k8s.io']},'admission-api':{title:'Admission',resources:['validatingwebhookconfigurations.admissionregistration.k8s.io','mutatingwebhookconfigurations.admissionregistration.k8s.io','validatingadmissionpolicies.admissionregistration.k8s.io','validatingadmissionpolicybindings.admissionregistration.k8s.io','mutatingadmissionpolicies.admissionregistration.k8s.io','mutatingadmissionpolicybindings.admissionregistration.k8s.io']},'device-api':{title:'Devices / DRA',resources:['deviceclasses.resource.k8s.io','resourceclaims.resource.k8s.io','resourceclaimtemplates.resource.k8s.io','resourceslices.resource.k8s.io']}};
const WORKSPACE_VIEWS=['issues','saved','search','changes','updates'];
const FEATURE_VIEWS=['projects','catalog','gitops','extensions','connections','extension-page'];
const NO_CONTEXT_VIEWS=['updates','saved','search','projects','catalog','extensions','connections'];
let richEditor,resourceForms,extensionCache=[];
const SPECIAL_VIEWS=[...FEATURE_VIEWS,...WORKSPACE_VIEWS,'cluster','map','metrics','helm','helm-charts','forwards','applications','node-sessions',...Object.keys(API_VIEWS)];
const titles = {...Object.fromEntries(window.elD90NavigationResources.map(r=>[r.key,r.title])),'helm-charts':'Charts',projects:'Projects',catalog:'App catalog',gitops:'GitOps',extensions:'Extensions',connections:'Connect clusters','extension-page':'Extension page', issues:'Troubleshooting',saved:'Favorites & views',search:'Global search',changes:'Change history',updates:'Updates & setup',cluster:'Cluster', map:'Resource map', applications:'Applications', 'node-sessions':'Node sessions',...Object.fromEntries(Object.entries(API_VIEWS).map(([key,v])=>[key,v.title])), overview: 'Overview', pods: 'Pods', deployments: 'Deployments', statefulsets: 'StatefulSets', daemonsets: 'DaemonSets', jobs: 'Jobs', cronjobs: 'CronJobs', services: 'Services', ingresses: 'Ingresses', configmaps: 'ConfigMaps', persistentvolumeclaims: 'Volumes', nodes: 'Nodes', namespaces: 'Namespaces', events: 'Events', replicasets: 'ReplicaSets', replicationcontrollers: 'ReplicationControllers', horizontalpodautoscalers: 'Horizontal Pod Autoscalers (HPA)', 'verticalpodautoscalers.autoscaling.k8s.io': 'Vertical Pod Autoscalers (VPA)', poddisruptionbudgets: 'Disruption budgets', secrets: 'Secrets', resourcequotas: 'Resource quotas', limitranges: 'Limit ranges', serviceaccounts: 'Service accounts', endpoints: 'Endpoints', endpointslices: 'EndpointSlices', networkpolicies: 'Network policies', persistentvolumes: 'Persistent volumes', storageclasses: 'Storage classes', roles: 'Roles', rolebindings: 'Role bindings', clusterroles: 'Cluster roles', clusterrolebindings: 'Cluster role bindings', customresourcedefinitions: 'Custom definitions', resources: 'API explorer', metrics: 'Metrics', helm: 'Helm releases', forwards: 'Port forwards' };
const dismissedDrafts=new Map();
function draftKey(object=state.selected,kind=state.selectedKind){return JSON.stringify([state.demo,state.context,state.isCreating?'create':kind,state.isCreating?'':object?.metadata?.namespace,state.isCreating?'':object?.metadata?.name]);}
function keepDismissedDraft(){if(!$('drawer').classList.contains('hidden')&&(state.selected||state.isCreating)){if($('yaml-editor').value===(state.originalYaml||'')){dismissedDrafts.delete(draftKey());return;}dismissedDrafts.set(draftKey(),{yaml:$('yaml-editor').value,original:state.originalYaml||''});}}
let workspaceIntent=0;
let requestEpoch = 0, detailEpoch = 0;let sessionUI,workspaceUI,detailLogViewer,lastResourceView=null,searchTimer=null;
let state = { demo: false, forcedDemo: false, demoAvailable: false, context: '', namespace: '*', view: 'overview', items: [], selected: null, selectedKind: '', tab: 'summary', generation: 0, detailGeneration: 0, streamGeneration: 0, logs: null, terminal: null, terminalInstance: null, loading: false, contexts: [], catalogue: [], dynamicResource: '', namespaceError: '', namespacesKnown: false, discoveryError: '', discoveryPartial: false, namespaces: [], namespaceNames: [], logText: '', historySettings: {}, initialized: false };
const escape = value => String(value ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const hidden = (id, hide) => $(id).classList.toggle('hidden', hide);
// Fixed-position menus must not remain behind when their page or table moves.
function dismissFloatingMenus(event) {
  for (const panel of document.querySelectorAll(':popover-open, #context-popover:not(.hidden), #namespace-popover:not(.hidden)')) {
    if (panel.dataset.tracksAnchor || (event.target instanceof Node && panel.contains(event.target))) continue;
    const anchor = panel.id === 'context-popover' ? contextPickerAnchor : panel.id === 'namespace-popover' ? $('namespace-multi') : document.querySelector('[popovertarget="' + CSS.escape(panel.id) + '"]');
    if (event.type === 'scroll' && event.target instanceof Element && anchor && !event.target.contains(anchor)) continue;
    if (event.type === 'scroll' && anchor && panel.dataset.anchorTop !== undefined) {
      const rect = anchor.getBoundingClientRect();
      if (Math.abs(rect.top - Number(panel.dataset.anchorTop)) < 1 && Math.abs(rect.left - Number(panel.dataset.anchorLeft)) < 1) continue;
    }
    if (panel.matches(':popover-open')) panel.hidePopover();
    else {
      if (panel.id === 'context-popover') closeContextPicker();
      else {
        panel.classList.add('hidden');
        $('namespace-multi').setAttribute('aria-expanded', 'false');
      }
    }
  }
}
document.addEventListener('beforetoggle', event => {
  const panel = event.target;
  if (event.newState !== 'open' || !panel.matches('[popover]')) return;
  const anchor = document.querySelector('[popovertarget="' + CSS.escape(panel.id) + '"]');
  if (!anchor) return;
  const rect = anchor.getBoundingClientRect();
  panel.dataset.anchorTop = rect.top;
  panel.dataset.anchorLeft = rect.left;
}, true);
document.addEventListener('scroll', dismissFloatingMenus, true);
window.addEventListener('resize', dismissFloatingMenus);

function notice(text = '', info = false) { $('notice').textContent = text; $('notice').classList.toggle('info', info); hidden('notice', !text); }
function error(e) { notice(e.message || String(e)); }
function age(date) {
  const ms = Math.max(0, Date.now() - new Date(date).getTime());
  if (!Number.isFinite(ms)) return '—';
  const m = Math.floor(ms / 60000); return m < 1 ? 'just now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
}
function health(r) {
  const s = r.status || {}, spec = r.spec || {};
  if (r.kind === 'Pod') {
    const cs = s.containerStatuses || [];
    const reason = [...(s.initContainerStatuses || []), ...cs].map(c => c.state?.waiting?.reason || (c.state?.terminated?.exitCode ? c.state.terminated.reason : null)).find(Boolean);
    if (s.phase === 'Succeeded') return { label: 'Completed', tone: 'gray', ready: true };
    if (reason && !['ContainerCreating', 'PodInitializing'].includes(reason)) return { label: reason, tone: 'red', ready: false };
    // The compact container count is independent of Kubernetes Pod readiness:
    // readiness gates and restartable init sidecars can keep a Running Pod unready.
    if (s.phase === 'Running') {
      const podReady = s.conditions?.find(c => c.type === 'Ready');
      if (podReady?.status === 'True') return { label: 'Running', tone: 'green', ready: true };
      if (podReady?.status === 'False') return { label: podReady.reason ? `Not ready · ${podReady.reason}` : 'Not ready', tone: 'yellow', ready: false };
      return { label: 'Readiness unknown', tone: 'yellow', ready: false };
    }
    return { label: reason || s.phase || 'Unknown', tone: s.phase === 'Failed' ? 'red' : 'yellow', ready: false };
  }
  if (r.kind === 'Node') return { label: s.conditions?.find(c => c.type === 'Ready')?.status === 'True' ? 'Ready' : 'Not ready', tone: s.conditions?.find(c => c.type === 'Ready')?.status === 'True' ? 'green' : 'red' };
  if (['Deployment', 'StatefulSet', 'DaemonSet', 'ReplicaSet', 'ReplicationController'].includes(r.kind)) { const desired = spec.replicas ?? s.desiredNumberScheduled ?? 1, ready = s.readyReplicas ?? s.numberReady ?? 0; return { label: `${ready} / ${desired} ready`, tone: ready >= desired ? 'green' : 'yellow' }; }
  if (r.kind === 'Job') return { label: s.succeeded ? 'Completed' : s.failed ? 'Failed' : 'Running', tone: s.failed ? 'red' : s.succeeded ? 'gray' : 'green' };
  if (r.kind === 'CronJob') return { label: spec.suspend ? 'Suspended' : 'Scheduled', tone: spec.suspend ? 'gray' : 'green' };
  if (r.kind === 'Event') return { label: r.type || 'Normal', tone: r.type === 'Warning' ? 'yellow' : 'green' };
  if (r.kind === 'HorizontalPodAutoscaler') return { label: `${s.currentReplicas ?? '—'} → ${s.desiredReplicas ?? '—'} replicas`, tone: 'gray' };
  const phase = s.phase || '';
  return { label: phase || (r.kind === 'Service' ? spec.type || 'ClusterIP' : 'Not reported'), tone: /failed|lost|error/i.test(phase) ? 'red' : /pending|terminating|uninstalling/i.test(phase) ? 'yellow' : /running|active|bound|deployed/i.test(phase) || r.kind === 'Service' ? 'green' : 'gray' };
}
const pill = h => `<span class="pill ${h.tone}">${escape(h.label)}</span>`;
async function invoke(channel, data) {
  if (!window.eld90) throw new Error('Open el-d90 as a desktop app using npm start.');
  if(data?.context&&!data.requestId&&['kube:list','kube:discover','kube:metrics','pods:table-data','node:pods','nodes:table-data','deployments:metrics','cluster:resources','resource:events'].includes(channel)&&data.context===state.context&&state.readRequestId)data={...data,requestId:state.readRequestId};
  return window.eld90.invoke(channel, data);
}
async function list(kind, background = false) {
  const input = { context: state.context, namespace: state.namespace, namespaces: [...state.namespaces], resource: kind, progress: !background&&state.view!=='overview'&&!SPECIAL_VIEWS.includes(state.view)&&kind===activeResource() };
  if (!state.demo) return invoke('kube:list', input);
  if (!input.namespaces.length) return window.demoWorkspace.list(kind, '*');
  const all = window.demoWorkspace.list(kind, '*'); return {items:all.items.filter(r=>!r.metadata.namespace || input.namespaces.includes(r.metadata.namespace))};
}
function connection(label, connected = false) { state.connectionLabel=label; state.connected=connected; renderClusterTabs(); $('connection').innerHTML = `<span class="dot ${connected ? 'green' : 'muted'}"></span>${escape(label)}`; }
async function loadContexts() {
  try {
    const result = state.demo ? window.demoWorkspace.contexts : await invoke('kube:contexts');
    state.contexts = result.contexts;
    $('context').innerHTML = '<option value="">Choose a context…</option>' + result.contexts.map(c => `<option value="${escape(c.name)}">${escape(c.name)}</option>`).join('');
    // Connecting is deliberate: never query a real cluster merely on launch.
    if (state.demo) { $('context').value = result.current; await selectContext(result.current); }
    else { state.context = ''; connection(result.contexts.length ? `${result.contexts.length} contexts available` : 'No contexts found'); renderContextPicker(); }
  } catch (e) {
    error(e);
    connection('kubectl unavailable');
    $('welcome-context-guide').textContent = 'Could not read saved contexts. Check kubectl or import an existing kubeconfig file.';
  }
}
async function stopStreams() {
  ++state.streamGeneration;
  const ids = [state.logs, state.terminal].filter(Boolean); state.logs = null; state.terminal = null;
  await Promise.all(ids.map(id => invoke('stream:stop', { id }).catch(() => {})));
}
async function closeDrawer() {window.elD90TextFind?.close();window.elD90SecretValues.clear();window.elD90ResourceData.clear();keepDismissedDraft();window.elD90History.stop($('detail-metrics')); state.detailGeneration = ++detailEpoch; state.selected = null; hidden('drawer', true); await stopStreams(); }
async function initializeContext(context) {
  state.loading=true;hidden('busy',false);
  await closeDrawer();state.readRequestId=crypto.randomUUID(); state.generation = ++requestEpoch;
  state.context = context; state.namespace = state.namespaces.length===1?state.namespaces[0]:'*'; state.namespaceError = ''; state.namespacesKnown = false; state.discoveryError = ''; state.discoveryPartial = false; state.catalogue = []; state.dynamicResource = ''; hidden('namespace-warning', true); hidden('namespace-manual', true); renderDiscoveryWarning(); renderNamespaceOptions();
  paintContext();
  notice();
  if (!context) {state.loading=false;hidden('busy',true); hidden('welcome', false); hidden('overview', true); hidden('resource-view', true); hidden('special-view', true); connection('Disconnected'); return; }
  connection(state.demo ? 'Demo · sample data' : 'Connecting…', state.demo);
  const selected = context;const discovery=discoverResources(selected);
  try {
    const namespaces = state.demo?await list('namespaces'):await invoke('kube:list',{context:selected,resource:'namespaces',namespace:'*',requestId:crypto.randomUUID()});
    if (state.context !== selected) return;
    state.namespaceUpdated = Date.now(); state.namespacesKnown = true; state.namespaceNames = [...new Set([...(namespaces.items || []).map(n=>n.metadata.name),...state.namespaces])];renderNamespaceOptions();
    connection(state.demo ? 'Demo · sample data' : 'Connected', true);
  } catch (e) { if (state.context === selected) { state.namespaceError = `Namespace list unavailable: ${e.message}\nEnter a namespace below to browse resources allowed by your permissions.`; $('namespace-warning').textContent = state.namespaceError; hidden('namespace-warning', false); hidden('namespace-manual', false); } }
  if (state.context === selected) { await discovery; if(state.context === selected) { state.initialized=true; await refresh(); saveWorkspacePreferences(); } }
}
const workloadRowActions = new Map([
  ['pods', [['logs', 'Logs'], ['shell', 'Shell'], ['attach', 'Attach to Pod']]],
  ['deployments', [['logs', 'Logs'], ['scale', 'Scale'], ['restart', 'Restart']]],
  ['statefulsets', [['logs', 'Logs'], ['scale', 'Scale'], ['restart', 'Restart']]],
  ['daemonsets', [['logs', 'Logs'], ['restart', 'Restart']]],
  ['replicasets', [['logs', 'Logs'], ['scale', 'Scale']]],
  ['replicationcontrollers', [['logs', 'Logs'], ['scale', 'Scale']]],
  ['jobs', [['logs', 'Logs']]],
  ['cronjobs', [['trigger', 'Trigger']]]
]);
function renderTable(target, items, kind, max = Infinity, preserveOrder = false) {
  const enhance = (container, options) => window.elD90Productivity.enhanceTable(container, {
    ...options, preserveOrder, rowKey: row => resourceRowKey(items[Number(row.dataset.index)])
  });
  const options = {
    extraColumns: extensionColumns(kind), extensionField: window.elD90ExtensionModel.field,
    escape, age, health, onOpen: object => openDetail(object, kind),
    actions: object => resourceRowMenu(kind, object),
    onAction: (object, action) => resourceRowAction(kind, object, action),
    enhance, preserveOrder, onExport: text => invoke('file:save', {text})
  };
  const container = $(target), rows = items.slice(0, max);
  if (kind === 'pods' && target === 'resource-table') {
    options.bindSort = (columns, storageKey) => {
      const sort = window.elD90Productivity.tableSort(container, storageKey);
      if (Object.hasOwn(state, 'pendingPodSort')) {
        const saved = state.pendingPodSort;
        const index = columns.findIndex(([column]) => column === saved?.column);
        sort.index = index >= 0 ? index : null;
        sort.direction = saved?.direction === -1 ? -1 : 1;
        delete sort.order;
        delete state.pendingPodSort;
      }
      state.readPodSort = () => sort.index === null ? null : {column: columns[sort.index][0], direction: sort.direction};
    };
  }
  if (kind === 'pods') return window.elD90PodTable.render(container, rows, state.podTableData || {}, options);
  if (kind === 'nodes') return window.elD90NodeTable.render(container, rows, state.nodeTableData || {}, options);
  if (kind === 'customresourcedefinitions') return renderCustomDefinitions(target, items);
  if (kind === 'events' || kind.startsWith('events.')) return renderEventsTable(target, items, max, preserveOrder);
  return window.elD90Columns.render(container, rows, kind, options);
}
const overviewKinds = ['pods', 'deployments', 'nodes', 'events'];
function overviewNamespaces(kind) {
  return kind === 'nodes' ? [] : state.namespaces;
}
function beginOverview() {
  state.overviewResults = null;
  renderOverview(overviewKinds.map(() => ({status:'pending'})));
}
function sectionState(result) {
  if (result.status === 'pending') return 'Loading…';
  if (result.status === 'rejected') return 'Unavailable · ' + (result.reason?.message || 'Request failed');
  const updated = state.demo ? 'Sample data' : 'Updated ' + new Date(result.updated).toLocaleString();
  return [updated, ...(result.value.warnings || [])].join(' · ');
}
async function overviewSection(kind, background) {
  try {
    const value = await list(kind, background);
    return {status:'fulfilled', value, updated:Date.now()};
  } catch (reason) {
    return {status:'rejected', reason};
  }
}
function renderOverview(results, preserveOrder = false) {
  const [pods, deployments, nodes, events] = results.map(r => r.status === 'fulfilled' ? r.value.items || [] : []);
  const good = pods.filter(p => health(p).ready).length, pending = pods.filter(p => !health(p).ready && health(p).tone === 'yellow').length, errors = pods.filter(p => health(p).tone === 'red').length;
  const percent = pods.length ? Math.round(good / pods.length * 100) : 0;
  const readyDeploys = deployments.filter(d => health(d).tone === 'green').length;
  const readyNodes = nodes.filter(n => health(n).tone === 'green').length;
  const cards = [['Total pods', pods.length, `${good} healthy · ${pending + errors} need attention`, '⬡', percent], ['Deployments', deployments.length, `${readyDeploys} available`, '▤', deployments.length ? readyDeploys / deployments.length * 100 : 0], ['Cluster nodes', nodes.length, `${readyNodes} ready`, '▦', nodes.length ? readyNodes / nodes.length * 100 : 0], ['Namespaces', state.namespacesKnown ? $('namespace').options.length - 1 : '—', state.namespaces.length>1 ? `${state.namespaces.length} selected namespaces` : state.namespace === '*' ? 'Across your cluster' : `Viewing ${state.namespace}`, '▱', 100]];
  const namespaceResult = state.namespacesKnown
    ? {status:'fulfilled', updated:state.namespaceUpdated, value:{}}
    : state.namespaceError ? {status:'rejected', reason:{message:state.namespaceError}} : {status:'pending'};
  $('metrics').innerHTML = cards.map(([label, value, foot, icon, progress], i) => {
    const result = i === 3 ? namespaceResult : results[i];
    const known = result.status === 'fulfilled';
    return `<div class="metric"><div class="metric-top"><span>${label}</span><span class="metric-icon">${icon}</span></div>
      <div class="metric-value">${known ? value : '—'}</div>
      <div class="metric-foot">${known ? escape(foot) : ''}</div>
      <div class="section-state">${escape(sectionState(result))}</div>
      <div class="metric-line"><i style="width:${known ? progress : 0}%"></i></div></div>`;
  }).join('');
  const podState = sectionState(results[0]);
  $('event-freshness').textContent = sectionState(results[3]);
  $('workload-freshness').textContent = podState;
  $('health-percent').textContent = pods.length ? `${percent}%` : '—'; $('health-ring').style.setProperty('--health-percent', `${percent}%`);
  $('health-legend').innerHTML = [['Healthy', good, 'green'], ['Pending', pending, 'yellow'], ['Needs attention', errors, 'muted']].map(([label, n, tone]) => `<div class="legend-row"><span class="dot ${tone}"></span>${label}<b>${n}</b></div>`).join('');
  $('health-badge').textContent = results[0].value?.warnings?.length ? 'Partial data' : errors ? 'Needs attention' : pending ? 'Progressing' : pods.length ? 'Healthy' : 'No pods'; $('health-badge').className = `pill ${errors || pending || results[0].value?.warnings?.length ? 'yellow' : pods.length ? 'green' : 'gray'}`;
  $('health-caption').textContent = `${good} of ${pods.length} pods ready or completed · ${podState}`;
  events.sort((a, b) => new Date(b.lastTimestamp || b.metadata.creationTimestamp) - new Date(a.lastTimestamp || a.metadata.creationTimestamp));
  $('activity').innerHTML = events.length ? events.slice(0, 4).map(e => `<div class="activity-item"><span class="activity-symbol${e.type === 'Warning' ? ' warning' : ''}">${e.type === 'Warning' ? '!' : '✓'}</span><div>${escape(e.reason || e.involvedObject?.name || 'Cluster event')}<p>${escape(e.message || '')}</p></div><time>${age(e.lastTimestamp || e.metadata.creationTimestamp)} ago</time></div>`).join('') : '<div class="empty">No recent events.</div>';
  if (results[3].status !== 'fulfilled') $('activity').replaceChildren();
  if (results[0].status !== 'fulfilled') {
    $('health-badge').textContent = results[0].status === 'pending' ? 'Loading…' : 'Unavailable';
    $('health-badge').className = 'pill gray';
    $('health-caption').textContent = podState;
    $('health-legend').replaceChildren();
    $('overview-table').textContent = results[0].status === 'pending' ? 'Loading…' : 'Pods unavailable';
    return;
  }
  const warnings = state.podTableData?.warnings || [];
  if (warnings.length) $('workload-freshness').textContent += ' · ' + warnings.join(' · ');
  renderTable('overview-table', pods, 'pods', 6, preserveOrder);
}
async function loadPodTableData(owner,items){const generation=owner.generation;if(owner.demo){const metrics={};for(const pod of items)metrics[pod.metadata.namespace+'/'+pod.metadata.name]={containers:[{cpu:'25m',memory:'32Mi'}]};owner.podTableData={metrics,warnings:[]};}else{try{const value=await invoke('pods:table-data',{context:owner.context,namespaces:[...owner.namespaces]});if(owner.generation===generation)owner.podTableData=value;}catch(e){if(owner.generation===generation)owner.podTableData={warnings:[e.message]};}}}
function resourceRowKey(item) {
  return item ? JSON.stringify([item.metadata.namespace, item.metadata.name]) : undefined;
}

function preserveRowOrder(previous, next) {
  const key = resourceRowKey;
  const nextByKey = new Map(next.map(item => [key(item), item]));
  const ordered = [];
  for (const item of previous) {
    const id = key(item);
    if (nextByKey.has(id)) {
      ordered.push(nextByKey.get(id));
      nextByKey.delete(id);
    }
  }
  return ordered.concat([...nextByKey.values()]);
}

async function refresh({background = false} = {}) {
  if (!state.context){if(NO_CONTEXT_VIEWS.includes(state.view)){hidden('welcome',true);hidden('overview',true);hidden('resource-view',true);hidden('special-view',false);state.generation=++requestEpoch;await renderSpecial(state.generation);}return;}
  if(state.readRequestId)invoke('read:cancel',{context:state.context,requestId:state.readRequestId}).catch(()=>{});state.readRequestId=crypto.randomUUID();
  const generation = state.generation = ++requestEpoch; state.loading = true; if (!background) hidden('busy', false);
  hidden('welcome', true); hidden('overview', state.view !== 'overview'); hidden('resource-view', state.view === 'overview' || SPECIAL_VIEWS.includes(state.view)); hidden('special-view', !SPECIAL_VIEWS.includes(state.view)); hidden('api-resource-picker', state.view !== 'resources');
  if (!background) updatePageHeading();
  if(!SPECIAL_VIEWS.includes(state.view))$('special-content').replaceChildren();
  try {
    if (state.view === 'overview') {
      if (!background) beginOverview();
      const podMetrics=state.demo?null:loadPodTableData(state,[]);
      const results = await Promise.all(overviewKinds.map(kind => overviewSection(kind, background)));
      if (generation !== state.generation) return;
      if (background) {
        if (results[0].status === 'fulfilled') results[0].value.items = preserveRowOrder(state.overviewResults?.[0]?.value?.items || [], results[0].value.items || []);
        await podMetrics;
        if (generation !== state.generation || refreshWouldInterrupt()) return;
        state.overviewResults = results;
        renderOverview(results, true);
        return;
      }
      const overviewOwner=state;if(overviewOwner.demo)await loadPodTableData(overviewOwner,results[0].status==='fulfilled'?results[0].value.items||[]:[]);state.overviewResults=results;renderOverview(results);if(podMetrics)podMetrics.then(()=>{if(state===overviewOwner&&generation===overviewOwner.generation&&state.view==='overview')renderOverview(state.overviewResults, true);}).catch(()=>{});
      const failures = results.map((r, i) => r.status === 'rejected' ? `${['Pods', 'Deployments', 'Nodes', 'Events'][i]}: ${r.reason.message}` : null).filter(Boolean);
      if (failures.length) notice(failures.join('\n')); else if (!state.demo) notice();
      connection(state.demo ? 'Demo · sample data' : failures.length === 4 ? 'Connection failed' : failures.length || state.namespaceError ? 'Connected · partial data' : 'Connected', failures.length < 4);
    } else if (SPECIAL_VIEWS.includes(state.view)) {
      await renderSpecial(generation);if(generation!==state.generation)return;$('special-content').querySelectorAll('table').forEach((table,i)=>window.elD90Productivity.enhanceTable(table.parentElement,{storageKey:'special:'+state.view+':'+i,onExport:text=>invoke('file:save',{text})}));
    } else {
      const kind = activeResource(); if (!kind) { $('resource-table').innerHTML = '<div class="empty">No discoverable listable resources. See API discovery status above.</div>'; return; }
      if(kind==='verticalpodautoscalers.autoscaling.k8s.io'&&!state.catalogue.some(r=>r.key===kind)){
        state.items=[];state.listWarnings=[];$('resource-count').textContent='Unavailable';$('resource-table').innerHTML='<div class="empty">VPA is not advertised by this cluster. The Vertical Pod Autoscaler CRD/controller may not be installed, or API discovery is restricted. No autoscaler was installed or changed.</div>';notice();return;
      }
      const owner=state,resultRequest=list(kind, background);
      const previousTableData = kind === 'pods' ? owner.podTableData : owner.nodeTableData;
      // Optional metrics never block resource first paint or navigation.
      if(!background&&!owner.demo&&kind==='pods')owner.podTableData={metrics:{},warnings:[]};
      if(!background&&!owner.demo&&kind==='nodes')owner.nodeTableData={metrics:{},podCounts:{},warnings:[]};
      const extraRequest=owner.demo?null:kind==='pods'?loadPodTableData(owner,[]):kind==='nodes'?invoke('nodes:table-data',{context:owner.context}).then(value=>{if(owner.generation===generation)owner.nodeTableData=value;},e=>{if(owner.generation===generation)owner.nodeTableData={warnings:[e.message]};}):kind==='deployments'?resultRequest.then(result=>{
        if(state!==owner||generation!==owner.generation)return {deployments:{},warnings:[]};
        const deploymentSelectors=(result.items||[]).map(({metadata,spec})=>({
          metadata:{name:metadata.name,namespace:metadata.namespace},spec:{selector:spec?.selector}
        }));
        return invoke('deployments:metrics',{context:owner.context,namespaces:[...owner.namespaces],deploymentSelectors});
      }).catch(e=>({deployments:{},warnings:[e.message]})):null;
      const result=await resultRequest;if(state!==owner||generation!==owner.generation)return;
      if (background) {
        if (result.warnings?.length) return;
        const usage = await extraRequest;
        if (state !== owner || generation !== owner.generation || activeResource() !== kind || refreshWouldInterrupt()) return;
        const items = preserveRowOrder(owner.items, result.items || []);
        const updated = kind === 'deployments' && usage
          ? items.map(item => ({...item, _elD90Usage: usage.deployments[item.metadata.namespace+'/'+item.metadata.name] || null}))
          : items;
        const tableData = kind === 'pods' ? owner.podTableData : owner.nodeTableData;
        if (JSON.stringify(updated) === JSON.stringify(owner.items) &&
            JSON.stringify(previousTableData) === JSON.stringify(tableData)) return;
        owner.items = updated;
        syncSelectedResource(owner, kind, updated);
        owner.listPartial = false;
        filterTable({preserveScroll: true});
        return;
      }
      if(owner.demo&&kind==='pods')await loadPodTableData(owner,result.items||[]);
      if(owner.demo&&kind==='nodes'){const metrics={};for(const node of result.items||[])metrics[node.metadata.name]={cpu:'750m',memory:'2Gi'};const podCounts={};for(const pod of window.demoWorkspace.list('pods','*').items)if(pod.spec?.nodeName&&!['Succeeded','Failed'].includes(pod.status?.phase))podCounts[pod.spec.nodeName]=(podCounts[pod.spec.nodeName]||0)+1;owner.nodeTableData={metrics,podCounts,podsAvailable:true,warnings:[]};}
      if(owner.demo&&kind==='deployments')for(const d of result.items||[])d._elD90Usage={cpu:(d.status?.readyReplicas||0)*.025,memory:(d.status?.readyReplicas||0)*32*1024**2,pods:d.status?.readyReplicas||0,cpuSamples:d.status?.readyReplicas||0,memorySamples:d.status?.readyReplicas||0};
      if (state !== owner || generation !== owner.generation || activeResource() !== kind) return;
      waitingForList = false;
      owner.listPartial=false;owner.items=result.items||[];syncSelectedResource(owner,kind,owner.items);owner.listWarnings=result.warnings||[];filterTable();if(owner.listWarnings.length)notice(owner.listWarnings.join('\n'));else if(!owner.demo)notice();connection(owner.demo?'Demo · sample data':owner.namespaceError||owner.listWarnings.length?'Connected · partial data':'Connected',true);
      if(extraRequest)extraRequest.then(usage=>{
        if(state!==owner||owner.generation!==generation||activeResource()!==kind)return;
        if(kind==='deployments')owner.items=owner.items.map(r=>({...r,_elD90Usage:usage.deployments[r.metadata.namespace+'/'+r.metadata.name]||null}));
        const warnings=kind==='pods'?owner.podTableData.warnings:kind==='nodes'?owner.nodeTableData.warnings:usage.warnings;
        owner.listWarnings=[...new Set([...(result.warnings||[]),...(warnings||[])])];filterTable();syncSelectedResource(owner,kind,owner.items);if(owner.listWarnings.length)notice(owner.listWarnings.join('\n'));connection(owner.namespaceError||owner.listWarnings.length?'Connected · partial data':'Connected',true);
      }).catch(()=>{});

    }
    if(generation!==state.generation)return;
    $('updated').textContent = `${state.demo ? 'Sample data · ' : ''}Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  } catch (e) { if (!background && generation === state.generation) { waitingForList=false;state.items=[];state.listPartial=false;error(e); connection('Request failed'); if (SPECIAL_VIEWS.includes(state.view)) $('special-content').innerHTML = '<div class="empty">This view is unavailable. See the request error above.</div>'; $('resource-table').innerHTML = '<div class="empty">Unable to load resources. Check the connection message above.</div>'; } }
  finally { if (generation === state.generation) { state.loading = false; hidden('busy', true);if (!background) workspaceUI?.onState(); } }
}
function filterTable({preserveScroll = false} = {}) {
  if (!tableScope || waitingForList) return;
  const scrollTargets = () => [document.querySelector('main'), $('resource-table'),
    $('resource-table').querySelector('.virtual-table-scroll')];
  const focusedSort = preserveScroll && document.activeElement?.matches('.sort-column')
    && $('resource-table').contains(document.activeElement) ? document.activeElement.closest('th').cellIndex : null;
  const scroll = preserveScroll ? scrollTargets().map(el => [el?.scrollLeft || 0, el?.scrollTop || 0]) : [];
  state.search=$('search').value;state.statusFilter=$('status-filter').value;state.labelFilter=$('label-filter').value;
  const query = $('search').value.trim().toLowerCase();const pageKey=JSON.stringify([state.context,activeResource(),query,state.statusFilter,state.labelFilter]),table=$('resource-table'),pager=window.elD90VirtualTable.states.get(table);if(table.dataset.pageFilter!==pageKey&&pager){pager.key=pageKey;pager.page=0;}table.dataset.pageFilter=pageKey;table.dataset.sortContext=workspaceKey(state.context);
  const eventView=activeResource()==='events'||activeResource()?.startsWith('events.');const items = state.items.filter(r => (eventView?window.elD90Events.matches(r,query):window.elD90WorkspaceModel.filtered(r,{query,status:$('status-filter')?.value||'',labels:$('label-filter')?.value||''})));
  if (!eventView) {
    const created = resource => Date.parse(resource.metadata?.creationTimestamp) || 0;
    items.sort((a, b) => created(b) - created(a));
  }
  if (preserveScroll && activeResource() === 'deployments' && table.querySelector('th[data-resource-column="status.updatedReplicas"]') && table.updateDeploymentCells?.(items)) return;
  $('resource-count').textContent = `${items.length} resource${items.length === 1 ? '' : 's'}${state.listPartial?' loaded · loading…':''}`; renderTable('resource-table', items, activeResource(), Infinity, preserveScroll);
  if (focusedSort !== null) table.querySelector('thead tr')?.cells[focusedSort]?.querySelector('button')?.focus({preventScroll: true});
  if (preserveScroll) scrollTargets().forEach((el, index) => el?.scrollTo(...scroll[index]));
}
// The table host is shared by all workspaces. Retire its controls synchronously
// with the heading, before drawer cleanup or a list request can yield.
let tableScope = null;
let waitingForList = false;
function prepareResourceTable() {
  const resourceView = state.view !== 'overview' && !SPECIAL_VIEWS.includes(state.view);
  const scope = resourceView && state.context
    ? JSON.stringify([state.demo, state.context, activeResource(), [...state.namespaces].sort()])
    : null;
  if (scope === tableScope) return;
  tableScope = scope;
  waitingForList = Boolean(scope);
  const table = $('resource-table');
  table.replaceChildren();
  $('resource-count').textContent = '';
  if (!scope) return;
  state.items = [];
  state.listPartial = false;
  state.listWarnings = [];
  const loading = document.createElement('div');
  loading.className = 'empty';
  loading.setAttribute('role', 'status');
  loading.textContent = 'Loading resources…';
  table.append(loading);
}
function updatePageHeading(){
 prepareResourceTable();
 $('save-pods-view').hidden=state.view!=='pods';
 const cluster=state.view==='cluster',resource=activeResource(),compact=state.view!=='overview'&&!SPECIAL_VIEWS.includes(state.view),clusterScoped=cluster||window.elD90NavigationResources.some(r=>r.key===resource&&!r.namespaced)||['nodes','namespaces','persistentvolumes','storageclasses','clusterroles','clusterrolebindings','customresourcedefinitions'].includes(resource)||state.catalogue.find(item=>item.key===resource)?.namespaced===false;document.querySelector('.page-heading').classList.toggle('compact-resource-heading',compact);document.querySelector('.content').classList.toggle('compact-resource-content',compact);document.querySelector('.resource-filters').hidden=state.view==='events';
 $('eyebrow').textContent=cluster?'YOUR WHOLE CLUSTER':state.view==='overview'?'NAMESPACE OVERVIEW':'EXPLORE YOUR CLUSTER';
 $('page-description').textContent=cluster?'CPU, memory and Pod capacity across all namespaces.':state.view==='overview'?'Workload health and recent activity for the selected namespaces.':state.view==='connections'?'Connect using AWS SSO or your kubeconfig.':`Inspect ${(titles[state.view]||state.view).toLowerCase()}, view manifests, and work in context.`;
 const connecting=state.view==='connections';hidden('refresh',connecting);hidden('new-yaml',connecting||state.view==='nodes'||cluster);
 hidden('namespace-filter',connecting||clusterScoped);hidden('namespace-selection',connecting||clusterScoped||!state.namespaces.length);
 hidden('namespace-warning',connecting||clusterScoped||!state.namespaceError);hidden('namespace-manual',connecting||clusterScoped||!state.namespaceError);
 if(connecting||clusterScoped){hidden('namespace-popover',true);$('namespace-multi').setAttribute('aria-expanded','false');}
}
async function navigate(view) {window.elD90TextFind?.close();
  ++workspaceIntent;
  if(!WORKSPACE_VIEWS.includes(state.view))lastResourceView=captureView();workspaceUI?.cancel();window.elD90History.stopContext(state.context);clearTimeout(searchTimer);
  const navigation = state.generation = ++requestEpoch;
  document.querySelector('main').scrollTop=0;state.view = view;$('page-title').innerHTML = `${escape(titles[view] || view)}<span class="heading-dot">.</span>`;
  updatePageHeading();
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $('search').value = '';state.search='';$('status-filter').value='';state.statusFilter='';$('label-filter').value='';state.labelFilter=''; await closeDrawer();
  if (navigation !== state.generation) return;
  saveWorkspacePreferences(); if (state.context||NO_CONTEXT_VIEWS.includes(view)){const pending=refresh(),generation=state.generation;await pending;return generation;}
  hidden('welcome', false);
  hidden('special-view', true);
}
function paintResourceSummary(object,kind){
  let core=$('resource-summary-core');if(!core){core=document.createElement('section');core.id='resource-summary-core';$('detail-summary').prepend(core);}
  const model=window.elD90ResourceDetails.model(object,kind),status=health(object).label;
  const fields=[...model.fields];if(status!=='Not reported')fields.splice(2,0,{label:'Status',value:status});
  core.innerHTML='<dl>'+fields.map(f=>'<dt>'+escape(f.label)+'</dt><dd data-summary-field="'+escape(f.label.toLowerCase())+'">'+escape(f.value)+'</dd>').join('')+'</dl>'+(model.labels.length?'<h3>Labels</h3>'+model.labels.map(v=>'<span class="tag">'+escape(v.key)+'='+escape(v.value)+'</span>').join(''):'')+(model.annotations.length?'<details class="resource-annotations"><summary>Annotations · '+model.annotations.length+'</summary><dl>'+model.annotations.map(v=>'<dt>'+escape(v.key)+'</dt><dd>'+escape(v.value)+'</dd>').join('')+'</dl></details>':'')+(model.containers.length?'<h3>Containers</h3>'+model.containers.map(c=>'<details class="resource-container" open><summary>'+escape(c.name)+' · '+escape(c.type)+'</summary><dl><dt>Image</dt><dd>'+escape(c.image)+'</dd>'+c.fields.map(f=>'<dt>'+escape(f.label)+'</dt><dd>'+escape(f.value)+'</dd>').join('')+'</dl></details>').join(''):'');
  if(model.references.length){const host=document.createElement('section');host.innerHTML='<h3>Related references</h3>';const owner=state;for(const ref of model.references){const group=ref.apiVersion?.includes('/')?ref.apiVersion.split('/')[0]:ref.apiVersion?'':null;const entry=owner.catalogue.find(r=>r.kind===ref.kind&&(group===null||r.group===group||!group&&!r.group));const button=document.createElement('button');button.className='button secondary resource-reference';button.textContent=ref.kind+' / '+ref.name+(ref.namespace?' · '+ref.namespace:'');button.disabled=!entry;button.title=entry?'Open the declared reference':'This API kind is not available in discovery';button.onclick=()=>openRelatedResource(owner,{...ref,resource:entry.key,context:owner.context,namespace:entry.namespaced?ref.namespace||object.metadata.namespace:''});host.append(button);}core.append(host);}
}
function hasYamlDraft(){return !!$('yaml-editor').value&&$('yaml-editor').value!==(state.originalYaml||'');}
function stageDataYaml(owner,object,epoch,draft){if(state!==owner||owner.detailGeneration!==epoch||owner.selected?.metadata.uid!==object.metadata.uid)return;if(hasYamlDraft())throw Error('The YAML editor has a newer draft. Review it first.');owner.originalYaml=draft.original;$('yaml-editor').value=draft.text;editorTools?.clear();tab('yaml').catch(error);}
function attachResourceData(object,kind){
  if(object.kind!=='ConfigMap')return;const owner=state,epoch=owner.detailGeneration,host=document.createElement('section');host.id='resource-data-section';host.innerHTML='<h3>Data & binary data</h3>';$('detail-summary').insertBefore(host,$('resource-summary-core')?.nextSibling||null);
  window.elD90ResourceData.attach(host,{object,demo:owner.demo,invoke,input:detailInput(),identity:{kind:object.kind,name:object.metadata.name,namespace:object.metadata.namespace,uid:object.metadata.uid},hasDraft:hasYamlDraft,isCurrent:()=>state===owner&&owner.detailGeneration===epoch&&!$('drawer').classList.contains('hidden'),onReview:draft=>stageDataYaml(owner,object,epoch,draft),onClose:()=>closeDrawer(),onSave:async draft=>{
    if(owner.demo)throw Error('Demo mode: changes are not sent to a cluster.');
    const current=()=>state===owner&&owner.detailGeneration===epoch&&owner.selected?.metadata.uid===object.metadata.uid;
    const input={context:owner.context,namespace:object.metadata.namespace,yaml:draft.text};
    await invoke('kube:validate',input);if(!current())throw Error('Resource selection changed. Reopen the ConfigMap.');
    const result=await invoke('kube:apply',input);if(result.cancelled)return{cancelled:true};
    const text=await invoke('kube:yaml',{context:owner.context,namespace:object.metadata.namespace,resource:'configmaps',name:object.metadata.name});
    const parsed=await invoke('resource-data:read',{text,identity:{kind:object.kind,name:object.metadata.name,namespace:object.metadata.namespace,uid:object.metadata.uid}});
    if(current()){if(!hasYamlDraft()){$('yaml-editor').value=text;owner.originalYaml=text;richEditor?.sync();}await refresh();}return parsed;
  }});
}
async function stageSecretKey(owner,object,edit,epoch){
  const current=()=>state===owner&&owner.detailGeneration===epoch&&owner.selected?.metadata.uid===object.metadata.uid;
  if(!current())return;if(hasYamlDraft())throw Error('Review or reset the existing YAML draft first.');
  const identity={kind:'Secret',name:object.metadata.name,namespace:object.metadata.namespace,uid:object.metadata.uid};
  const text=owner.demo?JSON.stringify({...object,data:{username:btoa('demo-user'),password:btoa('demo-password-only')}},null,2):await invoke('kube:yaml',{context:owner.context,namespace:identity.namespace,resource:'secrets',name:identity.name});if(!current())return;
  const parsed=await invoke('resource-data:read',{text,identity});if(!current())return;
  const field=parsed.fields.find(f=>f.key===edit.key);if(!field)throw Error('This data key no longer exists. Refresh the Secret.');
  if(edit.encoding==='UTF-8'){const bytes=new TextEncoder().encode(edit.value);let binary='';for(let offset=0;offset<bytes.length;offset+=8192)binary+=String.fromCharCode(...bytes.subarray(offset,offset+8192));field.value=btoa(binary);}else field.value=edit.value;
  const draft=await invoke('resource-data:write',{text,identity,fields:parsed.fields});if(current())stageDataYaml(owner,object,epoch,{original:text,text:draft.text});
}

function attachOwnedReplicaSets(deployment) {
  const owner = state;
  const host = document.createElement('section');
  host.id = 'owned-replicasets';
  host.innerHTML = '<h3>Owned ReplicaSets</h3><div>Loading…</div>';
  $('detail-summary').append(host);
  const content = host.lastElementChild;
  let receivedLive = false;
  function current() {
    return state === owner && host.isConnected && owner.selected?.metadata.uid === deployment.metadata.uid;
  }
  function paint(items) {
    if (!current()) return;
    const rows = window.elD90ResourceDetails.ownedReplicaSets(owner.selected, items);
    content.replaceChildren();
    if (!rows.length) content.textContent = 'No owned ReplicaSets found.';
    for (const {rs, revision, current} of rows) {
      const row = document.createElement('div');
      const button = document.createElement('button');
      button.className = 'button secondary';
      button.textContent = rs.metadata.name;
      button.onclick = () => openDetail(rs, 'replicasets').catch(error);
      const label = current ? 'Current template' : 'Previous template';
      row.append(button, document.createTextNode(' · ' + label + (revision ? ' · Revision ' + revision : '') +
        ' · ' + (rs.status?.readyReplicas ?? 0) + '/' + (rs.spec?.replicas ?? 1) + ' ready'));
      content.append(row);
    }
  }
  host.updateList = items => { receivedLive = true; paint(items); };
  const ns = deployment.metadata.namespace;
  const request = owner.demo ? Promise.resolve(window.demoWorkspace.list('replicasets', ns))
    : invoke('kube:list', {resource:'replicasets', context:owner.context, namespaces:[ns]});
  request.then(result => {
    if (!current() || receivedLive) return;
    if (result.warnings?.length) content.textContent = result.warnings.join('\n');
    else paint(result.items);
  }).catch(e => { if (current() && !receivedLive) content.textContent = e.message; });
}

function podLogContainers(pod) {
  const spec = pod.spec || {};
  return [...(spec.containers || []), ...(spec.initContainers || []), ...(spec.ephemeralContainers || [])];
}
async function openDetail(object, kind, restoring = false) {
  if (!restoring) await closeDrawer(); state.originalYaml='';editorTools?.clear();state.isCreating=false; hidden('create-controls',true);state.selected = structuredClone(object); state.selectedKind = kind;
  $('detail-kind').textContent = object.kind; $('detail-name').textContent = object.metadata.name; $('detail-scope').textContent = `${$('production-flag').hidden ? '' : 'PRODUCTION · '}${state.context} / ${object.metadata.namespace || 'cluster scoped'}`;
  $('detail-summary').replaceChildren();paintResourceSummary(object,kind);
  if (kind === 'deployments') attachOwnedReplicaSets(object);
  const containers=window.elD90WorkloadHistory.containers(object);
  const logContainers = kind === 'pods' ? podLogContainers(object) : containers;
  const logPicker = $('log-container');
  logPicker.replaceChildren(...logContainers.map(c => new Option(c.name, c.name)));
  if (kind === 'deployments') logPicker.add(new Option('All containers', '*'), 0);
  const preferred = object.metadata.annotations?.['kubectl.kubernetes.io/default-container'];
  if (kind === 'deployments') logPicker.value = '*';
  if (kind === 'pods' && logContainers.some(c => c.name === preferred)) logPicker.value = preferred;
  $('terminal-container').replaceChildren(...containers.map(c => new Option(c.name, c.name)));
  document.querySelector('[data-tab="metrics"]').classList.toggle('hidden',!window.elD90WorkloadHistory.resources.includes(kind));
  document.querySelector('[data-tab="logs"]').disabled = !['pods','deployments'].includes(kind); document.querySelector('[data-tab="terminal"]').disabled = !['pods','nodes'].includes(kind);
  document.querySelector('[data-tab="forward"]').disabled = !['pods', 'services'].includes(kind);
  document.querySelector('[data-tab="events"]').disabled=!object.metadata.uid||kind==='helm';
  document.querySelector('[data-tab="yaml"]').disabled = false;document.querySelector('[data-tab="node-access"]').classList.toggle('hidden',kind!=='nodes');
  $('apply-yaml').disabled = $('validate-yaml').disabled = kind === 'helm'; $('yaml-editor').readOnly = kind === 'helm'; $('forward-result').textContent = ''; $('forward-remote').value = String(object.spec?.ports?.[0]?.port || object.spec?.containers?.[0]?.ports?.[0]?.containerPort || 80);
  for(const [name,applicable]of Object.entries({logs:['pods','deployments'].includes(kind),terminal:['pods','nodes'].includes(kind),forward:['pods','services'].includes(kind),events:!!object.metadata.uid&&kind!=='helm'}))document.querySelector('[data-tab="'+name+'"]').classList.toggle('hidden',!applicable);
  $('open-terminal-session').classList.toggle('hidden',kind!=='pods');
  if (!restoring) state.logTailLines = 300;
  $('log-lines').value = String(state.logTailLines || 300);
  $('logs-scope').textContent=kind==='deployments'?'All replica pods · pod/container prefixes · new replicas followed':'Pod container logs';
  if(object.kind==='Event'){const ev=window.elD90Events.normalize(object);$('detail-summary').innerHTML='<dl>'+Object.entries(ev).map(([k,v])=>`<dt>${escape(k)}</dt><dd class="event-message">${escape(v)}</dd>`).join('')+'</dl>';}
  addResourceActions(object, kind); if(kind!=='helm')addManagementActions(object,kind);if(kind==='nodes'){const owner=state,epoch=state.detailGeneration;window.elD90NodePods.render($('detail-summary'),{node:object,context:owner.context,demo:owner.demo,invoke,isCurrent:()=>state===owner&&state.detailGeneration===epoch,onOpen:pod=>openDetail(pod,'pods')});window.elD90Nodes.render($('detail-node-access'),{node:object,context:owner.context,namespace:owner.namespaces.length===1?owner.namespaces[0]:'',demo:owner.demo,invoke,isCurrent:()=>state===owner&&state.detailGeneration===epoch,onSession:result=>acceptNodeSession(owner,object,result,epoch)});}
  const dismissed=dismissedDrafts.get(draftKey());if(dismissed)state.originalYaml=dismissed.original;$('yaml-editor').value = restoring ? state.yamlDraft || '' : dismissed?.yaml??''; $('yaml-result').textContent = ''; detailLogViewer?.reset(restoring?state.logText||'':''); hidden('drawer', false); await tab(restoring ? state.savedTab || 'summary' : 'summary', restoring);workspaceUI?.detail(object,kind).catch(error);paintExtensionDetails(object,kind);attachResourceData(object,kind);richEditor?.sync();resourceForms?.sync();
}
function detailInput() { const r = state.selected; if (!r) throw new Error('No resource selected'); return { context: state.context, namespace: r.metadata.namespace || state.namespace, resource: state.selectedKind, name: r.metadata.name }; }
async function tab(value, restoring = false) {if(value!=='summary')window.elD90SecretValues.clear();if(state.tab==='metrics'&&value!=='metrics')window.elD90History.stop($('detail-metrics'));
  state.tab = value; document.querySelectorAll('.detail-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === value));
  for (const t of ['summary', 'yaml', 'logs', 'terminal', 'forward','node-access','events','metrics']) hidden(`detail-${t}`, value !== t);
  if (value === 'yaml' && !$('yaml-editor').value) {
    const generation = state.detailGeneration;
    try { const text = state.demo ? window.demoWorkspace.yaml(state.selected) : await invoke(state.selectedKind === 'helm' ? 'helm:manifest' : 'kube:yaml', detailInput()); if (generation === state.detailGeneration){$('yaml-editor').value = text;state.originalYaml=text;} } catch (e) { error(e); }
  }
  richEditor?.sync();resourceForms?.sync();
  if(value==='summary')syncSelectedResource(state,state.selectedKind,state.items);
  if(value==='metrics'){const owner=state,epoch=owner.detailGeneration,object=owner.selected;await window.elD90History.render($('detail-metrics'),{context:owner.context,namespace:object.metadata.namespace||'*',namespaces:object.metadata.namespace?[object.metadata.namespace]:[],target:{resource:owner.selectedKind,namespace:object.metadata.namespace,name:object.metadata.name,uid:owner.selectedKind==='pods'?object.metadata.uid:undefined},containers:window.elD90WorkloadHistory.containers(object).map(c=>c.name),demo:owner.demo,invoke,autoSelectSingle:true,settings:owner.historySettings,onSettings:value=>{owner.historySettings=value;saveWorkspacePreferences();},isCurrent:()=>state===owner&&owner.detailGeneration===epoch&&owner.tab==='metrics'});}
  if(value==='events')await loadResourceEvents();
  if (value === 'logs' && (!restoring || !state.logs)) await startLogs();
  if (value === 'terminal') {const node=state.selectedKind==='nodes';$('terminal-container').classList.toggle('hidden',node);$('terminal-shell').classList.toggle('hidden',node);hidden('node-shell-options',!node);$('connect-terminal').textContent=state.terminal?'Reconnect':node?'Open node shell':'Retry connection';document.querySelector('#detail-terminal .terminal-hint').textContent=node?'Node shell through Kubernetes. No SSH configuration required. Closing the terminal cleans up its temporary Pod.':'Interactive shell in this pod. Commands use the pod permissions.';initTerminal();if(!restoring&&!state.terminal)await connectTerminal({automatic:true});}
}
async function startLogs() {
  const owner = state; const request={...detailInput(),container:$('log-container').value,tailLines:Number($('log-lines').value),previous:$('previous-logs').checked};
  owner.logTailLines = request.tailLines;
  const generation = ++state.streamGeneration;
  if (state.logs) { const id = state.logs; state.logs = null; await invoke('stream:stop', { id }).catch(() => {}); }
  detailLogViewer?.reset(); owner.logText='';
  if (state.demo) { owner.logText = `[DEMO · no cluster connection]\n${owner.selectedKind==='deployments'?'[pod/api-7d9-a/web] ':''}${new Date().toISOString()} INFO Server listening on :8080\n${owner.selectedKind==='deployments'?'[pod/api-7d9-b/web] ':''}${new Date().toISOString()} INFO Health check passed\n${new Date().toISOString()} INFO GET /api/v1/health 200 3ms\n\nSelect a real context to stream live pod logs.`;detailLogViewer?.setBuffer(owner.logText); return; }
  try {
    const id = await invoke('logs:start', request);
    if (generation !== owner.streamGeneration) await invoke('stream:stop', { id }); else owner.logs = id;
  } catch (e) { owner.logText=e.message;if(state===owner)detailLogViewer?.setBuffer(e.message); }
}
function initTerminal() {
  if (state.terminalInstance) return;
  const term = new Terminal({allowProposedApi:true, cols: 100, rows: 28, fontFamily: 'Menlo, monospace', fontSize: 11, cursorBlink: true, scrollback: 4000, theme: { background: '#101719', foreground: '#c4d6c9', cursor: '#c1edb7', selectionBackground: '#45634b' }, ...window.elD90Settings.terminal() });
  const owner = state; const host=document.createElement('div');host.className='workspace-terminal';owner.terminalHost=host;$('terminal').append(host);term.open(host);owner.terminalFind=window.elD90TextFind?.attachTerminal(term,host,()=>owner.fitAddon?.fit());const fit=new FitAddon.FitAddon();term.loadAddon(fit);owner.fitAddon=fit;owner.resizeObserver=new ResizeObserver(()=>{if(host.offsetWidth>0)fit.fit();});owner.resizeObserver.observe(host);term.onResize(size=>{if(owner.terminal)invoke('terminal:resize',{id:owner.terminal,cols:Math.max(20,Math.min(400,size.cols)),rows:Math.max(5,Math.min(200,size.rows))}).catch(()=>{});});requestAnimationFrame(()=>fit.fit()); term.writeln(state.selectedKind==='nodes'?'el-d90 node terminal\r\nOpening the node shell confirmation…\r\n':'el-d90 pod terminal\r\nConnecting to the selected container…\r\n');
  term.onData(data => { if (owner.terminal) invoke('terminal:write', { id: owner.terminal, data }).catch(error); }); state.terminalInstance = term;if(owner.terminalBuffer)term.write(owner.terminalBuffer);
}
async function connectTerminal({force=false,automatic=false}={}) {
  initTerminal();const owner=state,generation=owner.detailGeneration,button=$('connect-terminal');
  if(owner.terminalConnecting===generation)return;
  if(owner.terminal&&!force){owner.terminalInstance.focus();return;}
  if(automatic&&(button.dataset.permissionDenied==='true'||button.dataset.policyBlocked==='true'))return;
  if(owner.demo){owner.terminalInstance.writeln(owner.selectedKind==='nodes'?'[Demo: no node shell or Pod created.]':'[Demo mode: no shell is connected.]');return;}
  const node=owner.selected,kind=owner.selectedKind,request={...detailInput(),container:$('terminal-container').value,shell:$('terminal-shell').value};
  const nodeRequest={context:owner.context,nodeName:node?.metadata.name,namespace:$('node-shell-namespace').value.trim(),image:$('node-shell-image').value.trim(),hostShell:true};
  owner.terminalConnecting=generation;button.disabled=true;button.textContent='Connecting…';
  try{
    const previous=owner.terminal;owner.terminal=null;if(previous)await invoke('stream:stop',{id:previous});
    if(state!==owner||owner.detailGeneration!==generation)return;
    owner.terminalInstance.clear();owner.terminalBuffer='';
    if(kind==='nodes'){
      const result=await invoke('node:debug-start',nodeRequest);if(result.cancelled){owner.terminalInstance.writeln('[Node shell cancelled.]');return;}
      await acceptNodeSession(owner,node,result,generation);return;
    }
    const id=await invoke('terminal:start',request);
    if(state!==owner||owner.detailGeneration!==generation){await invoke('stream:stop',{id});return;}
    owner.terminal=id;owner.fitAddon?.fit();owner.terminalInstance.focus();
    await invoke('terminal:resize',{id,cols:Math.max(20,Math.min(400,owner.terminalInstance.cols)),rows:Math.max(5,Math.min(200,owner.terminalInstance.rows))});
  }catch(e){owner.terminalInstance?.writeln(e.message);}
  finally{if(owner.terminalConnecting===generation)owner.terminalConnecting=null;if(state===owner&&owner.detailGeneration===generation){button.disabled=button.dataset.permissionDenied==='true'||button.dataset.policyBlocked==='true';button.textContent=owner.terminal?'Reconnect':'Retry connection';workspaceUI?.applyReadOnly();}}
}
async function editYaml(apply) {
  if (state.selectedKind === 'helm') return;
  if (!state.context) return notice('Choose a context before editing resources.', true);
  if (state.demo) { $('yaml-result').textContent = 'Demo mode: manifest changes are not sent to any cluster.'; return; }
  const generation = state.detailGeneration,owner=state,submittedKey=draftKey(),submittedYaml=$('yaml-editor').value;
  const button = $(apply ? 'apply-yaml' : 'validate-yaml'); button.disabled = true;
  $('yaml-result').textContent = apply ? 'Waiting for confirmation…' : 'Validating with the Kubernetes API…';
  try { const result = await invoke(apply ? 'kube:apply' : 'kube:validate', { context: state.context, namespace: state.isCreating ? ($('create-namespace').value || '*') : state.selected?.metadata.namespace || state.namespace, yaml: submittedYaml }); if (generation === state.detailGeneration) $('yaml-result').textContent = result.cancelled ? 'Apply cancelled.' : typeof result === 'string' ? result : result.output; if (apply && !result.cancelled){if(dismissedDrafts.get(submittedKey)?.yaml===submittedYaml)dismissedDrafts.delete(submittedKey);if(state===owner&&generation===owner.detailGeneration)owner.originalYaml=submittedYaml;if(state===owner)await refresh();} } catch (e) { if (generation === state.detailGeneration) $('yaml-result').textContent = e.message; } finally { button.disabled = false;workspaceUI?.applyReadOnly(); }
}
async function createResource(restoring = false) {
  if($('favorite-resource'))$('favorite-resource').hidden=true;
  if (!state.context) { notice('Choose a context or explore the demo first.', true); return; }
  if(!restoring)await closeDrawer(); state.isCreating=true;document.querySelector('[data-tab="metrics"]').classList.add('hidden'); state.selected = null; state.selectedKind = ''; $('apply-yaml').disabled = $('validate-yaml').disabled = false; $('yaml-editor').readOnly = false; document.querySelector('[data-tab="yaml"]').disabled = false; document.querySelector('[data-tab="forward"]').disabled = true; $('detail-kind').textContent = 'CREATE RESOURCE'; $('detail-name').textContent = 'A new beginning.'; $('detail-scope').textContent = state.context;
  document.querySelector('[data-tab="logs"]').disabled = true; document.querySelector('[data-tab="terminal"]').disabled = true;document.querySelector('[data-tab="node-access"]').classList.add('hidden');
  document.querySelector('[data-tab="events"]').disabled=true;
  $('detail-summary').textContent = 'Create any Kubernetes resource from YAML. Validate first, then apply.';hidden('create-controls',false);setupCreateControls(restoring);
  $('yaml-editor').value = restoring ? state.yamlDraft || '' : `apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: example-config\n  namespace: ${$('create-namespace').value || 'default'}\ndata:\n  greeting: hello\n`; $('yaml-result').textContent = ''; state.originalYaml='';editorTools?.clear();const dismissed=dismissedDrafts.get(draftKey());if(!restoring&&dismissed){$('yaml-editor').value=dismissed.yaml;state.originalYaml=dismissed.original;}hidden('drawer', false); await tab('yaml');workspaceUI?.applyReadOnly();richEditor?.sync();resourceForms?.sync();
}
async function toggleDemo() {
  if(!state.demoAvailable)return notice('Demo workspaces are available only in development.',true);
  if(state.forcedDemo)return notice('This preview was launched in demo mode. Open el-d90 normally to use real contexts.',true);
  storeWorkspaceUI();if(state.context)clusterWorkspaces.set(workspaceKey(state.context),state);const demo=!state.demo;state=freshWorkspace('',demo);state.generation=++requestEpoch;paintWorkspace();
  $('mode-badge').textContent=demo?'DEMO':'LOCAL';$('workspace-mode').textContent=demo?'Sample workspace':'Kubernetes workspace';$('demo-toggle').textContent=demo?'Return to my contexts ↗':'Explore demo workspace ↗';
  hidden('overview',true);hidden('resource-view',true);hidden('special-view',true);hidden('welcome',false);await loadContexts();renderClusterTabs();
}
$('resource-type').onchange = () => { state.dynamicResource = $('resource-type').value; updateResourceInfo(); refresh(); };
$('use-namespace').onclick = async () => { const value = $('namespace-input').value.trim(); if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(value)) return notice('Enter a valid namespace name.'); if (![...$('namespace').options].some(o => o.value === value)) $('namespace').add(new Option(value, value)); state.namespaceNames=[...new Set([...state.namespaceNames,value])]; await setNamespaceSelection([value]); };
$('start-forward').onclick = startForward; $('show-forwards').onclick = () => { closeDrawer(); navigate('forwards'); };
function renderContextPicker(){
 const count = state.contexts.length;
 const guide = count
   ? `Found ${count} saved ${count === 1 ? 'context' : 'contexts'}. Choose one to open its cluster.`
   : 'No saved contexts found. Import your existing kubeconfig file to choose a cluster.';
 $('welcome-context-guide').textContent = guide;
 $('welcome-context').hidden = !count;
 $('welcome-import').classList.toggle('primary', !count);
 $('welcome-import').classList.toggle('secondary', !!count);
 const trigger=$('context-trigger');trigger.textContent=(state.context?shortContext(state.context):'Choose a context…')+' ▾';trigger.title=state.context||'Choose a cluster context';
 const query=$('context-search').value.trim().toLowerCase(),rows=state.contexts.filter(c=>[c.name,c.cluster].filter(Boolean).join(' ').toLowerCase().includes(query));
 $('context-options').innerHTML=rows.map(c=>`<button type="button" class="context-option" data-context-choice="${escape(c.name)}" aria-pressed="${c.name===state.context}"><span>${escape(c.name)}</span>${c.name===state.context?'<span aria-hidden="true">✓</span>':''}</button>`).join('');$('context-empty').hidden=rows.length>0;
 $('context-options').querySelectorAll('[data-context-choice]').forEach(button=>button.onclick=()=>{const context=button.dataset.contextChoice;closeContextPicker();$('context').value=context;selectContext(context).catch(error);});
}
let contextPickerAnchor;
function closeContextPicker() {
  hidden('context-popover', true);
  contextPickerAnchor?.setAttribute('aria-expanded', 'false');
}
function toggleContextPicker(anchor) {
  const wasOpen = !$('context-popover').classList.contains('hidden');
  closeContextPicker();
  if (wasOpen && contextPickerAnchor === anchor) return;
  contextPickerAnchor = anchor;
  hidden('namespace-popover', true);
  $('namespace-multi').setAttribute('aria-expanded', 'false');
  $('context-search').value = '';
  renderContextPicker();
  const rect = anchor.getBoundingClientRect(), popover = $('context-popover');
  popover.dataset.anchorTop = rect.top; popover.dataset.anchorLeft = rect.left;
  popover.style.top = Math.min(rect.bottom + 6, window.innerHeight - 180) + 'px';
  popover.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 410)) + 'px';
  $('context-options').style.maxHeight = Math.max(100, window.innerHeight - rect.bottom - 130) + 'px';
  hidden('context-popover', false);
  anchor.setAttribute('aria-expanded', 'true');
  $('context-search').focus();
}
for (const id of ['context-trigger', 'welcome-context']) {
  $(id).onclick = event => toggleContextPicker(event.currentTarget);
}
async function openWelcomeConnection(method) {
  try {
    const generation = await navigate('connections');
    if (state.view !== 'connections' || state.generation !== generation) return;
    const button = $('special-content').querySelector(`[data-method="${method}"]`);
    button?.click();
    if (method === 'kube') $('connection-choose')?.focus();
    else button?.focus();
  } catch (e) {
    error(e);
  }
}
$('welcome-import').onclick = () => openWelcomeConnection('kube');
$('welcome-aws').onclick = () => openWelcomeConnection('aws');
$('context-search').oninput=renderContextPicker;
$('context-popover').onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeContextPicker();contextPickerAnchor?.focus();}else if(event.key==='ArrowDown'||event.key==='ArrowUp'){const choices=[...$('context-options').querySelectorAll('button')];if(!choices.length)return;event.preventDefault();const index=choices.indexOf(document.activeElement),next=event.key==='ArrowDown'?(index+1)%choices.length:index<0?choices.length-1:(index-1+choices.length)%choices.length;choices[next].focus();}else if(event.key==='Enter'&&event.target===$('context-search')){event.preventDefault();$('context-options').querySelector('button')?.click();}};
document.addEventListener('click',event=>{if(!$('context-popover').classList.contains('hidden')&&!$('context-popover').contains(event.target)&&!event.target.closest('#context-trigger,#welcome-context'))closeContextPicker();});
$('context').onchange = () => selectContext($('context').value).catch(error);
let listPaintFrame=0;
window.eld90.onListPage(value=>{if(!state.loading||value.context!==state.context||value.requestId!==state.readRequestId||value.resource!==activeResource()||SPECIAL_VIEWS.includes(state.view)||state.view==='overview')return;if(state.listProgressId!==value.requestId){state.listProgressId=value.requestId;state.items=[];}waitingForList=false;state.listPartial=true;state.items.push(...value.items);if(!listPaintFrame)listPaintFrame=requestAnimationFrame(()=>{listPaintFrame=0;if(value.context===state.context&&value.requestId===state.readRequestId&&state.listPartial)filterTable();});});
window.eld90.onNavigate(view=>{if(Object.hasOwn(titles,view))navigate(view).catch(error);});
$('namespace').onchange = () => setNamespaceSelection($('namespace').value === '*' ? [] : [$('namespace').value]);
$('navigation').onclick = e => { const b = e.target.closest('[data-view]'); if (b) navigate(b.dataset.view); };
$('reload-contexts').onclick = async () => {window.elD90History.clearSources();try{const result=state.demo?window.demoWorkspace.contexts:await invoke('kube:contexts',{restoreIfEmpty:true});for(const w of clusterWorkspaces.values())w.contexts=result.contexts;state.contexts=result.contexts;$('context').innerHTML='<option value="">Choose a context…</option>'+result.contexts.map(c=>`<option value="${escape(c.name)}">${escape(c.name)}</option>`).join('');$('context').value=state.context;if(state.context){await discoverResources(state.context);await refresh();}renderClusterTabs();if(result.restoredPrevious)notice('Previous kubeconfig sources restored. Choose a cluster context.',true);}catch(e){error(e);}};
async function reloadLinkedContexts() {
  try {
    const result = await invoke('kube:contexts');
    if (state.demo) return;
    for (const owner of clusterWorkspaces.values()) if (!owner.demo) owner.contexts = result.contexts;
    state.contexts = result.contexts;
    $('context').innerHTML = '<option value="">Choose a context…</option>' +
      result.contexts.map(context => `<option value="${escape(context.name)}">${escape(context.name)}</option>`).join('');
    $('context').value = state.context;
    renderClusterTabs();
  } catch (e) { error(e); throw e; }
}
window.eld90.onKubeconfigChanged(() => reloadLinkedContexts().catch(()=>{}));
async function chooseLinkedContext() {
  await reloadLinkedContexts();
  await selectContext('');
  saveWorkspacePreferences();
  closeContextPicker();
  toggleContextPicker($('welcome-context').hidden ? $('context-trigger') : $('welcome-context'));
}
$('refresh').onclick = () => state.context ? refresh() : $('reload-contexts').click(); $('search').oninput = ()=>{clearTimeout(searchTimer);const generation=state.generation;searchTimer=setTimeout(()=>{if(state.generation===generation)filterTable();},150);};$('status-filter').onchange=$('label-filter').oninput=()=>{state.statusFilter=$('status-filter').value;state.labelFilter=$('label-filter').value;clearTimeout(searchTimer);searchTimer=setTimeout(filterTable,150);};
$('view-pods').onclick = $('all-workloads').onclick = () => navigate('pods'); $('view-events').onclick = () => navigate('events');
$('demo-toggle').onclick = toggleDemo;
$('close-drawer').onclick = closeDrawer;
document.querySelector('.detail-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b && !b.disabled) tab(b.dataset.tab); };
$('new-yaml').onclick = () => createResource(); $('validate-yaml').onclick = () => editYaml(false); $('apply-yaml').onclick = () => editYaml(true);
$('log-lines').onchange = $('restart-logs').onclick = $('log-container').onchange = $('previous-logs').onchange = startLogs;
$('save-logs').onclick = () => invoke('file:save', { text: detailLogViewer?.getText()||'' }).catch(error);
$('connect-terminal').onclick = ()=>connectTerminal({force:true});
for(const id of ['terminal-container','terminal-shell'])$(id).onchange=()=>{if(state.tab==='terminal')connectTerminal({force:true});};
$('yaml-editor').onkeydown = e => { if (e.key === 'Tab') { e.preventDefault(); const t = e.target, start = t.selectionStart, end = t.selectionEnd; t.setRangeText('  ', start, end, 'end'); } };
document.addEventListener('keydown', e => {if((e.metaKey||e.ctrlKey)&&e.shiftKey&&e.key.toLowerCase()==='p'){e.preventDefault();openCommandPalette();return;} if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (state.view === 'overview' || SPECIAL_VIEWS.includes(state.view)) navigate('pods').then(() => $('search').focus()); else $('search').focus(); } if(e.key==='Escape'){if(!$('namespace-popover').classList.contains('hidden')){hidden('namespace-popover',true);$('namespace-multi').setAttribute('aria-expanded','false');}else closeDrawer();} });
window.eld90?.onStream(message => {
  const owner=[...clusterWorkspaces.values()].find(w=>w.logs===message.id || w.terminal===message.id) || (state.logs===message.id || state.terminal===message.id ? state:null);
  if(!owner) return;
  if(message.id===owner.logs) {owner.logText=window.elD90LogModel.retain((owner.logText||'')+message.data);if(owner===state)detailLogViewer?.setBuffer(owner.logText);if(message.ended)owner.logs=null;}
  if(message.id===owner.terminal){owner.terminalBuffer=((owner.terminalBuffer||'')+message.data).slice(-1000000);owner.terminalInstance?.write(message.data);if(message.ended)owner.terminal=null;}
});

(async () => { try { await window.elD90Settings.initialize(invoke); const info = await invoke('app:info'); state.demoAvailable=info.demoAvailable===true; $('demo-toggle').hidden=!state.demoAvailable; document.querySelector('.version').textContent='LOCAL FIRST · v'+info.version+(info.localBuild?' · LOCAL BUILD':''); if (info.demo) { state.forcedDemo = true; state.demo = true; $('mode-badge').textContent = 'DEMO'; $('workspace-mode').textContent = 'Sample workspace'; notice('Demo workspace · sample resources. No connection to your clusters.', true); } await loadExtensions();await loadContexts(); if(!state.demo) await restoreWorkspacePreferences(); } catch (e) { error(e); } })();

function activeResource() { return state.view === 'resources' ? state.dynamicResource : state.view; }
function renderDiscoveryWarning() {
  const warning = $('discovery-warning');
  const details = state.discoveryError;
  hidden('discovery-warning', !details);
  if ($('discovery-details').textContent !== details || !details) warning.open = false;
  $('discovery-summary').textContent = /token has expired and refresh failed/i.test(details)
    ? 'AWS SSO session expired. Sign in again and retry.'
    : state.discoveryPartial ? 'Kubernetes API discovery is partial.' : 'Kubernetes API discovery failed.';
  $('discovery-details').textContent = details;
}
async function discoverResources(context) {
  try {
    const result = state.demo ? window.demoWorkspace.discovery() : await invoke('kube:discover', { context });
    if (state.context !== context) return;
    state.catalogue = result.resources || [];
    state.dynamicResource = state.catalogue.find(r => !Object.hasOwn(titles, r.key))?.key || state.catalogue[0]?.key || '';
    renderDiscovery();
    $('resource-type').value = state.dynamicResource; updateResourceInfo();
    state.discoveryPartial = Boolean(result.warnings?.length);
    state.discoveryError = result.warnings?.join('\n') || '';
    renderDiscoveryWarning();
  } catch (e) {
    if (state.context !== context) return;
    state.discoveryPartial = false;
    state.discoveryError = e.message;
    renderDiscoveryWarning();
  }
}
function renderDiscovery(){
 const groups=new Map();for(const r of [...state.catalogue].sort((a,b)=>(a.group||'').localeCompare(b.group||'')||a.kind.localeCompare(b.kind))){const key=r.group||(r.apiVersion?.includes('/')?r.apiVersion.split('/')[0]:'core');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 $('resource-type').innerHTML=[...groups].map(([group,rows])=>`<optgroup label="${escape(group)}">${rows.map(r=>`<option value="${escape(r.key)}">${escape(r.title||r.kind)} · ${escape(r.apiVersion)}</option>`).join('')}</optgroup>`).join('');
 const builtins=new Set(['core','apps','batch','autoscaling','policy','networking.k8s.io','rbac.authorization.k8s.io','storage.k8s.io','coordination.k8s.io','discovery.k8s.io','events.k8s.io','node.k8s.io','scheduling.k8s.io','authentication.k8s.io','authorization.k8s.io','certificates.k8s.io','admissionregistration.k8s.io','apiextensions.k8s.io','flowcontrol.apiserver.k8s.io']);
 $('custom-resource-groups').innerHTML=groups.size?'<section id="custom-api-section"><input id="custom-resource-search" type="search" aria-label="Find custom resource type" placeholder="Find custom resource…">'+[...groups].filter(([group])=>!builtins.has(group)).map(([group,rows])=>`<details class="custom-api-group" data-group="custom:${escape(group)}"><summary>${escape(group)} <small>${rows.length}</small></summary>${rows.map(r=>`<button class="custom-api-resource" data-resource-key="${escape(r.key)}" title="${escape(r.apiVersion)}">${escape(r.kind)}<small>${r.namespaced?'Namespace':'Cluster'}</small></button>`).join('')}</details>`).join('')+'</section>':'';
 $('custom-resource-groups').querySelectorAll('[data-resource-key]').forEach(b=>b.onclick=()=>{state.dynamicResource=b.dataset.resourceKey;$('resource-type').value=state.dynamicResource;updateResourceInfo();navigate('resources');});
 window.elD90Sidebar?.restore();
 if($('custom-resource-search'))$('custom-resource-search').oninput=()=>{const query=$('custom-resource-search').value.toLowerCase();$('custom-resource-groups').querySelectorAll('.custom-api-group').forEach(group=>{let count=0;group.querySelectorAll('button').forEach(b=>{b.hidden=!`${group.querySelector('summary').textContent} ${b.textContent}`.toLowerCase().includes(query);if(!b.hidden)count++;});group.hidden=!count;if(query)group.open=!!count;});};
}
function updateResourceInfo() {
  const r = state.catalogue.find(r => r.key === state.dynamicResource);
  $('api-resource-info').textContent = r ? `${r.key} · ${r.namespaced ? 'Namespaced' : 'Cluster scoped'} · ${(r.verbs || []).join(', ')}` : 'No resource selected';
}
function metricNumber(value, type) {
  const text = String(value ?? '0'); const amount = parseFloat(text); if (!Number.isFinite(amount)) return 0;
  if (type === 'cpu') return text.endsWith('n') ? amount / 1e9 : text.endsWith('u') ? amount / 1e6 : text.endsWith('m') ? amount / 1000 : amount;
  const units = { Ki: 1024, Mi: 1024 ** 2, Gi: 1024 ** 3, Ti: 1024 ** 4, K: 1000, M: 1e6, G: 1e9 };
  return amount * (units[text.replace(/^[\d.]+/, '')] || 1);
}
function metricTable(items, pods) {
  if (!items?.length) return '<div class="empty">No metrics samples returned.</div>';
  return `<table><thead><tr><th>Name</th><th>Namespace</th><th>CPU · cores</th><th>Memory · MiB</th><th>Sample window</th></tr></thead><tbody>${items.map(r => {
    const uses = pods ? (r.containers || []).map(c => c.usage || {}) : [r.usage || {}];
    return `<tr><td class="resource-name">${escape(r.metadata.name)}</td><td>${escape(r.metadata.namespace || '—')}</td><td>${uses.reduce((n, u) => n + metricNumber(u.cpu, 'cpu'), 0).toFixed(3)}</td><td>${(uses.reduce((n, u) => n + metricNumber(u.memory, 'memory'), 0) / 1024 ** 2).toFixed(1)}</td><td>${escape(r.window || '—')}</td></tr>`;
  }).join('')}</tbody></table>`;
}
async function renderSpecial(generation) {
  const view = state.view;
  $('special-content').innerHTML = '<div class="empty">Loading…</div>';
  if(FEATURE_VIEWS.includes(view)){const owner=state;await renderFeature(view,owner,()=>state===owner&&state.generation===generation);}
  else if(WORKSPACE_VIEWS.includes(view)){const owner=state;await workspaceUI.render($('special-content'),view,()=>state===owner&&state.generation===generation);}
  else if(view==='cluster'){$('special-content').innerHTML='<div id="cluster-dashboard"></div>';const dashboardOwner=state;await window.elD90ClusterDashboard.render($('cluster-dashboard'),{context:dashboardOwner.context,demo:dashboardOwner.demo,invoke,role:dashboardOwner.clusterRole||'all',settings:dashboardOwner.historySettings,onRole:value=>{dashboardOwner.clusterRole=value;saveWorkspacePreferences();},onSettings:value=>{dashboardOwner.historySettings=value;saveWorkspacePreferences();},isCurrent:()=>state===dashboardOwner&&state.generation===generation});if(generation!==state.generation)return;}
  else if(view==='applications'||view==='map'){const owner=state;await window.elD90Topology.render($('special-content'),{context:owner.context,namespace:owner.namespace,namespaces:[...owner.namespaces],demo:owner.demo,mapOnly:view==='map',extraRelations:result=>window.elD90ExtensionModel.relations(extensionCache,result.nodes),invoke,isCurrent:()=>state===owner&&state.generation===generation,onOpenResource:ref=>openRelatedResource(owner,ref)});}
  else if(view==='node-sessions'){await renderNodeSessions(generation);}
  else if(API_VIEWS[view]){await renderApiFamily(view,generation);}
  else if(view==='helm-charts'){const owner=state;$('special-content').innerHTML='<div id="helm-tools"></div>';await window.elD90Helm.renderTools($('helm-tools'),{context:owner.context,namespace:owner.namespace,namespaces:owner.namespaceNames,demo:owner.demo,invoke,isCurrent:()=>state===owner&&state.generation===generation});if(state===owner&&state.generation===generation){restoreHelmDrafts(owner);$('helm-chart-browser').open=true;}}
  else if (view === 'metrics') {
    const result = state.demo ? window.demoWorkspace.metrics('*') : await invoke('kube:metrics', { context: state.context, namespace: state.namespace, namespaces: [...state.namespaces] });
    if (generation !== state.generation) return;
    if(state.demo && state.namespaces.length && result.pods)result.pods.items=result.pods.items.filter(r=>state.namespaces.includes(r.metadata.namespace));
    $('special-content').innerHTML = `<div class="feature-description">Current CPU and memory usage from the Kubernetes Metrics API. This view shows snapshots, not historical Prometheus charts.${state.demo ? ' DEMO · sample data.' : ''}</div>${(result.errors || []).map(e => `<div class="notice">${escape(e)}</div>`).join('')}<h2 class="special-heading">Pod metrics</h2><div class="panel table-panel">${result.pods ? metricTable(result.pods.items, true) : '<div class="empty">Pod metrics unavailable. Metrics Server and read permission are required.</div>'}</div><h2 class="special-heading">Node metrics</h2><div class="panel table-panel">${result.nodes ? metricTable(result.nodes.items, false) : '<div class="empty">Node metrics unavailable. Metrics Server and read permission are required.</div>'}</div>`;
    const owner=state;const chartHost=document.createElement('div');chartHost.id='historical-metrics';$('special-content').prepend(chartHost);
    await window.elD90History.render(chartHost,{context:owner.context,namespace:owner.namespace,namespaces:[...owner.namespaces],demo:owner.demo,invoke,isCurrent:()=>state===owner && state.generation===generation,settings:owner.historySettings,onSettings:value=>{owner.historySettings=value;saveWorkspacePreferences();}});
  } else if (view === 'helm') {
    const releases = state.demo ? window.demoWorkspace.helm() : await invoke('helm:list', { context: state.context, namespace: state.namespace, namespaces: [...state.namespaces] });
    if (generation !== state.generation) return;
    const visibleReleases=state.namespaces.length?releases.filter(r=>state.namespaces.includes(r.namespace)):releases;
    $('special-content').innerHTML = '<div class="feature-description">Release versions, manifests, chart installation and upgrades. Each change keeps its explicit cluster and release namespace.</div><div id="helm-operation-history"></div><div id="helm-tools"></div><div class="panel table-panel" id="helm-table"></div>';
    const owner=state;await window.elD90Helm.renderTools($('helm-tools'),{context:owner.context,namespace:owner.namespace,namespaces:owner.namespaceNames,demo:owner.demo,invoke,isCurrent:()=>state===owner && state.generation===generation});restoreHelmDrafts(owner);
    const jobs=owner.demo?[]:await invoke('helm:operations',{context:owner.context});if(state!==owner||state.generation!==generation)return;if(jobs.length)$('helm-operation-history').innerHTML='<h2 class="special-heading">Recent operations</h2>'+jobs.slice().reverse().map(job=>`<details class="workflow-panel"><summary>${escape(job.operation)} ${escape(job.namespace)}/${escape(job.name)} · ${escape(job.state)}</summary><pre>${escape(job.output || 'Still running. The operation remains attached to this cluster.')}</pre></details>`).join('');
    renderTable('helm-table', visibleReleases.map(r => ({ kind: 'HelmRelease', apiVersion: 'helm.sh/v3', metadata: { name: r.name, namespace: r.namespace, creationTimestamp: r.updated }, spec: { chart: r.chart, appVersion: r.app_version }, status: { phase: r.status }, release: r })), 'helm');
  } else if (view === 'forwards') {
    const forwards = state.demo ? [] : await invoke('forward:list');
    if (generation !== state.generation) return;
    $('special-content').innerHTML = '<div class="feature-description">Local connections bound to 127.0.0.1. Start a forward from a pod or service detail panel. Connections remain active across resource and context changes until stopped or the app quits.</div><div class="panel table-panel">' + (forwards.length ? `<table><thead><tr><th>Resource</th><th>Context / namespace</th><th>Local address</th><th>Remote port</th><th>Status</th><th></th></tr></thead><tbody>${forwards.map(f => `<tr><td>${escape(f.name)}</td><td title="${escape(f.context)}">${escape(f.namespace)}<br><span class="subtle">${escape(f.context)}</span></td><td>127.0.0.1:${Number(f.localPort)}</td><td>${Number(f.remotePort)}</td><td><span class="pill ${f.state === 'ready' || f.state === 'running' ? 'green' : 'yellow'}">${escape(f.state)}</span><pre class="forward-output">${escape(f.output || '')}</pre></td><td><button class="button secondary stop-forward" data-forward-id="${escape(f.id)}">Stop</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No active port forwards.</div>') + '</div>';
    document.querySelectorAll('.stop-forward').forEach(button => button.onclick = async () => { try { button.disabled = true; await invoke('forward:stop', { id: button.dataset.forwardId }); await refresh(); } catch (e) { error(e); } });
  }
  if(generation!==state.generation)return;
  if (!state.demo) { notice(); connection(state.namespaceError || state.listWarnings?.length ? 'Connected · partial data' : 'Connected', true); }
}
function addResourceActions(object, kind) {
  if (object.release) {
    $('detail-summary').innerHTML = `<dl>${[['Release', object.metadata.name], ['Chart', object.release.chart], ['Application version', object.release.app_version], ['Revision', object.release.revision], ['Status', object.release.status], ['Updated', object.release.updated]].map(([k, v]) => `<dt>${escape(k)}</dt><dd>${escape(v || '—')}</dd>`).join('')}</dl><p>Open YAML to inspect the rendered release manifest. Use the controls below to preview an upgrade or manage release history.</p><div id="helm-release-tools"></div>`;
    const owner=state,generation=state.detailGeneration;window.elD90Helm.openRelease($('helm-release-tools'),{release:object.release,context:owner.context,namespace:object.metadata.namespace,namespaces:owner.namespaceNames,demo:owner.demo,invoke,isCurrent:()=>state===owner && state.detailGeneration===generation}).then(()=>{if(state===owner)restoreHelmDrafts(owner);}).catch(e=>{if(state===owner)error(e);});
    return;
  }
  if (object.kind === 'Secret') {
    const keys = object._dataKeys || object.dataKeys || [];
    $('detail-summary').insertAdjacentHTML('beforeend', `<h3>Secret keys</h3><p>Reveal values below to decode text data. Binary values are labelled and kept as base64. Values are hidden when you leave this panel.</p>${keys.map(key => `<span class="tag">${escape(key)}</span>`).join('') || '<p>No key metadata returned.</p>'}`);
  }
  if (object.kind === 'Secret') {
    const owner=state,epoch=owner.detailGeneration,host=document.createElement('section');$('detail-summary').append(host);
    window.elD90SecretValues.attach(host,{demo:owner.demo,invoke,onEdit:edit=>stageSecretKey(owner,object,edit,epoch),input:{context:owner.context,namespace:object.metadata.namespace,name:object.metadata.name,uid:object.metadata.uid},isCurrent:()=>state===owner&&owner.detailGeneration===epoch&&owner.tab==='summary'&&!$('drawer').classList.contains('hidden')});
  }
  if(object.kind==='VerticalPodAutoscaler'){
    const recommendations=object.status?.recommendation?.containerRecommendations||[];
    $('detail-summary').insertAdjacentHTML('beforeend','<h3>Vertical autoscaling</h3><dl><dt>Scale target</dt><dd>'+escape((object.spec?.targetRef?.kind||'')+'/'+(object.spec?.targetRef?.name||'—'))+'</dd><dt>Update mode</dt><dd>'+escape(object.spec?.updatePolicy?.updateMode||'Not specified')+'</dd></dl><h3>Container recommendations</h3>'+recommendations.map(c=>'<h4>'+escape(c.containerName)+'</h4><dl>'+['target','lowerBound','upperBound','uncappedTarget'].filter(key=>c[key]).map(key=>'<dt>'+escape(key)+'</dt><dd>'+escape(Object.entries(c[key]).map(([k,v])=>k+': '+v).join(', '))+'</dd>').join('')+'</dl>').join('')+(!recommendations.length?'<p>No recommendations reported by the VPA controller yet.</p>':''));
  }
  paintConditions(object);
  if (['deployments', 'statefulsets', 'daemonsets', 'replicasets', 'replicationcontrollers'].includes(kind)) {
    const scale = kind !== 'daemonsets' ? `<label>Replicas<input id="scale-replicas" type="number" min="0" max="10000" value="${Number(object.spec?.replicas ?? 1)}" aria-label="Desired replicas"></label><button id="scale-resource" class="button secondary">Scale workload</button>` : '';
    $('detail-summary').insertAdjacentHTML('beforeend', `<h3>Workload actions</h3><div class="workload-actions">${scale}${['deployments', 'statefulsets', 'daemonsets'].includes(kind) ? '<button id="restart-resource" class="button secondary">Restart rollout</button>' : ''}</div><pre id="action-result" role="status"></pre>`);
    if ($('scale-resource')) $('scale-resource').onclick = () => workloadAction('scale');
    if ($('restart-resource')) $('restart-resource').onclick = () => workloadAction('restart');
  }
}
function paintRestartProgress() {
  const panel = $('restart-progress');
  panel.replaceChildren();
  for (const [key, entry] of state.restartProgress || []) {
    if (!entry.failed) continue;
    const row = document.createElement('div');
    row.className = 'notice';
    const message = document.createElement('span');
    message.setAttribute('role', 'alert');
    message.textContent = key + ' · ' + entry.message;
    const close = document.createElement('button');
    close.className = 'text-button';
    close.textContent = 'Dismiss';
    close.onclick = () => {
      state.restartProgress.delete(key);
      paintRestartProgress();
    };
    row.append(message, close);
    panel.append(row);
  }
}

async function followDeploymentRestart(owner, target) {
  const entries = owner.restartProgress ??= new Map();
  const key = target.namespace + '/' + target.name;
  const entry = {message: 'Restart requested. Waiting for rollout status…'};
  entries.set(key, entry);
  const current = () => entries.get(key) === entry && owner.context === target.context &&
    clusterWorkspaces.get(workspaceKey(target.context, false)) === owner;
  const show = () => {
    if (state !== owner) return;
    paintRestartProgress();
    if (owner.selectedKind === 'deployments' && owner.selected?.metadata?.name === target.name &&
        owner.selected.metadata.namespace === target.namespace && $('action-result'))
      $('action-result').textContent = entry.message;
  };
  show();
  while (current()) {
    try {
      const status = await invoke('resource:rollout-status', target);
      if (!current()) return;
      entry.message = status.trim();
      if (!entry.message.startsWith('Waiting for ')) {
        entries.delete(key);
        entry.message = '';
        show();
        return;
      }
      show();
    } catch (e) {
      if (current()) {
        entry.failed = true;
        entry.message = e.message;
        show();
      }
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
}

async function workloadAction(action) {
  const owner=state;
  if (owner.demo) { $('action-result').textContent = 'Demo mode: no workload changes are sent to a cluster.'; return; }
  if(owner.workloadPending)return;
  const generation=owner.detailGeneration,request={...detailInput(),action,...(action==='scale'?{replicas:Number($('scale-replicas').value)}:{})};owner.workloadPending=true;
  try {
    $('action-result').textContent='Waiting for confirmation…';
    const result=await invoke('kube:action',request);
    if(state===owner&&generation===owner.detailGeneration)$('action-result').textContent=result.cancelled?'Action cancelled.':result.output;
    if (!result.cancelled && action === 'restart' && request.resource === 'deployments') {
      void followDeploymentRestart(owner, request);
      return;
    }
    if(!result.cancelled&&state===owner)await refresh();
  }catch(e){if(state===owner&&generation===owner.detailGeneration)$('action-result').textContent=e.message;}
  finally{owner.workloadPending=false;}
}
function paintConditions(object) {
  $('resource-conditions')?.remove();
  const conditionRows = (object.status?.conditions || []).map(c => `<tr><td>${escape(c.type)}</td><td>${escape(c.status)}</td><td>${escape(c.reason || '')}</td><td>${escape(c.message || '')}</td></tr>`).join('');
  if (conditionRows) $('detail-summary').insertAdjacentHTML('beforeend', `<section id="resource-conditions"><h3>Conditions</h3><div class="panel table-panel"><table><thead><tr><th>Type</th><th>Status</th><th>Reason</th><th>Message</th></tr></thead><tbody>${conditionRows}</tbody></table></div></section>`);
}
function syncSelectedResource(owner,kind,items){
 const selected=owner.selected;if(!selected?.metadata?.uid||owner.selectedKind!==kind)return;
 const fresh=items.find(item=>item.metadata?.uid===selected.metadata.uid&&item.metadata?.namespace===selected.metadata.namespace);
 if(!fresh || (fresh.metadata.resourceVersion && fresh.metadata.resourceVersion === selected.metadata.resourceVersion))return;owner.selected=structuredClone(fresh);
 if(state!==owner)return;
 paintConditions(fresh);
 if(fresh.kind==='Event'){const fields=window.elD90Events.normalize(fresh);const summary=$('detail-summary').querySelector('dl');if(summary)summary.innerHTML=Object.entries(fields).map(([key,value])=>'<dt>'+escape(key)+'</dt><dd class="event-message">'+escape(value)+'</dd>').join('');}
 const status=$('detail-summary').querySelector('[data-summary-field="status"]');if(status)status.textContent=health(fresh).label;
 if($('resource-summary-core'))paintResourceSummary(fresh,kind);window.elD90ResourceData.update?.(fresh);
 const replicas=$('scale-replicas');if(replicas&&!owner.workloadPending&&document.activeElement!==replicas)replicas.value=String(fresh.spec?.replicas??1);
}

async function startForward() {
  if (state.demo) { $('forward-result').textContent = 'Demo mode: no local port is opened.'; return; }
  const generation = state.detailGeneration;
  try {
    $('start-forward').disabled = true;
    const result = await invoke('forward:start', { ...detailInput(), localPort: Number($('forward-local').value), remotePort: Number($('forward-remote').value) });
    if (generation === state.detailGeneration) $('forward-result').textContent = `Forward requested at 127.0.0.1:${result.localPort}. Open Port forwards to check readiness or stop the connection.`;
  } catch (e) { if (generation === state.detailGeneration) $('forward-result').textContent = e.message; }
  finally { $('start-forward').disabled = false; }
}

// Workspaces hold independent state and process ownership for each connected context.
const clusterWorkspaces = new Map();
const workspaceTemplate = structuredClone(state);
const workspaceKey = (context, demo=state.demo) => `${demo?'demo':'live'}:${context}`;
function freshWorkspace(context, demo=state.demo) {
  return {...structuredClone(workspaceTemplate),context,demo,forcedDemo:state.forcedDemo,demoAvailable:state.demoAvailable,contexts:state.contexts,namespaces:[],namespaceNames:[],historySettings:{},logText:'',generation:++requestEpoch,detailGeneration:++detailEpoch,streamGeneration:0};
}
function shortContext(context) {return context.split('/').at(-1);}
function storeWorkspaceUI(owner=state) {
  if(!owner.context) return;
  owner.search=$('search').value;owner.statusFilter=$('status-filter').value;owner.labelFilter=$('label-filter').value;
  owner.drawerVisible=!$('drawer').classList.contains('hidden');if(owner.drawerVisible)owner.yamlDraft=$('yaml-editor').value;owner.savedTab=owner.tab;
  owner.helmDraft=captureHelmDrafts();owner.logContainer=$('log-container').value;owner.terminalContainer=$('terminal-container').value;owner.scroll=document.querySelector('main').scrollTop;
}
function saveWorkspacePreferences() {
  if(state.demo)return;
  try {localStorage.setItem('el-d90-workspaces-v1',JSON.stringify({active:state.context,workspaces:[...clusterWorkspaces.values()].filter(w=>!w.demo).map(w=>({context:w.context,namespaces:w.namespaces,view:w.view==='connections'?'overview':w.view,historySettings:w.historySettings,search:w.search||'',statusFilter:w.statusFilter||'',labelFilter:w.labelFilter||'',extensionPage:w.extensionPage,clusterRole:w.clusterRole}))}));}catch{}
}
function renderClusterTabs() {
  renderContextPicker();
  const host=$('cluster-tabs');if(!host)return;
  host.innerHTML=[...clusterWorkspaces.values()].filter(w=>w.demo===state.demo).map(w=>`<div class="cluster-tab ${w===state?'selected':''}"><button class="cluster-tab-select" role="tab" aria-selected="${w===state}" data-context="${escape(w.context)}" title="${escape(w.context)}"><span class="dot ${w.connected?'green':'muted'}"></span>${escape(shortContext(w.context))}<small>${escape(w.connectionLabel || 'Connecting')}</small></button><button class="cluster-tab-close" data-context="${escape(w.context)}" aria-label="Disconnect ${escape(shortContext(w.context))}">×</button></div>`).join('');
  host.querySelectorAll('.cluster-tab-select').forEach(b=>b.onclick=()=>selectContext(b.dataset.context));
  host.querySelectorAll('.cluster-tab-close').forEach(b=>b.onclick=()=>disconnectWorkspace(b.dataset.context).catch(error));
}
function renderNamespaceOptions() {
  $('namespace').innerHTML='<option value="*">All namespaces</option>'+state.namespaceNames.map(ns=>`<option value="${escape(ns)}">${escape(ns)}</option>`).join('');
  if(state.namespaces.length>1){$('namespace').add(new Option(`${state.namespaces.length} namespaces`,'__multiple__'));$('namespace').value='__multiple__';}else $('namespace').value=state.namespaces[0] || '*';
  $('namespace-multi').textContent=state.namespaces.length>1?`${state.namespaces.length} namespaces ▾`:state.namespaces[0]?`${state.namespaces[0]} ▾`:'All namespaces ▾';
  $('namespace-selection').innerHTML=state.namespaces.length?state.namespaces.map(ns=>`<span class="namespace-chip">${escape(ns)}<button data-remove-namespace="${escape(ns)}" aria-label="Remove namespace ${escape(ns)}">×</button></span>`).join('')+'<button id="namespace-clear" class="button secondary">Clear all</button>':'<span>All namespaces</span>';
  $('namespace-selection').querySelectorAll('[data-remove-namespace]').forEach(b=>b.onclick=()=>setNamespaceSelection(state.namespaces.filter(ns=>ns!==b.dataset.removeNamespace)).catch(error));
  if($('namespace-clear'))$('namespace-clear').onclick=()=>setNamespaceSelection([]).catch(error);
  updatePageHeading();
}
function paintContext() {
  const contextName = state.context.replace(/\bnon[-_. ]+prod(?:uction)?\b/gi, '');
  const production = !state.demo && /(?:^|[^a-z0-9])(?:prod|production|prd)(?:$|[^a-z0-9])/i.test(contextName);
  $('production-flag').hidden = !production;
  document.body.classList.toggle('production-context', production);
  $('breadcrumb-context').textContent = state.context || 'No cluster selected';
  $('breadcrumb-context').title = state.context;
  if (state.view === 'overview') beginOverview();
}
function paintWorkspace() {paintRestartProgress();window.elD90SecretValues.clear();window.elD90ResourceData.clear();
  $('special-content').innerHTML='';$('detail-summary').innerHTML='';$('yaml-editor').value='';$('logs-output').textContent='';
  sessionUI?.setContext();$('context').value=state.context;paintContext();renderClusterTabs();renderNamespaceOptions();
  $('page-title').innerHTML=`${escape(titles[state.view]||state.view)}<span class="heading-dot">.</span>`;
  updatePageHeading();
  document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===state.view));
  $('search').value=state.search || '';$('status-filter').value=state.statusFilter||'';$('label-filter').value=state.labelFilter||'';workspaceUI?.onState();detailLogViewer?.reset('');hidden('drawer',true);hidden('busy',true);
  hidden('namespace-warning',state.view==='cluster'||!state.namespaceError);$('namespace-warning').textContent=state.namespaceError;hidden('namespace-manual',state.view==='cluster'||!state.namespaceError);
  renderDiscoveryWarning();
  renderDiscovery();$('resource-type').value=state.dynamicResource;updateResourceInfo();
  if(state.connectionLabel)$('connection').innerHTML=`<span class="dot ${state.connected?'green':'muted'}"></span>${escape(state.connectionLabel)}`;
  document.querySelectorAll('.workspace-terminal').forEach(el=>el.classList.toggle('hidden',el!==state.terminalHost));requestAnimationFrame(()=>state.fitAddon?.fit());
  document.querySelector('main').scrollTop=state.scroll || 0;
}
async function selectContext(context) {
  ++workspaceIntent;
  if(state.context===context && state.initialized){if(state.view==='connections')await navigate('overview');return;}
  if(state.context!==context){workspaceUI?.cancel();window.elD90History.stopContext(state.context);if(state.readRequestId&&state.context)invoke('read:cancel',{context:state.context,requestId:state.readRequestId}).catch(()=>{});}
  storeWorkspaceUI();if(state.context)clusterWorkspaces.set(workspaceKey(state.context),state);
  const demo=state.demo,key=workspaceKey(context,demo),known=clusterWorkspaces.get(key);state=known || freshWorkspace(context,demo);if(state.view==='connections')state.view='overview';
  state.generation=++requestEpoch;state.detailGeneration=++detailEpoch;
  if(context)clusterWorkspaces.set(key,state);paintWorkspace();notice();
  if(!context){hidden('welcome',false);hidden('overview',true);hidden('resource-view',true);hidden('special-view',true);return;}
  const owner=state;
  if(!known || !known.initialized){await initializeContext(context);if(state!==owner)return;renderNamespaceOptions();}
  else {
    await refresh();if(state!==owner)return;
    if(owner.drawerVisible && owner.isCreating){await createResource(true);}else if(owner.drawerVisible && owner.selected){await openDetail(owner.selected,owner.selectedKind,true);if(state!==owner)return;$('log-container').value=owner.logContainer||$('log-container').value;$('terminal-container').value=owner.terminalContainer||$('terminal-container').value;}
  }
  if(state===owner){saveWorkspacePreferences();renderClusterTabs();sessionUI?.setContext();}
}
async function disconnectWorkspace(context) {
  const key=workspaceKey(context),owner=clusterWorkspaces.get(key);if(!owner)return;
  if(owner===state)storeWorkspaceUI(owner);
  if(owner.drawerVisible && owner.yamlDraft && !window.confirm(`Disconnect ${shortContext(context)}? Unsaved editor changes and active pod sessions will be closed.`))return;
  if(!owner.demo)await invoke('workspace:close',{context});await sessionUI?.closeContext(context);
  owner.resizeObserver?.disconnect();owner.terminalFind?.dispose();owner.terminalInstance?.dispose();owner.terminalHost?.remove();clusterWorkspaces.delete(key);
  if(owner===state){state=freshWorkspace('',owner.demo);const next=[...clusterWorkspaces.values()].find(w=>w.demo===state.demo);if(next)await selectContext(next.context);else{paintWorkspace();hidden('drawer',true);hidden('welcome',false);hidden('overview',true);hidden('resource-view',true);hidden('special-view',true);connection('Disconnected');}}
  renderClusterTabs();saveWorkspacePreferences();
}
async function setNamespaceSelection(values,keepOpen=false) {
  if(values.includes('__multiple__'))return;
  // Retire both final responses and streamed pages before awaiting drawer cleanup.
  const owner = state;
  const generation = owner.generation = ++requestEpoch;
  const requestId = owner.readRequestId;
  owner.readRequestId = null;
  if (requestId) invoke('read:cancel', {context:owner.context, requestId}).catch(() => {});
  owner.loading = Boolean(owner.context);
  state.namespaces=[...new Set(values)].filter(v=>v!=='*');state.namespace=state.namespaces.length===1?state.namespaces[0]:'*';state.namespaceNames=[...new Set([...state.namespaceNames,...state.namespaces])];
  renderNamespaceOptions();
  if(!keepOpen){hidden('namespace-popover',true);$('namespace-multi').setAttribute('aria-expanded','false');}
  await closeDrawer();
  if (state !== owner || owner.generation !== generation) return;
  saveWorkspacePreferences();
  await refresh();
}
function openNamespacePicker() {
  closeContextPicker();
  const opening=$('namespace-popover').classList.contains('hidden');
  const selected=new Set(state.namespaces);$('namespace-options').innerHTML=state.namespaceNames.map(ns=>`<label><input type="checkbox" value="${escape(ns)}" ${selected.has(ns)?'checked':''}>${escape(ns)}</label>`).join('');
  $('namespace-wildcard').checked=state.namespaces.length===0;
  $('namespace-options').querySelectorAll('input').forEach(input=>input.onchange=()=>{$('namespace-wildcard').checked=![...$('namespace-options').querySelectorAll('input:checked')].length;setNamespaceSelection([...$('namespace-options').querySelectorAll('input:checked')].map(i=>i.value),true).catch(error);});
  const rect=$('namespace-multi').getBoundingClientRect();$('namespace-popover').dataset.anchorTop=rect.top;$('namespace-popover').dataset.anchorLeft=rect.left;$('namespace-popover').style.top=`${rect.bottom+7}px`;$('namespace-popover').style.left=`${Math.max(8,Math.min(rect.right-325,window.innerWidth-335))}px`;$('namespace-options').style.maxHeight=`${Math.max(100,window.innerHeight-rect.bottom-200)}px`;
  hidden('namespace-popover',!opening);$('namespace-multi').setAttribute('aria-expanded',String(opening));if(opening)$('namespace-search').focus();
}
$('namespace-multi').onclick=openNamespacePicker;
$('namespace-wildcard').onchange=()=>{$('namespace-wildcard').checked=true;$('namespace-options').querySelectorAll('input').forEach(input=>input.checked=false);setNamespaceSelection([],true).catch(error);};
document.addEventListener('click',event=>{if(!$('namespace-popover').classList.contains('hidden')&&!$('namespace-popover').contains(event.target)&&!$('namespace-multi').contains(event.target)){hidden('namespace-popover',true);$('namespace-multi').setAttribute('aria-expanded','false');}});
$('namespace-all').onclick=()=>setNamespaceSelection([]);

$('namespace-search').oninput=()=>{const q=$('namespace-search').value.toLowerCase();$('namespace-options').querySelectorAll('label').forEach(l=>l.hidden=!l.textContent.toLowerCase().includes(q));};
async function restoreWorkspacePreferences() {
  let prefs;try{prefs=JSON.parse(localStorage.getItem('el-d90-workspaces-v1')||'null');}catch{return;}
  if(!Array.isArray(prefs?.workspaces))return;
  const contexts=state.contexts,valid=prefs.workspaces.slice(0,16).filter(pref=>contexts.some(c=>c.name===pref.context));
  for(const pref of valid){
    const owner=freshWorkspace(pref.context,false);
    if(Array.isArray(pref.namespaces))owner.namespaces=[...new Set(pref.namespaces.filter(n=>typeof n==='string'&&/^[a-z0-9][a-z0-9-]{0,62}$/.test(n)))];
    owner.namespace=owner.namespaces.length===1?owner.namespaces[0]:'*';owner.namespaceNames=[...owner.namespaces];
    if(['all','worker','control-plane'].includes(pref.clusterRole))owner.clusterRole=pref.clusterRole;
    if(pref.historySettings&&typeof pref.historySettings==='object')owner.historySettings=pref.historySettings;
    if(Object.hasOwn(titles,pref.view)&&pref.view!=='connections')owner.view=pref.view;if(pref.extensionPage&&typeof pref.extensionPage.id==='string'&&typeof pref.extensionPage.extensionId==='string')owner.extensionPage=pref.extensionPage;owner.search=typeof pref.search==='string'?pref.search.slice(0,500):'';owner.statusFilter=typeof pref.statusFilter==='string'?pref.statusFilter:'';owner.labelFilter=typeof pref.labelFilter==='string'?pref.labelFilter.slice(0,500):'';owner.connectionLabel='Ready';
    clusterWorkspaces.set(workspaceKey(pref.context,false),owner);
  }
  const active=valid.find(pref=>pref.context===prefs.active)||valid[0];if(active)await selectContext(active.context);

}
setInterval(async()=>{
  await Promise.allSettled([...clusterWorkspaces.values()].filter(w=>!w.demo && w.context).map(async owner=>{
    if(owner.healthPending)return;owner.healthPending=true;
    try{await invoke('kube:health',{context:owner.context});owner.connected=true;owner.connectionLabel='Connected';}catch(e){owner.connected=false;owner.connectionLabel='Unavailable';owner.healthError=e.message;}finally{owner.healthPending=false;renderClusterTabs();}
  }));
},30000);

function resourceRowMenu(kind, object) {
  if (kind === 'helm') {
    return [['manifest', 'View manifest'], ['helm-upgrade-form', 'Upgrade'], ['helm-load-history', 'History / Rollback'], ['helm-uninstall', 'Uninstall']];
  }
  if (kind === 'events') return [['details', 'View details'], ['manifest', 'View YAML']];
  const actions = [...(workloadRowActions.get(kind) || [])];
  if (kind === 'jobs' || kind === 'cronjobs') {
    actions.push(object.spec?.suspend ? ['resume', 'Resume'] : ['suspend', 'Suspend']);
  }
  if (kind === 'pods' || kind === 'services') actions.push(['forward', 'Port forward']);
  if (kind === 'configmaps') actions.push(['configmap-edit-data', object.immutable ? 'View data' : 'Edit data']);
  if (kind === 'secrets') actions.push(['secret-values', 'View keys / values']);
  if (kind === 'nodes') actions.push(
    ['node-shell', 'Shell'], ['node-access', 'SSH / Debug'],
    object.spec?.unschedulable ? ['uncordon', 'Uncordon'] : ['cordon', 'Cordon'],
    ['resource-confirm-name', 'Drain']
  );
  if (kind === 'customresourcedefinitions' && state.catalogue.some(entry => entry.key === object.metadata.name)) {
    actions.push(['browse-resources', 'Browse resources']);
  }
  return [...actions, ['describe-resource', 'Describe'], ['edit', 'Edit'], ['delete', 'Delete']];
}
async function resourceRowAction(kind, object, action) {
  const owner = state;
  const {name, namespace, uid} = object.metadata;
  const target = {context: owner.context, resource: kind, namespace, name};
  try {
    if (action === 'browse-resources') {
      await browseCustomResource(name);
      return;
    }
    const detailTab = {
      edit: 'yaml', manifest: 'yaml', forward: 'forward',
      'node-shell': 'terminal', 'node-access': 'node-access', details: 'summary'
    }[action] || (owner.demo && action === 'logs' && ['pods', 'deployments'].includes(kind) ? 'logs' : null);
    const detailControl = {
      scale: 'scale-replicas', 'describe-resource': 'describe-resource',
      'configmap-edit-data': object.immutable ? 'configmap-data' : 'configmap-edit-data',
      'secret-values': 'secret-reveal', 'resource-confirm-name': 'resource-confirm-name',
      'helm-upgrade-form': 'helm-upgrade-form', 'helm-load-history': 'helm-load-history',
      'helm-uninstall': 'helm-uninstall'
    }[action];
    if (detailTab || detailControl) {
      await openDetail(object, kind);
      if (state !== owner || state.selectedKind !== kind || state.selected?.metadata.name !== name ||
          state.selected.metadata.namespace !== namespace || state.selected.metadata.uid !== uid) return;
      if (detailTab && detailTab !== 'summary') await tab(detailTab);
      const control = detailControl && $(detailControl);
      if (control) {
        control.scrollIntoView({block: 'nearest'});
        control.focus();
        if (action === 'scale') control.select();
        if (['describe-resource', 'configmap-edit-data', 'helm-load-history', 'helm-uninstall'].includes(action)) control.click();
      }
      return;
    }
    if (owner.demo) {
      notice('Demo mode: no resources are changed.', true);
      return;
    }
    if (action === 'logs' || action === 'shell' || action === 'attach') {
      const containers = object.spec?.containers || [];
      const preferred = object.metadata.annotations?.['kubectl.kubernetes.io/default-container'];
      const container = containers.find(item => item.name === preferred)?.name || containers[0]?.name;
      if (action === 'logs') {
        if (kind === 'pods' && podLogContainers(object).length > 1) {
          await openDetail(object, kind);
          if (state === owner && state.selected?.metadata.uid === object.metadata.uid) await tab('logs');
          return;
        }
        await sessionUI.openLogs({...target, container: kind === 'pods' ? container : kind === 'deployments' ? '*' : undefined});
      } else {
        await sessionUI.openTerminal({...target, container, attach: action === 'attach'});
      }
      if (state === owner) sessionUI.show();
      return;
    }
    const channel = action === 'restart' ? 'kube:action' : 'resource:action';
    const result = await invoke(channel, {...target, action});
    if (result.cancelled) return;
    if (action === 'restart' && kind === 'deployments') {
      void followDeploymentRestart(owner, target);
      return;
    }
    if (state !== owner) return;
    await refresh();
    if (state === owner) notice(result.output, true);
  } catch (e) {
    if (state === owner) error(e);
  }
}

function addManagementActions(object,kind) {
  const node=kind==='nodes',cron=kind==='cronjobs';
  $('detail-summary').insertAdjacentHTML('beforeend',`<h3>Resource management</h3><div class="workload-actions"><button id="describe-resource" class="button secondary">Describe</button>${['deployments','statefulsets','daemonsets'].includes(kind)?'<button id="rollout-status" class="button secondary">Rollout status</button>':''}${node?'<button class="button secondary node-action" data-action="cordon">Cordon</button><button class="button secondary node-action" data-action="uncordon">Uncordon</button>':''}${cron?`<button class="button secondary node-action" data-action="${object.spec?.suspend?'resume':'suspend'}">${object.spec?.suspend?'Resume schedule':'Suspend schedule'}</button>`:''}</div><div class="danger-heading">Destructive actions</div><div class="workload-actions">${node?'<button class="danger-button node-action" data-action="drain">Drain node</button>':''}<button id="delete-resource" class="danger-button">Delete resource</button></div>${node?`<label class="confirm-name-label">For node drain, type the exact node name<input id="resource-confirm-name" aria-label="Confirm resource name" placeholder="${escape(object.metadata.name)}"></label>`:''}<pre id="resource-management-output" class="console management-output" role="status"></pre>`);
  const owner=state,epoch=state.detailGeneration,target={context:owner.context,namespace:object.metadata.namespace || '*',resource:kind,name:object.metadata.name};
  const display=text=>{if(state===owner && state.detailGeneration===epoch)$('resource-management-output').textContent=text;};
  async function read(channel) {if(owner.demo)return display('Demo resource details · no cluster request.');try{display(await invoke(channel,target));}catch(e){display(e.message);}}
  async function mutate(action) {
    const confirmName=$('resource-confirm-name')?.value;
    if(action==='drain'&&confirmName!==target.name)return display('Type the exact resource name before continuing.');
    if(owner.demo)return display('Demo mode: no resources are changed.');
    try{display('Waiting for confirmation…');const result=await invoke('resource:action',{...target,action,confirmName});display(result.cancelled?'Action cancelled.':result.output);if(!result.cancelled && state===owner)await refresh();}catch(e){display(e.message);}
  }
  $('describe-resource').onclick=()=>read('resource:describe');if($('rollout-status'))$('rollout-status').onclick=()=>read('resource:rollout-status');
  $('delete-resource').onclick=()=>mutate('delete');document.querySelectorAll('.node-action').forEach(b=>b.onclick=()=>mutate(b.dataset.action));
}

function captureHelmDrafts() {
  return [...document.querySelectorAll('#helm-tools input,#helm-tools textarea,#helm-release-tools input,#helm-release-tools textarea')].filter(el=>el.id).map(el=>({id:el.id,value:el.value,checked:el.checked}));
}
function restoreHelmDrafts(owner) {
  for(const saved of owner.helmDraft || []){const el=document.getElementById(saved.id);if(el && !el.readOnly){el.value=saved.value;if(el.type==='checkbox')el.checked=saved.checked;el.dispatchEvent(new Event('input'));}}
}

const editorTools=window.elD90Productivity.attachEditor({editor:$('yaml-editor'),toolbar:document.querySelector('#detail-yaml .editor-toolbar'),invoke,context:()=>state.context,resource:()=>state.selectedKind,original:()=>state.originalYaml || '',demo:()=>state.demo});
function editorState(){return{context:state.context,resource:state.selectedKind,name:state.selected?.metadata.name,namespace:state.selected?.metadata.namespace,isCreating:state.isCreating,key:JSON.stringify([state.demo,state.context,state.selectedKind,state.selected?.metadata.namespace,state.selected?.metadata.uid||state.selected?.metadata.name,state.isCreating]),original:state.originalYaml||'',demo:state.demo};}
richEditor=window.elD90RichEditor.create({textarea:$('yaml-editor'),invoke,getState:editorState,monacoPath:'../assets/monaco/vs'});
resourceForms=window.elD90ResourceForms.attach({textarea:$('yaml-editor'),invoke,getState:editorState});
window.elD90TextFind.attach($('yaml-editor')).embed();
const yamlToolsPanel = $('yaml-tools-panel');
yamlToolsPanel.append(...$('detail-yaml').querySelectorAll('.editor-tools, .text-find-launch, .rich-editor-tools, .guided-resource-form'));
$('yaml-tools-toggle').onclick = event => {
  yamlToolsPanel.hidden = !yamlToolsPanel.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!yamlToolsPanel.hidden));
};

async function openRelatedResource(owner,reference){
  if(state!==owner||reference.context&&reference.context!==owner.context)return;const expectedGeneration=owner.generation;
  try{const rows=owner.demo?window.demoWorkspace.list(reference.resource,'*').items:(await invoke('kube:list',{context:owner.context,namespace:reference.namespace || '*',resource:reference.resource})).items;if(state!==owner||owner.generation!==expectedGeneration)return;let object=rows.find(r=>r.metadata.name===reference.name&&(!reference.namespace||r.metadata.namespace===reference.namespace)&&(!reference.uid||r.metadata.uid===reference.uid));if(!object&&owner.demo)object={apiVersion:'v1',kind:reference.resourceKind || reference.resource,metadata:{name:reference.name,namespace:reference.namespace,labels:{demo:'generated'}},spec:{},status:{}};if(!object)throw new Error('The related resource no longer exists or is not visible to this context.');await openDetail(object,reference.resource);}catch(e){if(state===owner)error(e);}
}
async function renderApiFamily(view,generation){
  const owner=state,definition=API_VIEWS[view],available=definition.resources.filter(key=>owner.catalogue.some(r=>r.key===key));
  $('special-content').innerHTML=`<p class="feature-description">Dedicated declared references and conditions for ${escape(definition.title)} resources.</p><label class="namespace-label">Resource type<select id="api-family-type" aria-label="API relationship type">${available.map(key=>`<option value="${escape(key)}">${escape(key)}</option>`).join('')}</select></label><div id="api-family-content"></div>`;
  if(!available.length){$('api-family-content').innerHTML='<div class="empty">This API family is not advertised by the selected cluster, or discovery is restricted.</div>';return;}
  const paint=()=>window.elD90Topology.renderApi($('api-family-content'),{context:owner.context,namespace:owner.namespace,namespaces:[...owner.namespaces],resource:$('api-family-type').value,demo:owner.demo,invoke,isCurrent:()=>state===owner&&state.generation===generation,onOpenResource:ref=>openRelatedResource(owner,ref)});$('api-family-type').onchange=paint;await paint();
}
async function acceptNodeSession(owner,node,result,epoch){
  if(state!==owner||owner.detailGeneration!==epoch){await invoke('stream:stop',{id:result.id});return;}
  owner.terminal=result.id;owner.nodeSession={...result,node};owner.terminalBuffer='';owner.selected=node;owner.selectedKind='nodes';owner.savedTab='terminal';owner.drawerVisible=true;
  owner.terminalInstance?.clear();
  if(state===owner&&state.detailGeneration===epoch){document.querySelector('[data-tab="terminal"]').disabled=false;await tab('terminal');owner.fitAddon?.fit();owner.terminalInstance?.focus();}
}
async function renderNodeSessions(generation){
  const owner=state,result=owner.demo?{pending:[],ssh:[],debug:[],warnings:[]}:await invoke('node:sessions',{context:owner.context});if(state!==owner||generation!==state.generation)return;
  $('special-content').innerHTML='<p class="feature-description">Start SSH or a Kubernetes debug shell from Nodes → select a node → Node access. SSH uses your existing configuration. Debug Pods have exact ownership and UID cleanup.</p>'+result.warnings.map(w=>`<div class="notice">${escape(w)}</div>`).join('')+result.pending.map(p=>`<div class="workflow-panel">Creating debug session on ${escape(p.nodeName)} in ${escape(p.namespace)}…</div>`).join('')+result.ssh.map(s=>`<div class="workflow-panel"><b>SSH · ${escape(s.nodeName)}</b><p>${escape(s.host)}</p><button class="button secondary node-terminal-open">Open terminal</button><button class="button secondary node-session-stop" data-id="${escape(s.id)}">Disconnect SSH</button></div>`).join('')+result.debug.map(s=>`<div class="workflow-panel"><b>Node debug · ${escape(s.nodeName)}</b><p>${escape(s.namespace)}/${escape(s.podName)}</p>${s.cleanupError?`<div class="notice">Cleanup failed: ${escape(s.cleanupError)}</div>`:''}${owner.terminal&&owner.nodeSession?.podName===s.podName?'<button class="button secondary node-terminal-open">Open terminal</button>':''}<button class="danger-button debug-session-cleanup" data-token="${escape(s.sessionToken)}">Disconnect and clean up Pod</button></div>`).join('')+(!result.pending.length&&!result.ssh.length&&!result.debug.length?'<div class="empty">No node sessions for this cluster.</div>':'');
  document.querySelectorAll('.node-terminal-open').forEach(b=>b.onclick=async()=>{if(owner.nodeSession?.node){await openDetail(owner.nodeSession.node,'nodes',true);document.querySelector('[data-tab="terminal"]').disabled=false;await tab('terminal',true);}});
  document.querySelectorAll('.node-session-stop').forEach(b=>b.onclick=async()=>{try{await invoke('stream:stop',{id:b.dataset.id});if(owner.terminal===b.dataset.id)owner.terminal=null;if(state===owner)await refresh();}catch(e){error(e);}});
  document.querySelectorAll('.debug-session-cleanup').forEach(b=>b.onclick=async()=>{try{b.disabled=true;const response=await invoke('node:debug-cleanup',{context:owner.context,sessionToken:b.dataset.token});if(response.error)throw new Error(response.error);if(state===owner)await refresh();}catch(e){error(e);}finally{b.disabled=false;}});
}
window.eld90?.onNodeCleanup(value=>{const owner=clusterWorkspaces.get(workspaceKey(value.context,false));if(owner)owner.nodeCleanupWarning=value.error;if(state.context===value.context)notice(`Node-debug cleanup needs attention: ${value.podName}\n${value.error}\nOpen Node sessions to retry.`);});
// Navigation sections are native disclosure controls, persisted independently of cluster state.
function initializeSidebarGroups(){
 let saved={};try{saved=JSON.parse(localStorage.getItem('el-d90-sidebar-groups-v1')||'{}')||{};}catch{}
 const persist=(key,open)=>{saved[key]=open;try{localStorage.setItem('el-d90-sidebar-groups-v1',JSON.stringify(saved));}catch{}};
 const headings=[...$('navigation').querySelectorAll(':scope > .nav-group')];
 for(const heading of headings){const key=heading.textContent.trim(),group=document.createElement('details'),summary=document.createElement('summary');group.className='sidebar-group';group.dataset.group=key;group.open=saved[key]!==false;summary.textContent=key;group.append(summary);heading.before(group);let next=heading.nextElementSibling;heading.remove();while(next&&!next.classList.contains('nav-group')){const following=next.nextElementSibling;group.append(next);next=following;}group.addEventListener('toggle',()=>persist(key,group.open));}
 for(const group of $('navigation').querySelectorAll(':scope > details.sidebar-group')){const key=group.dataset.group;group.open=saved[key]===true||(!Object.hasOwn(saved,key)&&key==='WORKLOADS');group.addEventListener('toggle',()=>persist(key,group.open));}
 const custom=$('custom-resource-groups');custom.addEventListener('toggle',event=>{const group=event.target;if(group.matches('details[data-group]'))persist(group.dataset.group,group.open);},true);
 window.elD90Sidebar={restore:()=>{let prefs={};try{prefs=JSON.parse(localStorage.getItem('el-d90-sidebar-groups-v1')||'{}')||{};}catch{}custom.querySelectorAll('details[data-group]').forEach(group=>group.open=prefs[group.dataset.group]===true);}};
}
initializeSidebarGroups();
function openCommandPalette(){
 $('command-query').value='';paintCommandPalette();$('command-palette').showModal();$('command-query').focus();
}
function paintCommandPalette(){
 const q=$('command-query').value.toLowerCase(),items=[...Object.entries(titles).map(([view,label])=>({label:'View · '+label,run:()=>navigate(view)})),...state.contexts.map(c=>({label:'Cluster · '+shortContext(c.name),run:()=>selectContext(c.name)}))].filter(i=>i.label.toLowerCase().includes(q));$('command-results').innerHTML=items.slice(0,40).map((item,index)=>`<button type="button" data-index="${index}">${escape(item.label)}</button>`).join('');$('command-results').querySelectorAll('button').forEach(b=>b.onclick=()=>{$('command-palette').close();items[Number(b.dataset.index)].run();});
}
$('command-query').oninput=paintCommandPalette;
$('command-query').onkeydown=event=>{if(event.key==='Enter'){$('command-results').querySelector('button')?.click();}};

function refreshWouldInterrupt() {
  const focused = document.activeElement;
  return document.hidden || Boolean(document.querySelector('dialog[open]')) ||
    Boolean(focused?.closest('.table-toolbar, .resource-filters, #resource-table, #overview-table') &&
      !focused.matches('.sort-column'));
}

function liveScopes() {
  const scopes = new Map();
  if (!state.context || !state.initialized || state.demo || document.hidden) return scopes;
  const add = (resource, namespaces) => {
    const input = {context:state.context, resource, namespaces};
    scopes.set(JSON.stringify(input), input);
  };
  const listKind = !SPECIAL_VIEWS.includes(state.view) && state.view !== 'overview' && activeResource();
  if (state.view === 'overview') {
    for (const kind of overviewKinds) add(kind, overviewNamespaces(kind));
  }
  if (listKind) add(listKind, state.namespaces);
  if (state.selectedKind === 'deployments' && state.selected?.metadata.namespace && listKind !== 'replicasets')
    add('replicasets', [state.selected.metadata.namespace]);
  if (state.selected?.metadata?.uid && state.selectedKind !== listKind && state.selectedKind !== 'helm') {
    const namespace = state.selected.metadata.namespace;
    add(state.selectedKind, namespace ? [namespace] : []);
  }
  return scopes;
}

function applyLiveResources(input, items) {
  if (input.resource === 'replicasets' && state.selectedKind === 'deployments')
    $('owned-replicasets')?.updateList(items);
  const selected = state.selected?.metadata;
  const coversSelection = !selected?.namespace || !input.namespaces.length || input.namespaces.includes('*') || input.namespaces.includes(selected.namespace);
  if (state.selectedKind === input.resource && selected?.uid && coversSelection) {
    if (items.some(item => item.metadata.uid === selected.uid)) {
      syncSelectedResource(state, input.resource, items);
    } else {
      const name = state.selected.metadata.name;
      void closeDrawer();
      notice(name + ' is no longer present in this scope.', true);
    }
  }
  if (state.view === 'overview') {
    const index = overviewKinds.indexOf(input.resource);
    const results = state.overviewResults;
    if (index < 0 || !results || JSON.stringify(input.namespaces) !== JSON.stringify(overviewNamespaces(input.resource))) return;
    const previous = results[index].value?.items || [];
    const next = input.resource === 'pods' ? preserveRowOrder(previous, items) : items;
    if (results[index].status === 'fulfilled' && JSON.stringify(previous) === JSON.stringify(next)) return;
    results[index] = {status:'fulfilled', updated:Date.now(), value:{items:next}};
    renderOverview(results, true);
    return;
  }
  if (activeResource() !== input.resource || SPECIAL_VIEWS.includes(state.view)) return;
  const previous = new Map(state.items.map(item => [item.metadata.uid, item]));
  const updated = preserveRowOrder(state.items, items).map(item => {
    const metrics = previous.get(item.metadata.uid)?._elD90Usage;
    return metrics ? {...item, _elD90Usage:metrics} : item;
  });
  if (JSON.stringify(updated) === JSON.stringify(state.items)) return;
  state.items = updated;
  filterTable({preserveScroll:true});
}

function paintLiveIndicator(lanes) {
  const control = $('live-indicator');
  hidden('live-indicator', !lanes.length);
  if (!lanes.length) { control.open = false; return; }
  const watching = lanes.filter(lane => lane.state === 'watching').length;
  let label = 'Connecting';
  if (watching === lanes.length) label = 'Live';
  else if (watching) label = 'Partially live';
  else if (lanes.every(lane => ['paused','stopped'].includes(lane.state))) label = 'Refresh only';
  else if (lanes.some(lane => ['retrying','reconnecting'].includes(lane.state))) label = 'Reconnecting';
  const detail = lanes.map(lane => {
    const scope = lane.namespace === '*' ? 'All namespaces' : lane.namespace || 'Cluster';
    return lane.resource + ' · ' + scope + ' · ' + lane.state + (lane.error ? ' — ' + lane.error : '');
  }).join('\n');
  if ($('live-label').textContent !== label) $('live-label').textContent = label;
  if ($('live-scopes').textContent !== detail) $('live-scopes').textContent = detail;
}
if (window.eld90?.onWatch) {
  const live = createResourceLive(window.eld90, liveScopes,
    () => !state.loading && !document.hidden && !document.querySelector('dialog[open]'), applyLiveResources, paintLiveIndicator);
  const timer = setInterval(live.reconcile, 400);
  window.addEventListener('beforeunload', () => { clearInterval(timer); live.dispose(); }, {once:true});
}

const backgroundRefreshInterval = 15000;
setInterval(() => {
  if (!state.context || state.demo || !state.initialized || state.loading || document.hidden) return;
  if (SPECIAL_VIEWS.includes(state.view) || !activeResource()) return;
  if (activeResource() === 'verticalpodautoscalers.autoscaling.k8s.io' &&
      !state.catalogue.some(resource => resource.key === activeResource())) return;
  if (refreshWouldInterrupt()) return;
  refresh({background: true});
}, backgroundRefreshInterval);

function setupCreateControls(restoring){
 const types=window.elD90Create.catalogue(state.catalogue);$('create-kind').innerHTML=types.map((r,i)=>`<option value="${i}">${escape(r.kind)} · ${escape(r.apiVersion)}${r.namespaced?'':' · cluster'}</option>`).join('');const chosen=types.findIndex(r=>r.kind==='ConfigMap');$('create-kind').value=String(chosen<0?0:chosen);
 const namespaces=[...new Set(['default',...state.namespaceNames])];$('create-namespace').innerHTML='<option value="">From YAML (each document defines its namespace)</option>'+namespaces.map(n=>`<option value="${escape(n)}">${escape(n)}</option>`).join('');$('create-namespace').value=state.namespaces.length===1?state.namespaces[0]:'';
 $('create-name').value='example';
 $('create-kind').onchange=()=>{const r=types[Number($('create-kind').value)];$('create-namespace').disabled=!r?.namespaced;};
 $('create-template').onclick=()=>{try{if($('yaml-editor').value.trim()&&!confirm('Replace the current editor contents with starter YAML?'))return;const r=types[Number($('create-kind').value)];$('yaml-editor').value=window.elD90Create.template(r,$('create-name').value.trim(),$('create-namespace').value||'default');$('yaml-result').textContent='Starter generated. Review and complete the YAML, then Validate.';editorTools?.clear();}catch(e){$('yaml-result').textContent=e.message;}};
 $('import-yaml').onclick=async()=>{try{if($('yaml-editor').value.trim()&&!confirm('Replace the current editor contents with a YAML file?'))return;const result=await invoke('file:open-yaml');if(!result.cancelled){$('yaml-editor').value=result.text;$('yaml-result').textContent='File loaded locally. Review and Validate before Apply.';editorTools?.clear();}}catch(e){$('yaml-result').textContent=e.message;}};
}

function renderEventsTable(target,items,max=Infinity,preserveOrder=false){
 const rows=(preserveOrder ? items : window.elD90Events.newest(items)).slice(0,max),container=$(target);
 const enhance = (host, options) => window.elD90Productivity.enhanceTable(host, {
   ...options, preserveOrder, rowKey: row => resourceRowKey(rows[Number(row.dataset.index)])
 });
 if(!rows.length){container.innerHTML='<div class="empty">No retained events match this view. Check the namespace selection and search. Kubernetes events expire; this is not an audit history.</div>';return;}
 const menu = window.elD90RowActions({escape, enhance, actions: event => resourceRowMenu('events', event),
   onOpen: event => openDetail(event, 'events'), onAction: (event, action) => resourceRowAction('events', event, action)});
 const headers=['Type','Reason','Object','Namespace','Message','Count','Last seen','Actions'].map(c=>'<th>'+c+'</th>'),help='<p class="events-help">Newest events first · select a row for full details · Kubernetes retains events for a limited time.</p>';
 const values=event=>{const e=window.elD90Events.normalize(event);return[e.type,e.reason,e.object,e.namespace,e.message,e.count,age(e.last)+' ago',''];};
 const row=(event,i)=>{const e=window.elD90Events.normalize(event);return `<tr role="button" tabindex="0" data-index="${i}" aria-label="Event ${escape(e.reason)} ${escape(e.object)}">${values(event).map((v,j)=>'<td'+(j===4?' class="event-message"':'')+'>'+(j===0?'<span class="pill '+(e.type==='Warning'?'red':'green')+'">'+escape(v)+'</span>':j===7?menu.markup(event,i):escape(v))+'</td>').join('')}</tr>`;};
 const tableOptions={storageKey:'events-v2',lockedColumns:[7],onExport:text=>invoke('file:save',{text})};
 if(rows.length>50)return window.elD90VirtualTable.mount(container,{items:rows,headers,help,className:'events-table',row,values,open:menu.open,enhance:menu.enhance,preserveOrder,tableOptions});
 container.innerHTML=help+'<table class="events-table"><thead><tr>'+headers.join('')+'</tr></thead><tbody>'+rows.map(row).join('')+'</tbody></table>';
 container.querySelectorAll('tbody tr').forEach(r=>{r.onclick=event=>menu.open(rows[Number(r.dataset.index)],event);r.onkeydown=e=>{if(e.target===r && e.key==='Enter')r.click();};});menu.enhance(container,tableOptions);
}
async function loadResourceEvents(){const owner=state,object=owner.selected,epoch=owner.detailGeneration;const container=$('detail-events');container.innerHTML='<p>Loading events for this resource…</p>';try{if(!object?.metadata?.uid)throw Error('This resource has no UID for event lookup');const result=owner.demo?{items:[]}:await invoke('resource:events',{context:owner.context,namespace:object.metadata.namespace||'*',uid:object.metadata.uid});if(state!==owner||epoch!==owner.detailGeneration)return;container.innerHTML='<p>Events for this exact resource UID. Related Pods and ReplicaSets have their own events.</p><button id="refresh-resource-events" class="button secondary">Refresh events</button><div id="resource-events-table"></div>';renderEventsTable('resource-events-table',result.items||[]);$('refresh-resource-events').onclick=loadResourceEvents;}catch(e){if(state===owner&&epoch===owner.detailGeneration)container.textContent='Events unavailable: '+e.message;}}

sessionUI=window.elD90Sessions.create({invoke,async podContainerNames({context,namespace,name}){
 const matches = pod => pod?.kind === 'Pod' && pod.metadata.name === name && pod.metadata.namespace === namespace;
 let pod;
 if (state.context === context) pod = matches(state.selected) ? state.selected : state.items?.find(matches);
 if (!pod) {
   const result = await invoke('kube:list', {context,namespace,resource:'pods'});
   pod = result.items?.find(matches);
 }
 if (!pod) throw Error('Pod unavailable for container selection');
 return podLogContainers(pod).map(container => container.name);
},subscribe:callback=>window.eld90.onSession(callback),context:()=>state});
$('open-log-session').onclick=async()=>{try{const request={...detailInput(),container:$('log-container').value,tailLines:Number($('log-lines').value),previous:$('previous-logs').checked};await sessionUI.openLogs(request);await closeDrawer();sessionUI.show();}catch(e){error(e);}};
$('open-terminal-session').onclick=async()=>{try{const request={...detailInput(),container:$('terminal-container').value,shell:$('terminal-shell').value};await sessionUI.openTerminal(request);await closeDrawer();sessionUI.show();}catch(e){error(e);}};

function browseCustomResource(key) {
  state.dynamicResource = key;
  $('resource-type').value = key;
  updateResourceInfo();
  return navigate('resources');
}
function renderCustomDefinitions(target,items){
 const groups=new Map();for(const r of [...items].sort((a,b)=>a.metadata.name.localeCompare(b.metadata.name))){const key=r.spec?.group||r.metadata.name.split('.').slice(1).join('.')||'Other';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 const byName=new Map(items.map(r=>[r.metadata.name,r])), indexes=new Map(items.map((r,i)=>[r.metadata.name,i]));
 const menu = window.elD90RowActions({escape, actions: object => resourceRowMenu('customresourcedefinitions', object),
   onAction: (object, action) => resourceRowAction('customresourcedefinitions', object, action)});
 const container = $(target);
 container.innerHTML=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([group,rows])=>`<details class="crd-group" open><summary>${escape(group)} <small>${rows.length} definitions</small></summary><div class="crd-grid">${rows.map(r=>`<article data-crd-card="${escape(r.metadata.name)}">${menu.markup(r,indexes.get(r.metadata.name))}<h3>${escape(r.spec?.names?.kind||r.metadata.name)}</h3><p>${escape(r.spec?.scope||'Unknown scope')} · ${escape((r.spec?.versions||[]).filter(v=>v.served).map(v=>v.name).join(', '))}</p><p>${escape(r.metadata.name)}</p><button class="button secondary" data-crd-open="${escape(r.metadata.name)}">Definition / YAML</button>${state.catalogue.some(c=>c.key===r.metadata.name)?`<button class="button secondary" data-crd-browse="${escape(r.metadata.name)}">Browse resources</button>`:''}</article>`).join('')}</div></details>`).join('')||'<div class="empty">No custom resource definitions available.</div>';
 $(target).querySelectorAll('[data-crd-open]').forEach(b=>b.onclick=()=>openDetail(byName.get(b.dataset.crdOpen),'customresourcedefinitions'));
 container.querySelectorAll('[data-crd-browse]').forEach(b=>b.onclick=()=>browseCustomResource(b.dataset.crdBrowse));
 container.querySelectorAll('.crd-grid').forEach(group => menu.bindContext(group,'[data-crd-card]'));
 container.querySelectorAll('.resource-row-actions').forEach(actions => {
   actions.onclick = event => menu.open(byName.get(actions.closest('[data-crd-card]').dataset.crdCard), event);
 });
}
window.addEventListener('eld90-appearance',()=>{const options=window.elD90Settings.terminal();for(const owner of clusterWorkspaces.values())if(owner.terminalInstance){Object.assign(owner.terminalInstance.options,options);owner.fitAddon?.fit();}for(const s of sessionUI?.all.values()||[])if(s.term){Object.assign(s.term.options,options);s.fit?.fit();}});

let podsViewDraft;
$('save-pods-view').onclick = () => {
  podsViewDraft = captureView();
  $('pods-view-name').value = '';
  $('save-pods-dialog').showModal();
};
$('cancel-pods-save').onclick = () => $('save-pods-dialog').close();
$('save-pods-form').onsubmit = event => {
  event.preventDefault();
  const name = $('pods-view-name').value.trim();
  if (!name) { $('pods-view-name').focus(); return; }
  try {
    workspaceUI.saveView(podsViewDraft, name);
    $('save-pods-dialog').close();
  } catch (err) { error(err); }
};
function captureView(){return{...(state.view==='pods'?{podSort:state.readPodSort?.()??null}:{}),context:state.context,demo:state.demo,namespaces:[...state.namespaces],view:state.view,dynamicResource:state.dynamicResource,search:$('search').value,statusFilter:$('status-filter').value,labelFilter:$('label-filter').value};}
async function applySavedView(entry){if(typeof entry.demo==='boolean'&&entry.demo!==state.demo)await toggleDemo();if(!state.contexts.some(c=>c.name===entry.context))throw Error('This saved context is no longer configured');const key=workspaceKey(entry.context),owner=clusterWorkspaces.get(key)||freshWorkspace(entry.context);owner.view=Object.hasOwn(titles,entry.view)?entry.view:'pods';if(owner.view==='pods'&&Object.hasOwn(entry,'podSort'))owner.pendingPodSort=entry.podSort;owner.namespaces=Array.isArray(entry.namespaces)?entry.namespaces.filter(n=>typeof n==='string'&&/^[a-z0-9][a-z0-9-]{0,62}$/.test(n)):[];owner.namespace=owner.namespaces.length===1?owner.namespaces[0]:'*';owner.search=String(entry.search||'').slice(0,500);owner.statusFilter=entry.statusFilter||'';owner.labelFilter=String(entry.labelFilter||'').slice(0,500);clusterWorkspaces.set(key,owner);if(state===owner){await closeDrawer();paintWorkspace();await refresh();}else await selectContext(entry.context);if(entry.dynamicResource&&owner.catalogue.some(r=>r.key===entry.dynamicResource)&&owner.view==='resources'){owner.dynamicResource=entry.dynamicResource;await refresh();}saveWorkspacePreferences();}
workspaceUI=window.elD90WorkspaceUI.create({escape,invoke,error,state:()=>state,refresh,workspaces:()=>[...clusterWorkspaces.values()].filter(w=>w.demo===state.demo).map(w=>({context:w.context})),capture:()=>lastResourceView,applyView:applySavedView,open:async(target,tabName='summary')=>{if(typeof target.demo==='boolean'&&target.demo!==state.demo)await toggleDemo();if(!state.contexts.some(c=>c.name===target.context))throw Error('This context is no longer configured');if(state.context!==target.context)await selectContext(target.context);await openRelatedResource(state,target);if(state.selected&&tabName!=='summary')await tab(tabName);}});
detailLogViewer=window.elD90LogViewer.attach($('logs-output'));

// Dismiss transient surfaces when the user clicks outside them. Modal cancellation
// uses the existing Cancel path, including rolling back unsaved theme previews.
let backdropDown=null;
document.addEventListener('pointerdown',event=>{
 const dialog=event.target.closest('dialog[open]');backdropDown=null;
 if(dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)backdropDown=dialog;return;}
 document.querySelectorAll('.node-column-picker[open]').forEach(p=>{if(!p.contains(event.target))p.open=false;});
 if(!$('drawer').classList.contains('hidden')&&!$('drawer').contains(event.target)&&!event.target.closest('#context,#context-trigger,#context-popover,#reload-contexts,.cluster-tab,.text-find'))closeDrawer().catch(error);
});
document.addEventListener('click',event=>{if(!backdropDown)return;const dialog=backdropDown;backdropDown=null;const r=dialog.getBoundingClientRect();if(event.target===dialog&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)){if(dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close();}});

// First-party feature navigation and declarative extension composition.
function extensionColumns(resource){return window.elD90ExtensionModel.columns(extensionCache,resource);}
async function loadExtensions(result){try{const data=result||await invoke('extensions:list');extensionCache=data.extensions||[];let host=$('extension-navigation');if(!host){host=document.createElement('section');host.id='extension-navigation';document.querySelector('.sidebar-group[data-group="CUSTOM RESOURCES"]').append(host);}host.innerHTML='';const pages=window.elD90ExtensionModel.contributions(extensionCache).pages;if(pages.length){const heading=document.createElement('div');heading.className='nav-group';heading.textContent='EXTENSION PAGES';host.append(heading);}for(const page of pages){const button=document.createElement('button');button.className='nav-item';button.textContent=page.title;button.dataset.extensionId=page.extensionId;button.dataset.extensionPage=page.id;button.onclick=()=>{state.extensionPage={extensionId:page.extensionId,id:page.id};navigate('extension-page').catch(error);};host.append(button);}return data;}catch(e){error(e);return{extensions:[]};}}
function paintExtensionDetails(object,resource){$('extension-details')?.remove();const rows=window.elD90ExtensionModel.sections(extensionCache,resource,object);if(!rows.length)return;const host=document.createElement('section');host.id='extension-details';host.innerHTML=rows.map(section=>'<h3>'+escape(section.title)+'</h3><p>'+escape(section.extensionName)+'</p><dl>'+section.fields.map(f=>'<dt>'+escape(f.label||f.title)+'</dt><dd>'+escape(f.value)+'</dd>').join('')+'</dl>').join('');$('detail-summary').append(host);}
async function openFeatureResource(target){++workspaceIntent;if(!target.context)target={...target,context:state.context};if(!state.contexts.some(c=>c.name===target.context))throw Error('This resource context is no longer configured');const pending=state.context!==target.context?selectContext(target.context):Promise.resolve(),owner=state,intent=workspaceIntent;await pending;if(state!==owner||state.context!==target.context||workspaceIntent!==intent)return;await openRelatedResource(owner,target);}
async function configureCatalogChart(chart){const owner=state;if(!owner.context)throw Error('Choose a cluster before configuring an installation');const pending=navigate('helm'),intent=workspaceIntent,generation=await pending;if(state!==owner||owner.view!=='helm'||owner.generation!==generation||workspaceIntent!==intent||!$('helm-install-panel'))return;const ids={name:chart.name,namespace:chart.namespace,chart:chart.chart,version:chart.version,values:chart.values};$('helm-install-panel').open=true;for(const[key,value]of Object.entries(ids)){const field=$('helm-install-'+key);if(field){field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));}}$('helm-install-preview')?.focus();notice('Catalog chart loaded. Review the explicit cluster, release namespace and values, then Preview before confirming installation.',true);}
async function renderFeature(view,owner,isCurrent){const host=$('special-content'),opts={invoke,demo:owner.demo,context:owner.context,namespaces:[...owner.namespaces],contexts:owner.contexts,isCurrent,onOpenResource:target=>openFeatureResource(target).catch(error)};if(view==='projects')return window.elD90Projects.render(host,opts);if(view==='catalog')return window.elD90Catalog.render(host,{...opts,onConfigureChart:chart=>configureCatalogChart(chart).catch(error)});if(view==='gitops')return window.elD90GitOps.render(host,{...opts,requestId:owner.readRequestId});if(view==='connections')return window.elD90Connections.render(host,{...opts,onSourcesLinked:chooseLinkedContext,onEKSConnect:(context,namespace)=>openImportedEKS(context,namespace,owner),onConnect:(context,namespace)=>applySavedView({context,namespaces:[namespace],view:'overview',demo:owner.demo})});if(view==='extensions')return window.elD90Extensions.render(host,{...opts,onChanged:data=>loadExtensions(data)});if(view==='extension-page'){const page=window.elD90ExtensionModel.contributions(extensionCache).pages.find(p=>p.extensionId===owner.extensionPage?.extensionId&&p.id===owner.extensionPage?.id);if(!page){host.innerHTML='<p class="empty">This extension page is disabled or removed. Open Extensions to manage installed manifests.</p>';return;}return window.elD90Extensions.renderPage(host,{...opts,page});}}

async function openImportedEKS(context,namespace,owner){const namespaces=Array.isArray(namespace)?namespace:[namespace];if(!namespaces.length||namespaces.some(namespace=>!/^[a-z0-9](?:[-a-z0-9]{0,61}[a-z0-9])?$/.test(namespace)))throw Error('Enter a valid Kubernetes namespace (up to 63 lowercase letters, digits or dashes).');const intent=++workspaceIntent;const result=owner.demo?window.demoWorkspace.contexts:await invoke('kube:contexts');if(state!==owner||intent!==workspaceIntent)return;for(const workspace of clusterWorkspaces.values())workspace.contexts=result.contexts;owner.contexts=result.contexts;$('context').innerHTML='<option value="">Choose a context…</option>'+result.contexts.map(c=>'<option value="'+escape(c.name)+'">'+escape(c.name)+'</option>').join('');$('context').value=owner.context;await applySavedView({context,namespaces,view:'overview',demo:owner.demo});}
