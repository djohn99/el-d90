// Resource-specific table fields. Never include Secret or ConfigMap values.
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./navigation-resources.js'):root.elD90NavigationResources,typeof module==='object'&&module.exports?require('cronstrue'):root.cronstrue,typeof module==='object'&&module.exports?require('./resource-row-actions.js'):root.elD90RowActions,typeof module==='object'&&module.exports?require('./node-table-ui.js').quantity:root.elD90NodeTable.quantity);if(typeof module==='object'&&module.exports)module.exports=api;else root.elD90Columns=api;})(typeof window!=='undefined'?window:globalThis,function(extraResources,cronstrue,createRowActions,quantity){
 const field=(key,label,read,visible=true)=>({key,label,read,visible}),at=path=>r=>path.split('.').reduce((o,k)=>o?.[k],r),f=(label,path,visible=true)=>field(path,label,at(path),visible),join=(items,fn)=>items?.map(fn).filter(v=>v!==undefined&&v!=='').join(', ')||'—',map=value=>Object.entries(value||{}).map(([k,v])=>k+'='+v).join(', ')||'—',images=r=>join(r.spec?.template?.spec?.containers,c=>c.image),selector=r=>map(r.spec?.selector?.matchLabels||r.spec?.selector),ports=items=>join(items,p=>(p.name?p.name+': ':'')+(p.port??'—')+'/'+(p.protocol||'TCP')+(p.nodePort?' → '+p.nodePort:'')),rules=r=>join(r.rules,x=>(x.verbs||[]).join('/')+' '+(x.resources||x.nonResourceURLs||[]).join('/')),subjects=r=>join(r.subjects,x=>x.kind+':'+(x.namespace?x.namespace+'/':'')+x.name),labels=field('labels','Labels',r=>map(r.metadata?.labels),false),sel=field('selector','Selector',selector,false),imgs=field('images','Images',images);
 function describeSchedule(expression) {
   if (typeof expression !== 'string' || !expression.trim()) return expression;
   const schedule = expression.trim();
   const fields = schedule.split(/\s+/);
   try {
     const describe = (value, logicalAndDayFields = false) =>
       cronstrue.toString(value, { use24HourTimeFormat: true, logicalAndDayFields });
     if (/^@(annually|yearly|monthly|weekly|daily|midnight|hourly)$/.test(schedule)) return describe(schedule);
     if (fields.length !== 5 || fields.some(field => !/^[\dA-Za-z*?,/-]+$/.test(field))) return expression;
     const [minute, hour, day, month, weekday] = fields;
     // Kubernetes follows cron's OR rule when both day fields are restricted.
     if (!/^[*?]/.test(day) && !/^[*?]/.test(weekday)) {
       return describe(`${minute} ${hour} ${day} ${month} *`) + ' or ' +
         describe(`${minute} ${hour} * ${month} ${weekday}`).replace(/^./, first => first.toLowerCase());
     }
     return describe(schedule, true);
   } catch {
     return expression;
   }
 }
 const workload=[
   field('status.readyReplicas','Ready',r=>r.status?.readyReplicas ?? 0),
   field('spec.replicas','Desired',r=>r.spec?.replicas ?? 1),
   field('status.updatedReplicas','Updated',r=>r.status?.updatedReplicas ?? 0),
   field('status.availableReplicas','Available',r=>r.status?.availableReplicas ?? 0),
   field('conditions','Conditions',r=>join(r.status?.conditions,c=>c.status==='True'?c.type:c.type+'='+c.status)),
   imgs,sel
 ];
 const profiles={
 ...Object.fromEntries(extraResources.map(r=>[r.key,r.fields.map(([label,path])=>f(label,path))])),
 deployments:[field('cpuUsage','CPU Usage',r=>r._elD90Usage?.cpu==null?'Unavailable':r._elD90Usage.cpu.toFixed(3)+' cores'),field('memoryUsage','Memory Usage',r=>r._elD90Usage?.memory==null?'Unavailable':(r._elD90Usage.memory/1024**2).toFixed(1)+' MiB'),field('sampleCoverage','Metrics Coverage',r=>r._elD90Usage?.pods==null?'Unavailable':r._elD90Usage.memorySamples+'/'+r._elD90Usage.pods+' Pods'),...workload,f('Strategy','spec.strategy.type',false)],statefulsets:[f('Desired','spec.replicas'),f('Ready','status.readyReplicas'),f('Current','status.currentReplicas'),f('Updated','status.updatedReplicas'),f('Service','spec.serviceName'),f('Update Strategy','spec.updateStrategy.type',false),imgs,sel],daemonsets:[f('Desired','status.desiredNumberScheduled'),f('Ready','status.numberReady'),f('Available','status.numberAvailable'),f('Updated','status.updatedNumberScheduled'),f('Misscheduled','status.numberMisscheduled',false),imgs,sel],replicasets:[f('Desired','spec.replicas'),f('Current','status.replicas'),f('Ready','status.readyReplicas'),f('Available','status.availableReplicas'),imgs,sel],replicationcontrollers:[f('Desired','spec.replicas'),f('Current','status.replicas'),f('Ready','status.readyReplicas'),imgs,sel],
 jobs:[f('Completions','spec.completions'),f('Parallelism','spec.parallelism'),f('Active','status.active'),f('Succeeded','status.succeeded'),f('Failed','status.failed'),f('Started','status.startTime'),f('Completed','status.completionTime',false),imgs],cronjobs:[{...f('Schedule','spec.schedule'),format:describeSchedule},f('Time Zone','spec.timeZone'),field('suspend','Suspended',r=>r.spec?.suspend?'Yes':'No'),field('active','Active Jobs',r=>r.status?.active?.length??0),f('Last Schedule','status.lastScheduleTime'),f('Concurrency','spec.concurrencyPolicy',false),field('images','Images',r=>join(r.spec?.jobTemplate?.spec?.template?.spec?.containers,c=>c.image))],
 services:[f('Type','spec.type'),f('clusterIP','spec.clusterIP'),field('externalIP','External IP',r=>join(r.status?.loadBalancer?.ingress,x=>x.ip||x.hostname)!=='—'?join(r.status.loadBalancer.ingress,x=>x.ip||x.hostname):join(r.spec?.externalIPs,x=>x)),field('ports','Ports',r=>ports(r.spec?.ports)),sel,f('Session Affinity','spec.sessionAffinity',false)],
 ingresses:[field('class','Ingress Class',r=>r.spec?.ingressClassName||r.metadata?.annotations?.['kubernetes.io/ingress.class']),field('hosts','Hosts',r=>join(r.spec?.rules,x=>x.host||'*')),field('address','Address',r=>join(r.status?.loadBalancer?.ingress,x=>x.ip||x.hostname)),field('paths','Paths',r=>join(r.spec?.rules?.flatMap(x=>x.http?.paths||[]),x=>x.path||'/')),field('tls','TLS Hosts',r=>join(r.spec?.tls?.flatMap(x=>x.hosts||[]),x=>x),false)],
 configmaps:[field('keys','Keys',r=>Object.keys(r.data||{}).join(', ')||'None'),field('binary','Binary Keys',r=>Object.keys(r.binaryData||{}).join(', ')||'None',false),field('immutable','Immutable',r=>r.immutable?'Yes':'No',false)],secrets:[f('Type','type'),field('keys','Keys',r=>(r.dataKeys||r._dataKeys||[]).join(', ')||'None'),field('count','Key Count',r=>(r.dataKeys||r._dataKeys||[]).length)],
 persistentvolumeclaims:[f('Volume','spec.volumeName'),f('Storage Class','spec.storageClassName'),f('Requested Storage','spec.resources.requests.storage'),f('Capacity','status.capacity.storage'),field('access','Access Modes',r=>(r.spec?.accessModes||[]).join(', ')),f('Volume Mode','spec.volumeMode',false)],persistentvolumes:[f('Capacity','spec.capacity.storage'),f('Storage Class','spec.storageClassName'),field('claim','Claim',r=>r.spec?.claimRef?(r.spec.claimRef.namespace+'/'+r.spec.claimRef.name):'Unbound'),field('access','Access Modes',r=>(r.spec?.accessModes||[]).join(', ')),f('Reclaim Policy','spec.persistentVolumeReclaimPolicy'),f('Volume Mode','spec.volumeMode',false)],storageclasses:[f('Provisioner','provisioner'),f('Reclaim Policy','reclaimPolicy'),f('Binding Mode','volumeBindingMode'),field('expand','Allow Expansion',r=>r.allowVolumeExpansion?'Yes':'No'),field('default','Default',r=>r.metadata?.annotations?.['storageclass.kubernetes.io/is-default-class']==='true'?'Yes':'No')],
 namespaces:[f('Phase','status.phase'),labels],serviceaccounts:[field('secrets','Secret References',r=>join(r.secrets,x=>x.name)),field('pullSecrets','Image Pull Secrets',r=>join(r.imagePullSecrets,x=>x.name)),field('automount','Automount Token',r=>r.automountServiceAccountToken===undefined?'Inherited':r.automountServiceAccountToken?'Yes':'No')],roles:[field('rules','Rules',r=>r.rules?.length??0),field('permissions','Permissions',rules)],clusterroles:[field('rules','Rules',r=>r.rules?.length??0),field('permissions','Permissions',rules),field('aggregation','Aggregation',r=>r.aggregationRule?'Yes':'No',false)],rolebindings:[field('role','Role',r=>r.roleRef?r.roleRef.kind+'/'+r.roleRef.name:'—'),field('subjects','Subjects',subjects)],clusterrolebindings:[field('role','Role',r=>r.roleRef?r.roleRef.kind+'/'+r.roleRef.name:'—'),field('subjects','Subjects',subjects)],
 endpoints:[field('addresses','Addresses',r=>join(r.subsets?.flatMap(s=>s.addresses||[]),x=>x.ip)),field('notReady','Not Ready Addresses',r=>join(r.subsets?.flatMap(s=>s.notReadyAddresses||[]),x=>x.ip)),field('ports','Ports',r=>ports(r.subsets?.flatMap(s=>s.ports||[])))],endpointslices:[f('Address Type','addressType'),field('addresses','Addresses',r=>join(r.endpoints?.flatMap(e=>e.addresses||[]),x=>x)),field('ready','Ready Endpoints',r=>(r.endpoints||[]).filter(e=>e.conditions?.ready===true).length),field('ports','Ports',r=>ports(r.ports)),field('service','Service',r=>r.metadata?.labels?.['kubernetes.io/service-name'])],
 networkpolicies:[field('selector','Pod Selector',r=>map(r.spec?.podSelector?.matchLabels)),field('types','Policy Types',r=>(r.spec?.policyTypes||[]).join(', ')),field('ingress','Ingress Rules',r=>r.spec?.ingress?.length??0),field('egress','Egress Rules',r=>r.spec?.egress?.length??0)],resourcequotas:[field('hard','Hard Limits',r=>map(r.status?.hard||r.spec?.hard)),field('used','Used',r=>map(r.status?.used)),field('scopes','Scopes',r=>(r.spec?.scopes||[]).join(', ')||'—',false)],limitranges:[field('types','Types',r=>join(r.spec?.limits,x=>x.type)),...['min','max','default','defaultRequest'].map(key=>field(key,{min:'Minimum',max:'Maximum',default:'Default Limit',defaultRequest:'Default Request'}[key],r=>join(r.spec?.limits,x=>x.type+': '+map(x[key]))))],poddisruptionbudgets:[f('Min Available','spec.minAvailable'),f('Max Unavailable','spec.maxUnavailable'),f('Allowed Disruptions','status.disruptionsAllowed'),f('Current Healthy','status.currentHealthy'),f('Desired Healthy','status.desiredHealthy'),sel],horizontalpodautoscalers:[field('target','Scale Target',r=>r.spec?.scaleTargetRef?r.spec.scaleTargetRef.kind+'/'+r.spec.scaleTargetRef.name:'—'),f('Min Replicas','spec.minReplicas'),f('Max Replicas','spec.maxReplicas'),f('Current Replicas','status.currentReplicas'),f('Desired Replicas','status.desiredReplicas'),field('metrics','Metric Targets',r=>join(r.spec?.metrics,x=>(x.resource?.name||x.type)+': '+(x.resource?.target?.averageUtilization!==undefined?x.resource.target.averageUtilization+'%':x.resource?.target?.averageValue||x.resource?.target?.value||x.type)))],
 'verticalpodautoscalers.autoscaling.k8s.io':[field('target','Scale Target',r=>r.spec?.targetRef?r.spec.targetRef.kind+'/'+r.spec.targetRef.name:'—'),field('mode','Update Mode',r=>r.spec?.updatePolicy?.updateMode||'Not specified'),field('recommendations','Recommendations',r=>join(r.status?.recommendation?.containerRecommendations,c=>c.containerName+': '+map(c.target))),field('lower','Lower Bound',r=>join(r.status?.recommendation?.containerRecommendations,c=>c.containerName+': '+map(c.lowerBound)),false),field('upper','Upper Bound',r=>join(r.status?.recommendation?.containerRecommendations,c=>c.containerName+': '+map(c.upperBound)),false),field('conditions','Conditions',r=>join(r.status?.conditions,c=>c.type+'='+c.status))],
 helm:[f('Chart','release.chart'),f('Revision','release.revision'),f('App Version','release.app_version'),f('Release Status','release.status')]
 };
 const cluster=new Set([...extraResources.filter(r=>!r.namespaced).map(r=>r.key),'nodes','namespaces','persistentvolumes','storageclasses','clusterroles','clusterrolebindings','customresourcedefinitions']);
 function columns(kind,items=[]){const columns=[field('name','Name',at('metadata.name'))];if(!cluster.has(kind)&&items.some(r=>r.metadata?.namespace))columns.push(field('namespace','Namespace',at('metadata.namespace')));const fields=profiles[kind]|| (kind==='cronjobs.batch'?profiles.cronjobs:null)||[f('Kind','kind'),f('API Version','apiVersion'),...(items.some(r=>r.status?.phase)?[f('Phase','status.phase')]:[]),...(items.some(r=>r.status?.conditions)?[field('conditions','Conditions',r=>join(r.status?.conditions,c=>c.type+'='+c.status))]:[])];if(['deployments','statefulsets','daemonsets','replicasets','replicationcontrollers','jobs','cronjobs','persistentvolumeclaims','persistentvolumes','helm'].includes(kind))columns.push(field('status','Status',null));columns.push(...fields,labels,field('age','Age',at('metadata.creationTimestamp')),field('actions','Actions',()=>''));return columns.filter((c,i,a)=>a.findIndex(x=>x.key===c.key)===i);}
 function resourceComparators(fields, items, health) {
   const comparators = {};
   const identity = (a, b) => (items[a].metadata.namespace || '').localeCompare(items[b].metadata.namespace || '') ||
     items[a].metadata.name.localeCompare(items[b].metadata.name);
   function numeric(values, a, b, direction) {
     const missingA = !Number.isFinite(values[a]), missingB = !Number.isFinite(values[b]);
     return Number(missingA) - Number(missingB) || (values[a] - values[b]) * direction || identity(a, b);
   }
   const timestamps = items.map(item => Date.parse(item.metadata.creationTimestamp));
   const age = (a, b, direction) => numeric(timestamps, a, b, -direction);
   const storage = ['spec.resources.requests.storage', 'status.capacity.storage', 'spec.capacity.storage'];
   fields.forEach((field, index) => {
     if (field.key === 'age') comparators[index] = age;
     if (field.key === 'status') {
       comparators[index] = (a, b, direction) => health(items[a]).label.localeCompare(health(items[b]).label) * direction || age(a, b, 1);
     }
     if (storage.includes(field.key)) {
       const quantities = items.map(item => quantity(field.read(item)));
       comparators[index] = (a, b, direction) => numeric(quantities, a, b, direction);
     }
   });
   return comparators;
 }
 function render(container,items,kind,opts){if(!items.length){container.innerHTML='<div class="empty">No resources in this view.</div>';return;}const fields=columns(kind,items),esc=opts.escape,extensionColumns=kind.split('.')[0]==='secrets'?[]:(opts.extraColumns||[]).slice(0,20).map(c=>field('extension:'+c.extensionId+':'+c.id,c.title,r=>opts.extensionField?.(r,c.path)??'—'));fields.splice(Math.max(1,fields.length-2),0,...extensionColumns);
 const menu=createRowActions(opts);
 if (kind === 'deployments') {
   container.updateDeploymentCells = next => {
     if (next.length !== items.length || next.some((item,i) => !item.metadata.uid || item.metadata.uid !== items[i].metadata.uid)) return false;
     for (const row of container.querySelectorAll('tbody tr[data-index]')) {
       const item = next[Number(row.dataset.index)];
       for (const cell of row.cells) {
         const key = cell.dataset.resourceColumn;
         if (key === 'actions') continue;
         const column = fields.find(field => field.key === key);
         if (!column) continue;
         const raw = key === 'status' ? opts.health(item).label : column.read(item);
         const title = String(raw ?? '—');
         const value = key === 'age' ? opts.age(raw) : title;
         if (cell.textContent !== value) cell.textContent = value;
         if (cell.title !== title) cell.title = title;
       }
     }
     next.forEach((item,i) => { items[i] = item; });
     return true;
   };
 }
 const rowHTML=(r,i)=>`<tr role="button" tabindex="0" data-index="${i}" aria-label="Open ${esc(r.metadata.name)}">${fields.map(c=>{const value=c.key==='status'?opts.health(r).label:c.read(r),text=value===undefined||value===null?'—':String(value);const formatted=c.format?.(value)??text;const dataValue=c.format?` data-value="${esc(text)}"`:'';return `<td data-resource-column="${esc(c.key)}" title="${esc(formatted===text?text:formatted+' · '+text)}"${dataValue}>${c.key==='age'?esc(opts.age(value)):c.key==='actions'?(opts.onAction?menu.markup(r,i):'<span class="table-action">↗</span>'):esc(formatted)}</td>`;}).join('')}</tr>`;
 const headers=fields.map(c=>`<th data-resource-column="${esc(c.key)}">${esc(c.label)}</th>`),help=kind==='deployments'?'<p class="node-table-help">CPU and memory sum current samples from selector-matched, non-terminated Pods in each deployment namespace. Incomplete sample coverage shows Unavailable.</p>':'',tableOptions={
   compactHeaders:kind==='deployments'||kind==='cronjobs',
   columnWidths:kind==='deployments'?{actions:200,age:110,status:160,namespace:115}:kind==='cronjobs'?{actions:155,'spec.schedule':165}:undefined,
   rowComparators:resourceComparators(fields,items,opts.health),storageKey:'resource-v3:'+kind+(extensionColumns.length?':ext:'+extensionColumns.map(c=>c.key).join('|'):''),defaultVisible:fields.map(c=>c.visible),lockedColumns:opts.onAction?[0,fields.length-1]:[0],pickerLabel:'Choose '+kind+' columns',onExport:opts.onExport};
 if(items.length>50&&typeof window!=='undefined'&&window.elD90VirtualTable)return window.elD90VirtualTable.mount(container,{items,headers,help,row:rowHTML,values:r=>fields.map(c=>c.key==='age'?opts.age(c.read(r)):c.key==='status'?opts.health(r).label:c.read(r)??''),open:menu.open,enhance:menu.enhance,preserveOrder:opts.preserveOrder,tableOptions});
 container.innerHTML=help+'<table><thead><tr>'+headers.join('')+'</tr></thead><tbody>'+items.map(rowHTML).join('')+'</tbody></table>';container.querySelectorAll('tbody tr').forEach(row=>{row.onclick=event=>menu.open(items[Number(row.dataset.index)],event);row.onkeydown=e=>{if(e.target===row && e.key==='Enter')row.click();};});menu.enhance(container,tableOptions);
 }
 return{profiles,columns,render};
});
