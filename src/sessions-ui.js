/* Independent auxiliary sessions. Session buffers stay in memory and are scoped to their owning cluster. */
window.elD90Sessions={create(options){
 const q=id=>document.getElementById(id),invoke=options.invoke,all=new Map(),active=new Map();let current='',demo=false,visible=false,full=false,logEpoch=0,logOwner=null,panelHeight=360,restoreHeight=360;const openingTerminals=new Map();
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const error=e=>{q('aux-status').textContent=e.message||String(e);};
 const owner=()=>options.context(),short=context=>context.split('/').at(-1),entries=()=>[...all.values()].filter(s=>s.context===current);
 function applyHeight(){panelHeight=Math.round(Math.max(230,Math.min(window.innerHeight*.8,panelHeight)));document.body.style.setProperty('--aux-height',panelHeight+'px');const bar=q('aux-resize');bar.setAttribute('aria-valuemin','230');bar.setAttribute('aria-valuemax',String(Math.floor(window.innerHeight*.8)));bar.setAttribute('aria-valuenow',String(panelHeight));}
 const resizeBar=q('aux-resize');let drag=null;
 resizeBar.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();drag={id:event.pointerId,y:event.clientY,height:q('aux-panel').getBoundingClientRect().height};resizeBar.setPointerCapture(event.pointerId);document.body.classList.add('aux-resizing');};
 resizeBar.onpointermove=event=>{if(!drag||drag.id!==event.pointerId)return;full=false;panelHeight=drag.height+drag.y-event.clientY;applyHeight();q('aux-expand').textContent='Expand panel';};
 const stopResize=()=>{drag=null;document.body.classList.remove('aux-resizing');};resizeBar.onpointerup=stopResize;resizeBar.onpointercancel=stopResize;resizeBar.onlostpointercapture=stopResize;
 resizeBar.onkeydown=event=>{if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();full=false;panelHeight=event.key==='Home'?230:event.key==='End'?window.innerHeight*.8:panelHeight+(event.key==='ArrowUp'?30:-30);paint();};
 window.addEventListener('resize',applyHeight);
 function show(){visible=true;paint();}
 function select(id){const session=all.get(id);if(!session)return;active.set(session.context,id);visible=true;paint();requestAnimationFrame(()=>{session.fit?.fit();session.term?.focus();});}
 function paint(){q('aux-panel').classList.toggle('hidden',!visible||!current);document.body.classList.toggle('aux-open',visible&&!!current);applyHeight();q('aux-expand').textContent=full?'Restore panel':'Expand panel';q('aux-close-active').disabled=!all.has(active.get(current));q('aux-context').textContent=current?short(current):'Choose a cluster';q('aux-context').title=current;q('open-sessions').textContent=`Terminal & logs${entries().length?' ('+entries().length+')':''}`;q('aux-new-terminal').disabled=q('aux-new-logs').disabled=!current||demo;
  q('aux-tabs').innerHTML=entries().map(s=>`<div class="aux-tab ${active.get(current)===s.id?'selected':''}"><button role="tab" aria-selected="${active.get(current)===s.id}" data-session="${s.id}" title="${escape(s.context+' / '+s.namespace)}">${s.type==='logs'?'≡':'⌘'} ${escape(s.title)} <small>${escape(s.state)}</small></button><button class="aux-close" data-close="${s.id}" aria-label="Close session ${escape(s.title)}">×</button></div>`).join('');
  q('aux-tabs').querySelectorAll('[data-session]').forEach(b=>b.onclick=()=>select(b.dataset.session));q('aux-tabs').querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>close(b.dataset.close).catch(error));
  for(const s of all.values()){const selected=s.context===current&&active.get(current)===s.id;s.host?.classList.toggle('hidden',!selected);if(selected)requestAnimationFrame(()=>s.fit?.fit());}
  const selected=all.get(active.get(current));q('aux-empty').classList.toggle('hidden',!!selected);q('aux-scope').textContent=selected?[selected.type==='logs'?'Logs':selected.transport==='local'?'Local shell':'Pod shell',selected.context,selected.namespace,selected.resource&&selected.name?selected.resource+'/'+selected.name:''].filter(Boolean).join(' · '):demo?'Demo mode: no shells or log connections are started.':'Start a terminal or open a log session. Sessions continue while this panel is hidden.';
 }
 async function addContainerSelector(s){
  const names=await options.podContainerNames(s);
  if(all.get(s.id)!==s)return;
  const label=document.createElement('label');
  label.textContent='Container ';
  const select=document.createElement('select');
  select.setAttribute('aria-label','Container');
  if(!s.container)select.add(new Option('Pod default',''));
  for(const name of new Set([s.container,...names].filter(Boolean)))select.add(new Option(name,name));
  select.value=s.container||'';
  label.append(select);
  s.logViewer.controls.prepend(label);
  select.onchange=async()=>{
   select.disabled=s.historySelect.disabled=true;
   try{
    await invoke('session:logs-reload',{id:s.id,container:select.value||null,tailLines:s.tailLines??300});
   }catch(e){select.value=s.container||'';error(e);}
   finally{select.disabled=s.historySelect.disabled=false;}
  };
  s.containerSelect=select;
 }
 function addHistorySelector(s){
  const label=q('aux-log-lines').parentElement.cloneNode(true);
  const select=label.querySelector('select');
  select.removeAttribute('id');
  select.value=String(s.tailLines??300);
  s.historySelect=select;
  s.logViewer.controls.querySelector('.log-filter-status').before(label);
  select.onchange=async()=>{
    select.disabled=true;
    if(s.containerSelect)s.containerSelect.disabled=true;
    try{await invoke('session:logs-reload',{id:s.id,tailLines:Number(select.value)});}
    catch(e){select.value=String(s.tailLines??300);error(e);}
    finally{select.disabled=false;if(s.containerSelect)s.containerSelect.disabled=false;}
  };
 }
 function createHost(s){s.host=document.createElement('div');s.host.className='aux-session hidden';s.host.dataset.session=s.id;q('aux-hosts').append(s.host);if(s.type==='logs'){s.pre=document.createElement('pre');s.pre.className='aux-log-output console';s.pre.tabIndex=0;s.pre.setAttribute('aria-label','Session logs');s.host.append(s.pre);s.logViewer=window.elD90LogViewer.attach(s.pre);addHistorySelector(s);if(s.resource==='pods')addContainerSelector(s).catch(e=>{if(all.get(s.id)===s)error(e);});}else{const terminal=new Terminal({allowProposedApi:true,cols:100,rows:16,fontFamily:'Menlo, monospace',fontSize:11,cursorBlink:true,scrollback:4000,theme:{background:'#101719',foreground:'#c4d6c9',cursor:'#c1edb7'},...window.elD90Settings.terminal()});s.term=terminal;terminal.open(s.host);s.find=window.elD90TextFind?.attachTerminal(terminal,s.host,()=>s.fit?.fit());s.fit=new FitAddon.FitAddon();terminal.loadAddon(s.fit);s.observer=new ResizeObserver(()=>{if(s.host.offsetWidth&&s.host.offsetHeight)s.fit.fit();});s.observer.observe(s.host);terminal.onData(data=>invoke('session:write',{id:s.id,data}).catch(error));terminal.onResize(size=>invoke('session:resize',{id:s.id,cols:Math.max(20,Math.min(400,size.cols)),rows:Math.max(5,Math.min(200,size.rows))}).catch(error));}}
 function append(s,data){s.buffer=s.term?((s.buffer||'')+data).slice(-1048576):window.elD90LogModel.retain((s.buffer||'')+data);if(s.term)s.term.write(data);else if(s.pre){s.logViewer.setBuffer(s.buffer);}}
 async function adopt(id,focus=false){let s=all.get(id);if(s)return focus?select(id):undefined;s={id,pending:true,queue:[],seq:0};all.set(id,s);try{const snapshot=await invoke('session:snapshot',{id});Object.assign(s,snapshot,{buffer:'',pending:false});s.title=s.transport==='local'?'Terminal '+(1+[...all.values()].filter(x=>x!==s&&x.context===s.context&&x.transport==='local').length):s.name+' · '+s.namespace;createHost(s);append(s,snapshot.buffer||'');for(const event of s.queue)receive(event);s.queue=[];if(!active.has(s.context)||focus)active.set(s.context,id);if(focus&&s.context===current)show();paint();}catch(e){all.delete(id);await invoke('session:close',{id}).catch(()=>{});throw e;}}
 function receive(event){const s=all.get(event.id);if(!s)return;if(s.pending){s.queue.push(event);return;}if(event.seq<=s.seq)return;s.seq=event.seq;s.state=event.state;if(event.reset){s.buffer='';s.logViewer.reset();s.container=event.container;if(s.containerSelect)s.containerSelect.value=s.container||'';s.tailLines=event.tailLines;s.historySelect.value=String(event.tailLines);paint();}append(s,event.data);if(event.ended)paint();}
 options.subscribe(receive);
 async function openTerminal(input={},automatic=false){const captured=owner();if(captured.demo)throw Error('Demo mode: no shell is started');const request={context:captured.context,namespace:captured.namespaces?.length===1?captured.namespaces[0]:undefined,...input};if(!request.context)throw Error('Choose a cluster');q('aux-status').textContent='';const result=await invoke('session:terminal-start',request);await adopt(result.id,!automatic||(visible&&owner().context===captured.context));return result.id;}
 async function openLogs(input){if(owner().demo)throw Error('Demo mode: no log connection is started');q('aux-status').textContent='';const result=await invoke('session:logs-start',input);await adopt(result.id,true);return result.id;}
 async function close(id){const s=all.get(id);await invoke('session:close',{id});s?.observer?.disconnect();s?.find?.dispose();s?.term?.dispose();s?.logViewer?.destroy();s?.host?.remove();all.delete(id);if(s&&active.get(s.context)===id){const next=[...all.values()].filter(x=>x.context===s.context).at(-1);if(next)active.set(s.context,next.id);else active.delete(s.context);}paint();}
 async function setContext(){const captured=owner();if(logOwner&&logOwner.context!==captured.context&&q('aux-log-dialog').open){q('aux-log-dialog').close();++logEpoch;logOwner=null;}current=captured.context||'';demo=!!captured.demo;paint();if(!current||demo)return;try{const result=await invoke('session:list',{context:current});for(const s of result)await adopt(s.id);paint();}catch(e){if(owner().context===captured.context)error(e);}}
 async function loadLogResources(){const captured=logOwner||owner(),ticket=++logEpoch;const ns=q('aux-log-namespace').value.trim(),resource=q('aux-log-kind').value;q('aux-log-message').textContent='Loading resources…';try{const result=await invoke('kube:list',{context:captured.context,namespace:ns,resource});if(ticket!==logEpoch||owner().context!==captured.context)return;q('aux-log-names').innerHTML=(result.items||[]).map(r=>`<option value="${escape(r.metadata.name)}"></option>`).join('');q('aux-log-message').textContent=`${result.items?.length||0} resources available. Choose or enter an exact name.`;}catch(e){if(ticket===logEpoch)q('aux-log-message').textContent=e.message;}}
 async function ensureTerminal(){const captured=owner(),context=current;if(!context||captured.demo||entries().length||openingTerminals.has(context))return;const job=(async()=>{try{q('aux-status').textContent='Connecting terminal…';const existing=await invoke('session:list',{context});if(owner().context!==context||!visible)return;if(existing.length){for(const session of existing)await adopt(session.id);q('aux-status').textContent='';paint();return;}if(!entries().length)await openTerminal({},true);}catch(e){if(owner().context===context)error(e);}finally{openingTerminals.delete(context);}})();openingTerminals.set(context,job);await job;}
 q('open-sessions').onclick=()=>{visible=!visible;paint();if(visible)ensureTerminal();};q('aux-hide').onclick=()=>{visible=false;paint();};q('aux-expand').onclick=()=>{if(!full){restoreHeight=panelHeight;panelHeight=window.innerHeight*.7;}else panelHeight=restoreHeight;full=!full;paint();};q('aux-close-active').onclick=()=>{const id=active.get(current);if(id)close(id).catch(error);};q('aux-new-terminal').onclick=()=>openTerminal().catch(error);
 q('aux-new-logs').onclick=()=>{const captured=owner();logOwner={...captured};q('aux-log-context').textContent=short(captured.context);q('aux-log-namespace').value=captured.namespaces?.length===1?captured.namespaces[0]:'default';q('aux-log-namespace-options').innerHTML=(captured.namespaceNames||[]).map(n=>`<option value="${escape(n)}"></option>`).join('');q('aux-log-lines').value='300';q('aux-log-name').value='';q('aux-log-container').value='';q('aux-log-dialog').showModal();loadLogResources();};q('aux-log-load').onclick=loadLogResources;q('aux-log-cancel').onclick=()=>{++logEpoch;q('aux-log-dialog').close();};
 q('aux-log-start').onclick=async()=>{const captured=logOwner||owner(),button=q('aux-log-start');button.disabled=true;try{const resource=q('aux-log-kind').value;await openLogs({context:captured.context,namespace:q('aux-log-namespace').value.trim(),resource,name:q('aux-log-name').value.trim(),container:q('aux-log-container').value.trim()||(resource==='deployments'?'*':undefined),tailLines:Number(q('aux-log-lines').value),previous:q('aux-log-previous').checked});q('aux-log-dialog').close();}catch(e){q('aux-log-message').textContent=e.message;}finally{button.disabled=false;}};
 q('aux-save').onclick=()=>{const s=all.get(active.get(current));if(s)invoke('file:save',{text:s.logViewer?s.logViewer.getText():s.buffer||''}).catch(error);};
 document.addEventListener('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.shiftKey&&event.code==='Comma'){event.preventDefault();openTerminal().catch(error);}});
 return{setContext,openTerminal,openLogs,show,closeContext:async context=>{for(const s of [...all.values()].filter(s=>s.context===context))await close(s.id);},all,select};
}};
