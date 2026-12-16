/* Original el-d90 editor and resource-table controls. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.elD90Productivity=api;})(typeof window!=='undefined'?window:globalThis,function(){
  const escape=value=>String(value??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  function csvCell(value){let text=String(value??'');const numeric=typeof value==='number'&&Number.isFinite(value);if(!numeric&&/^[\s\u0000-\u001f\u007f]*[=+\-@\u0000-\u001f\u007f]/u.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';}
  const serializeRows=rows=>rows.map(row=>row.map(csvCell).join(',')).join('\n');
  function styles(){if(document.getElementById('productivity-style'))return;const style=document.createElement('style');style.id='productivity-style';style.textContent='.editor-tools{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.editor-tools input{font:10px inherit;padding:7px;max-width:200px}.editor-productivity-output{font:10px/1.6 ui-monospace,monospace;white-space:pre-wrap;max-height:230px;overflow:auto;background:#10191d;padding:10px;border-radius:5px}.editor-productivity-output:empty{display:none}.editor-completion{max-height:170px;overflow:auto;border:1px solid var(--line);border-radius:5px;margin:8px 0}.editor-completion:empty{display:none}.editor-completion button{display:block;text-align:left;width:100%;padding:7px 10px;font-size:10px;color:var(--lime)}.editor-completion button:hover{background:#2a3a30}.table-tools{display:flex;align-items:center;gap:12px;padding:10px 14px;font-size:9px;border-bottom:1px solid var(--line)}.table-columns{position:relative}.table-columns>div{position:absolute;z-index:15;min-width:170px;top:22px;left:0;background:#1b282e;border:1px solid var(--line);padding:10px;border-radius:5px}.table-columns label{display:flex;align-items:center;gap:7px;margin:6px 0}.table-tools .table-tool-status{color:var(--muted)}th .sort-column{color:inherit;padding:0;text-align:left;width:100%;font:inherit}';document.head.append(style);}
  if(typeof document!=='undefined'){document.addEventListener('click',event=>document.querySelectorAll('.table-columns[open]').forEach(menu=>{if(!menu.contains(event.target))menu.open=false;}));document.addEventListener('keydown',event=>{if(event.key==='Escape')document.querySelectorAll('.table-columns[open]').forEach(menu=>menu.open=false);});}
  const attached=new WeakMap();
  function fieldPathAtCursor(text,offset){const before=text.slice(0,offset),lines=before.split('\n'),current=lines.pop()||'',match=current.match(/^(\s*)([A-Za-z0-9_-]*)$/);if(!match)return {path:'',prefix:'',start:offset};const indent=match[1].length,stack=[];for(const line of lines){if(/^---\s*$/.test(line)){stack.length=0;continue;}const m=line.match(/^(\s*)(?:-\s+)?([A-Za-z][A-Za-z0-9_-]*):(?:\s*(?:#.*)?)?$/);if(!m)continue;const depth=m[1].length;while(stack.length&&stack.at(-1).depth>=depth)stack.pop();stack.push({depth,key:m[2]});}while(stack.length&&stack.at(-1).depth>=indent)stack.pop();return {path:stack.map(x=>x.key).join('.'),prefix:match[2],start:offset-match[2].length};}
  function attachEditor(opts){const {editor,toolbar,invoke}=opts;if(!editor||!toolbar)return;if(attached.has(editor))return attached.get(editor);styles();
    const controls=document.createElement('div');controls.className='editor-tools';controls.innerHTML='<button type="button" class="button secondary" data-editor="validate">Validate locally</button><button type="button" class="button secondary" data-editor="format">Format YAML</button><button type="button" class="button secondary" data-editor="outline">Documents</button><button type="button" class="button secondary" data-editor="diff">Show diff</button><input class="editor-field-path" aria-label="Kubernetes field path" placeholder="spec.template.spec"><button type="button" class="button secondary" data-editor="explain">Explain field</button><button type="button" class="button secondary" data-editor="complete">Complete · ⌃Space</button>';
    toolbar.insertAdjacentElement('afterend',controls);const completions=document.createElement('div');completions.className='editor-completion';const output=document.createElement('pre');output.className='editor-productivity-output';output.setAttribute('role','status');editor.insertAdjacentElement('afterend',completions);completions.insertAdjacentElement('afterend',output);
    let busy=false,schemaCache=null,schemaKey='';const field=controls.querySelector('input');const current=()=>({context:opts.context?.(),resource:opts.resource?.(),text:editor.value});const valid=snapshot=>editor.isConnected&&snapshot.context===opts.context?.()&&snapshot.resource===opts.resource?.();
    const show=text=>{output.textContent=text;};
    async function work(fn){if(busy)return;busy=true;const buttons=[...controls.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{await fn();}catch(error){show(error.message||String(error));}finally{busy=false;if(editor.isConnected)buttons.forEach(b=>b.disabled=false);}}
    async function inspect(snapshot){return invoke('editor:parse',{text:snapshot.text});}
    function documentText(result){return result.documents.map(d=>`Document ${d.index} · lines ${d.startLine}–${d.endLine}: ${d.kind||'(no kind)'} ${d.namespace?d.namespace+'/':''}${d.name||'(unnamed)'}`).join('\n');}
    controls.querySelector('[data-editor=validate]').onclick=()=>work(async()=>{const snapshot=current(),result=await inspect(snapshot);if(!valid(snapshot))return;show(result.valid?`YAML syntax is valid · ${result.documents.length} document(s). Server admission still requires Validate.\n${documentText(result)}`:result.errors.map(e=>`Document ${e.document}, line ${e.line}:${e.column} · ${e.message}`).join('\n'));});
    controls.querySelector('[data-editor=format]').onclick=()=>work(async()=>{if(editor.readOnly)return show('This manifest is read-only.');const snapshot=current(),result=await invoke('editor:format',{text:snapshot.text});if(!valid(snapshot)||editor.value!==snapshot.text)return;editor.value=result.text;editor.dispatchEvent(new Event('input'));show(`Formatted ${result.documents.length} YAML document(s). Review the diff before applying.`);});
    controls.querySelector('[data-editor=outline]').onclick=()=>work(async()=>{const snapshot=current(),result=await inspect(snapshot);if(valid(snapshot))show(documentText(result)+(result.errors.length?'\n\n'+result.errors.map(e=>`Line ${e.line}: ${e.message}`).join('\n'):''));});
    controls.querySelector('[data-editor=diff]').onclick=()=>work(async()=>{const snapshot=current(),result=await invoke('editor:diff',{original:opts.original?.()||'',modified:snapshot.text});if(valid(snapshot))show(result.text);});
    controls.querySelector('[data-editor=explain]').onclick=()=>work(async()=>{const snapshot=current();if(typeof opts.demo==='function'?opts.demo():opts.demo)return show('Demo mode: schema lookup does not contact a cluster.');if(!snapshot.context||!snapshot.resource)return show('Choose an existing resource before looking up its Kubernetes schema.');const result=await invoke('editor:explain',{context:snapshot.context,resource:snapshot.resource,path:field.value.trim()});if(valid(snapshot))show(result.text);});
    async function complete(){const snapshot=current(),position=editor.selectionStart,path=fieldPathAtCursor(snapshot.text,position);if(editor.readOnly)return show('This manifest is read-only.');if(typeof opts.demo==='function'?opts.demo():opts.demo)return show('Demo mode: use a live context for schema-based completion.');const result=await inspect(snapshot);if(!valid(snapshot))return;const line=snapshot.text.slice(0,position).split('\n').length;const document=result.documents.find(d=>d.startLine<=line&&d.endLine>=line)||result.documents[0];if(!document?.apiVersion||!document?.kind)return show('Add apiVersion and kind before requesting completion.');const key=JSON.stringify([snapshot.context,document.apiVersion,document.kind]);if(schemaKey!==key){schemaCache=await invoke('editor:schema',{context:snapshot.context,apiVersion:document.apiVersion,kind:document.kind});schemaKey=key;}if(!valid(snapshot)||editor.value!==snapshot.text)return;const candidates=schemaCache.fields.filter(f=>{const split=f.path.lastIndexOf('.');return (split<0?'':f.path.slice(0,split))===path.path&&f.name.startsWith(path.prefix);}).slice(0,40);completions.innerHTML=candidates.map((item,index)=>`<button type="button" data-index="${index}" title="${escape(item.description)}">${escape(item.name)} · ${escape(item.type)}${item.required?' · required':''}</button>`).join('');completions.querySelectorAll('button').forEach(button=>button.onclick=()=>{if(!valid(snapshot)||editor.value!==snapshot.text)return;const item=candidates[Number(button.dataset.index)],insert=item.name+': ';editor.setRangeText(insert,path.start,position,'end');editor.dispatchEvent(new Event('input'));editor.focus();completions.innerHTML='';show(item.description||item.path);});show(candidates.length?`${candidates.length} fields from ${document.apiVersion} ${document.kind}. Select one to insert.`:'No matching immediate fields at this indentation. Use Explain field for explicit paths.');}
    controls.querySelector('[data-editor=complete]').onclick=()=>work(complete);const keydown=event=>{if(event.ctrlKey&&event.code==='Space'){event.preventDefault();work(complete);}};editor.addEventListener('keydown',keydown);
    const handle={controls,output,clear(){output.textContent='';completions.innerHTML='';},dispose(){editor.removeEventListener('keydown',keydown);controls.remove();completions.remove();output.remove();attached.delete(editor);}};attached.set(editor,handle);return handle;
  }
  const tableSorts = new WeakMap();
  const resourceSortPreferences = new Map();
  function tableSort(container, storageKey) {
    const key = JSON.stringify([container.dataset.sortContext, storageKey, container.dataset.pageFilter]);
    const previous = tableSorts.get(container);
    if (previous?.key === key) return previous;
    // Keep the sort choice across navigation. Row ranks belong only to the active result set.
    if (previous?.resourceKey && previous.index !== null) {
      resourceSortPreferences.set(previous.resourceKey, {index: previous.index, direction: previous.direction});
    } else if (previous?.resourceKey) {
      resourceSortPreferences.delete(previous.resourceKey);
    }
    const resourceKey = container.id === 'resource-table'
      ? JSON.stringify([container.dataset.sortContext, storageKey]) : null;
    // Changing filters starts a fresh result set; switching tables restores its last sort.
    const restored = previous?.resourceKey === resourceKey ? null : resourceSortPreferences.get(resourceKey);
    const state = {key, resourceKey, index: null, direction: 1, ...restored};
    tableSorts.set(container, state);
    return state;
  }
  function enhanceTable(container,opts={}){const table=container?.querySelector('table');if(!table||table.dataset.productivity==='true')return;styles();table.dataset.productivity='true';const headers=[...table.tHead?.rows[0]?.cells||[]],body=table.tBodies[0];if(!headers.length||!body)return;const tools=document.createElement('div');tools.className='table-tools';const columns=document.createElement('details');columns.className='table-columns';columns.innerHTML='<summary>Columns</summary><div></div>';{columns.classList.add('node-column-picker');columns.querySelector('summary').textContent='⋮';columns.querySelector('summary').setAttribute('aria-label',opts.pickerLabel||'Choose columns');columns.addEventListener('toggle',()=>{if(!columns.open)return;const rect=columns.querySelector('summary').getBoundingClientRect(),menu=columns.querySelector('div');menu.style.position='fixed';menu.style.top=Math.min(rect.bottom+5,window.innerHeight-180)+'px';menu.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-240))+'px';menu.style.maxHeight=Math.max(120,window.innerHeight-rect.bottom-20)+'px';});}tools.append(columns);const exportButton=document.createElement('button');exportButton.type='button';exportButton.className='text-button';exportButton.textContent='Export CSV';tools.append(exportButton);const status=document.createElement('span');status.className='table-tool-status';tools.append(status);table.insertAdjacentElement('beforebegin',tools);
    let visible=headers.map((_,i)=>opts.defaultVisible?.[i]??true);try{const saved=JSON.parse(localStorage.getItem('el-d90-columns:'+opts.storageKey)||'null');if(Array.isArray(saved)&&saved.length===headers.length&&saved.every(v=>typeof v==='boolean'))visible=saved;}catch{}
    const widthKey='el-d90-column-widths:'+opts.storageKey,keys=headers.map((h,i)=>h.dataset.resourceColumn||h.dataset.nodeColumn||h.dataset.podColumn||h.textContent.trim()||String(i));let savedWidths={};try{const value=JSON.parse(localStorage.getItem(widthKey)||'{}');if(value&&typeof value==='object'&&!Array.isArray(value))savedWidths=value;}catch{}
    let colgroup=table.querySelector('colgroup');
    if(!colgroup){
      colgroup=document.createElement('colgroup');
      headers.forEach(()=>colgroup.append(document.createElement('col')));
      table.prepend(colgroup);
    }
    const cols=[...colgroup.children];
    const defaultWidth=(key,i)=>opts.columnWidths?.[key]??(i===0?260:key==='actions'?64:key==='age'?85:145);
    const clamp=n=>Math.max(8,Math.min(10000,n));
    const widths=keys.map((key,i)=>Number.isFinite(savedWidths[key])?clamp(savedWidths[key]):defaultWidth(key,i));
    const persistWidths=()=>{if(opts.storageKey)try{localStorage.setItem(widthKey,JSON.stringify(Object.fromEntries(keys.map((key,i)=>[key,widths[i]]))));}catch{}};
    const visibleWidth=()=>widths.reduce((sum,width,i)=>sum+(visible[i]?width:0),0);
    const applyWidths=()=>{
      const total=visibleWidth();
      cols.forEach((col,i)=>{
        col.style.width=(widths[i]/total*100)+'%';
        col.hidden=!visible[i];
      });
      headers.forEach((header,i)=>header.querySelector('.column-resizer')?.setAttribute('aria-valuenow',String(Math.round(widths[i]/total*100))));
    };
    const resize=(index,pixels)=>{
      const remaining=visibleWidth()-widths[index];
      const available=table.getBoundingClientRect().width;
      if(!remaining||!available)return;
      const minShare=Math.min(0.04,0.5/visible.filter(Boolean).length);
      const share=Math.max(minShare,Math.min(0.85,pixels/available));
      widths[index]=clamp(remaining*share/(1-share));
      applyWidths();
    };
    const reset=index=>{widths[index]=defaultWidth(keys[index],index);applyWidths();persistWidths();};
    const cellValue=cell=>cell?.dataset.value??cell?.textContent.trim()??'';
    const apply=()=>{applyWidths();for(const row of table.rows)[...row.cells].forEach((cell,index)=>cell.hidden=!visible[index]);try{if(opts.storageKey)localStorage.setItem('el-d90-columns:'+opts.storageKey,JSON.stringify(visible));}catch{}};
    const sortState = tableSort(container, opts.storageKey);
    function markSort() {
      headers.forEach(header => header.removeAttribute('aria-sort'));
      headers[sortState.index]?.setAttribute('aria-sort', sortState.direction === 1 ? 'ascending' : 'descending');
    }
    function applySort(preserveOrder) {
      const {index, direction, order} = sortState;
      if (index === null) return;
      const rows = [...body.rows];
      const compare = opts.rowComparators?.[index];
      if (compare) rows.sort((a, b) => compare(Number(a.dataset.index), Number(b.dataset.index), direction));
      else {
        const rank = preserveOrder && order && opts.rowKey ? new Map(order.map((key, i) => [key, i])) : null;
        rows.sort((a, b) => rank
          ? (rank.get(opts.rowKey(a)) ?? Infinity) - (rank.get(opts.rowKey(b)) ?? Infinity)
          : cellValue(a.cells[index]).localeCompare(cellValue(b.cells[index]), undefined, {numeric:true,sensitivity:'base'}) * direction);
      }
      rows.forEach(row => body.append(row));
      if (opts.rowKey) sortState.order = rows.map(opts.rowKey);
      markSort();
    }
    headers.forEach((header,index)=>{const label=header.textContent.trim()||'Actions';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=visible[index];checkbox.setAttribute('aria-label','Show '+label+' column');if(opts.lockedColumns?.includes(index)){visible[index]=true;checkbox.checked=true;checkbox.disabled=true;}const wrapper=document.createElement('label');wrapper.append(checkbox,document.createTextNode(label));columns.querySelector('div').append(wrapper);checkbox.onchange=()=>{if(!checkbox.checked&&visible.filter(Boolean).length===1){checkbox.checked=true;return;}visible[index]=checkbox.checked;apply();};if(!header.textContent.trim())return;const button=document.createElement('button');button.type='button';button.className='sort-column';button.textContent=label+' ↕';button.title=label;
      if(opts.compactHeaders){
        const compact={Namespace:'NS', 'CPU Usage':'CPU', 'Memory Usage':'Mem', 'Metrics Coverage':'Cov.', Desired:'Des.', Updated:'Upd.', Available:'Avail.', Conditions:'Cond.', Images:'Img.', Suspended:'Susp.', 'Active Jobs':'Active', 'Last Schedule':'Last run', 'Time Zone':'Zone'};
        button.setAttribute('aria-label',label);
        button.classList.add('resource-heading');
        const full=document.createElement('span');
        full.textContent=button.textContent;
        button.replaceChildren(full);
        button.dataset.short=compact[label]||label;
      }
      header.textContent='';header.append(button);button.onclick=()=>{
      const direction=sortState.index===index?-sortState.direction:1;
      sortState.index=index;
      sortState.direction=opts.onSort?.(index,direction)??direction;
      if (!opts.onSort) applySort(false);
      else markSort();
    };});
    if (!opts.onSort) applySort(opts.preserveOrder);
    headers.forEach((header,index)=>{const handle=document.createElement('span'),label=header.querySelector('.sort-column')?.textContent.replace(' ↕','')||header.textContent||'Actions';header.style.position='relative';handle.className='column-resizer';handle.tabIndex=0;handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-label','Resize '+label+' column');handle.setAttribute('aria-valuemin','0');handle.setAttribute('aria-valuemax','100');handle.title='Drag to resize; arrow keys adjust; double-click to reset';header.append(handle);
      handle.onclick=event=>event.stopPropagation();handle.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();event.stopPropagation();const start=event.clientX,width=header.getBoundingClientRect().width;handle.setPointerCapture(event.pointerId);handle.classList.add('is-resizing');const move=e=>{resize(index,width+e.clientX-start);};const end=()=>{handle.classList.remove('is-resizing');handle.removeEventListener('lostpointercapture',end);handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);persistWidths();};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);handle.addEventListener('lostpointercapture',end);};handle.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home'].includes(event.key))return;event.preventDefault();event.stopPropagation();if(event.key==='Home'){reset(index);return;}resize(index,header.getBoundingClientRect().width+(event.key==='ArrowRight'?1:-1)*(event.shiftKey?50:10));persistWidths();};handle.ondblclick=event=>{event.preventDefault();event.stopPropagation();reset(index);};
    });
    exportButton.onclick=async()=>{const indexes=headers.map((_,i)=>i).filter(i=>visible[i]&&headers[i].textContent.trim());const data=opts.exportRows?opts.exportRows():[...body.rows].filter(row=>!row.classList.contains('virtual-spacer')).map(row=>[...row.cells].map(cellValue));const rows=[[...indexes.map(i=>headers[i].textContent.replace(/[↕↑↓]/g,'').trim())],...data.map(row=>indexes.map(i=>row[i]??''))];try{await opts.onExport?.(serializeRows(rows));status.textContent=`Exported ${data.length} rows.`;}catch(error){status.textContent=error.message||String(error);}};apply();return {tools,apply};
  }
  return {attachEditor,enhanceTable,tableSort,csvCell,serializeRows,fieldPathAtCursor};
});
