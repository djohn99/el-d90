(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./node-table-ui.js'):root.elD90NodeTable,typeof module==='object'&&module.exports?require('./resource-row-actions.js'):root.elD90RowActions);if(typeof module==='object'&&module.exports)module.exports=api;else root.elD90PodTable=api;})(typeof window!=='undefined'?window:globalThis,function(nodes,createRowActions){
 const statusCollator = new Intl.Collator(undefined, {numeric:true, sensitivity:'base'});
 const columns=[['name','Name',true],['warning','Warning',true],['namespace','Namespace',true],['containers','Containers',true],['cpu','CPU',true],['memory','Memory',true],['restarts','Restarts',true],['controller','Controlled By',true],['ip','IP',true],['node','Node',true],['qos','QoS',false],['age','Age',true],['status','Status',true],['actions','Actions',true]];
 function metric(row,key){const values=(row?.containers||[]).map(c=>nodes.quantity(c[key]));if(!values.length||values.some(v=>v===null))return 'Unavailable';const total=values.reduce((a,b)=>a+b,0);return key==='cpu'?total.toFixed(3)+' cores':(total/1024**2).toFixed(1)+' MiB';}
 function cells(pod,extras={}){const m=pod.metadata||{},s=pod.status||{},spec=pod.spec||{},statuses=[...(s.initContainerStatuses||[]),...(s.containerStatuses||[])],owners=(m.ownerReferences||[]).filter(r=>r.controller),metricRow=extras.metrics?.[m.namespace+'/'+m.name];return{name:m.name,warning:statuses.map(c=>c.state?.waiting?.reason||((c.state?.terminated?.exitCode||0)!==0?c.state.terminated.reason:null)).filter(Boolean).join(', ')||(s.phase==='Failed'?s.reason||'Failed':s.conditions?.find(c=>c.type==='PodScheduled'&&c.status==='False')?.reason||'—'),namespace:m.namespace||'—',containers:`${(s.containerStatuses||[]).filter(c=>c.ready).length}/${(spec.containers||[]).length}`+(spec.initContainers?.length?` · ${spec.initContainers.length} init`:''),cpu:metric(metricRow,'cpu'),memory:metric(metricRow,'memory'),restarts:statuses.reduce((n,c)=>n+(c.restartCount||0),0),controller:owners.map(r=>r.kind+'/'+r.name).join(', ')||'None',ip:(s.podIPs||[]).map(p=>p.ip).join(', ')||s.podIP||'—',node:spec.nodeName||'Unscheduled',qos:s.qosClass||'Unavailable',age:m.creationTimestamp,status:s.phase||'Unknown'};}
 function containerStates(pod){const spec=pod.spec||{},status=pod.status||{};return [['container',spec.containers,status.containerStatuses],['init',spec.initContainers,status.initContainerStatuses],['debug',spec.ephemeralContainers,status.ephemeralContainerStatuses]].flatMap(([type,definitions,states])=>(definitions||[]).map(container=>{const state=(states||[]).find(s=>s.name===container.name),waiting=state?.state?.waiting,terminated=state?.state?.terminated;let tone='unknown',label='Status unavailable';if(waiting){tone=/BackOff|Error|Invalid|Cannot|Failed/i.test(waiting.reason||'')?'error':'waiting';label=waiting.reason||'Waiting';}else if(terminated){tone=terminated.exitCode===0?'completed':'error';label=(terminated.reason||'Terminated')+' (exit '+terminated.exitCode+')';}else if(state?.state?.running){tone=state.ready?'ready':'waiting';label=state.ready?'Running · ready':'Running · not ready';}return{name:container.name,type,tone,label:container.name+' · '+(type==='container'?'':type+' · ')+label+(state?' · '+(state.restartCount||0)+' restarts':'')};}));}
 function containerHTML(pod,summary,esc){return '<span class="pod-containers"><span class="container-summary">'+esc(summary.split(' · ')[0])+' ready'+'</span>'+containerStates(pod).map(c=>'<span class="container-square container-'+c.tone+(c.type==='init'?' container-init':'')+'" role="img" aria-label="'+esc(c.label)+'" title="'+esc(c.label)+'"></span>').join('')+'</span>';}
 function render(container,pods,extras,opts){const esc=opts.escape,extensionColumns=(opts.extraColumns||[]).slice(0,20).map(c=>['extension:'+c.extensionId+':'+c.id,c.title,true,c.path]),displayColumns=[...columns.slice(0,-1),...extensionColumns,columns.at(-1)];
 const storageKey='pods-v2'+(extensionColumns.length?':ext:'+extensionColumns.map(c=>c[0]).join('|'):'');
 opts.bindSort?.(displayColumns, storageKey);
 if(!pods.length){container.innerHTML='<div class="empty">No Pods in this view.</div>';return;}
 const menu=createRowActions(opts);
 const rowHTML=(pod,i)=>{const values=cells(pod,extras),health=opts.health(pod);for(const [key,,,path]of extensionColumns)values[key]=opts.extensionField?.(pod,path)??'—';values.status=health.label;return `<tr role="button" tabindex="0" aria-label="Open ${esc(values.name)}" aria-description="${esc(values.containers.split(' · ')[0])} containers ready" data-index="${i}">${displayColumns.map(([key])=>`<td data-pod-column="${key}" title="${esc(key==='containers'?(pod.spec?.containers||[]).map(c=>c.name).join(', '):values[key]??'')}">${key==='containers'?containerHTML(pod,values.containers,esc):key==='actions'?(opts.onAction?menu.markup(pod,i):'<span class="table-action">↗</span>'):key==='status'?`<span class="pill ${health.tone}">${esc(values.status)}</span>`:esc(key==='age'?opts.age(values.age):values[key])}</td>`).join('')}</tr>`;};
 const tableOptions={storageKey,columnWidths:{status:205},defaultVisible:displayColumns.map(c=>c[2]),lockedColumns:opts.onAction?[0,displayColumns.length-1]:[0],pickerLabel:'Choose Pod columns',onExport:opts.onExport};
 const ageColumn = displayColumns.findIndex(([key]) => key === 'age');
 const statusColumn = displayColumns.findIndex(([key]) => key === 'status');
 let statusLabels;
 const created = pods.map(pod => Date.parse(pod.metadata?.creationTimestamp));
 function compareAge(left, right, direction) {
     const a = created[left], b = created[right];
     if (Number.isNaN(a) || Number.isNaN(b)) return Number.isNaN(a) - Number.isNaN(b);
     return (b - a) * direction;
   }
 tableOptions.rowComparators = {
   [statusColumn](left, right, direction) {
     statusLabels ??= pods.map(pod => opts.health(pod).label);
     const byStatus = statusCollator.compare(statusLabels[left], statusLabels[right]);
     if (byStatus) return byStatus * direction;
     const byAge = compareAge(left, right, 1);
     if (byAge) return byAge;
     const a = pods[left].metadata, b = pods[right].metadata;
     const byNamespace = (a.namespace || '').localeCompare(b.namespace || '');
     return byNamespace || a.name.localeCompare(b.name);
   },
   [ageColumn]: compareAge
 };
 const metricHelp = 'Metrics API usage summed across reported containers. Unavailable means no sample or insufficient permission.';
 const headers = displayColumns.map(([key, label]) => {
   const help = key === 'cpu' || key === 'memory' ? ` title="${metricHelp}"` : '';
   return `<th data-pod-column="${key}"${help}>${esc(label)}</th>`;
 });
 if(pods.length>50&&typeof window!=='undefined'&&window.elD90VirtualTable)return window.elD90VirtualTable.mount(container,{items:pods,className:'pods-table',headers,row:rowHTML,values:pod=>{const row=cells(pod,extras);for(const[key,,,path]of extensionColumns)row[key]=opts.extensionField?.(pod,path)??'—';row.status=opts.health(pod).label;return displayColumns.map(([key])=>key==='age'?opts.age(row.age):row[key]??'');},open:menu.open,enhance:menu.enhance,preserveOrder:opts.preserveOrder,tableOptions});
 container.innerHTML='<table class="pods-table"><thead><tr>'+headers.join('')+'</tr></thead><tbody>'+pods.map(rowHTML).join('')+'</tbody></table>';container.querySelectorAll('tbody tr').forEach(row=>{row.onclick=event=>menu.open(pods[Number(row.dataset.index)],event);row.onkeydown=e=>{if(e.target===row && e.key==='Enter')row.click();};});menu.enhance(container,tableOptions);
 }
 return{columns,cells,containerStates,render};
});
