async function copyText(t,notice=tr('已复制')){
 try{await navigator.clipboard.writeText(t)}
 catch{
  const el=document.createElement('textarea')
  el.value=t
  el.style.cssText='position:absolute;opacity:0'
  document.body.append(el);el.select()
  const ok=document.execCommand('copy')
  el.remove()
  if(!ok)return notify(tr('无法访问剪贴板'))
 }
 notify(notice)
}
// Keep edits separate from the persisted draft until the request passes validation.
let editing=null
const draftFor=c=>editing?.chat===c?editing:c
function editMessage(index){
 if(job)return notify(tr('请先停止正在生成的回复'))
 const msg=active.messages[index]
 if(msg?.role!=='me')return
 editing={chat:active,index,draft:msg.text,pic:msg.pic||'',file:msg.file}
 input.value=editing.draft
 composer()
 input.focus()
 input.setSelectionRange(input.value.length,input.value.length)
}
function cancelEdit(){
 editing=null
 input.value=active.draft
 composer()
}
function forkChat(end){
 const fork=conversation(++uid,tr('分支 · ')+active.title.replace(/^(?:分支|Branch) · /,'').slice(0,53),tr('今天'),'','',active.model)
 fork.start=Math.min(active.start||0,end)
 fork.compress=active.compress
 fork.web=active.web
 fork.parent=active.id
 fork.updated=Date.now()
 fork.messages=active.messages.slice(0,end).map(msg=>({...msg,saved:false}))
 return fork
}
function send(){
 if(!usable(active.model))return push("models")
 if(job&&job.chat!==active)return notify(tr('其他对话正在生成回复'))
 if(job?.chat===active)return
 const text=input.value.trim(),{pic,file}=draftFor(active)
 if(!text&&!pic&&!file)return
 stream(-1,{role:'me',text,pic,file,origin:originFor(active.model)})
}
function appendInput(msg){
 const {text,file}=msg
 if(!active.messages.length&&!active.parent)active.title=text.slice(0,24)||file?.name||tr('图片对话')
 active.messages.push(msg)
 delete active.file
 active.draft=active.pic=input.value=''
 active.updated=Date.now()
 chats=[active,...chats.filter(c=>c!==active)]
 renderList()
}
function setDraft(t){
 input.value=draftFor(active).draft=t
 composer();input.focus()
}
function updatePic(p){
 draftFor(active).pic=p;composer();scheduleSave()
}
function isSideOpen(){return mobile.matches?app.classList.contains('drawer'):!app.classList.contains('collapsed')}
function handle(action){
 const [a,id,idx]=action.split(':')
 const c=chats.find(row=>row.id===+id)
 const m=active.messages[id]
 switch(a){
 case 'removeStar':{
  const old=looseStars.splice(+id,1)
  if(persist())back()
  else looseStars.splice(+id,0,...old)
  break
 }
 case 'syncRun':startSync(id);break
 case 'syncForget':flag('syncAuto','0');flag('syncLog','[]');flag('syncPending','0');Mori.syncInfo(true);drawSheet();break
 case 'syncPick':pickSync(id,idx);break
 case 'syncCancel':syncChanged();break
 case 'searchMode':{
  stack.at(-1).searchMode=id
  for(const b of sheet.querySelectorAll('[data-do^="searchMode:"]'))b.setAttribute('aria-pressed',b.dataset.do===action)
  break
 }
 case 'compression':{
  const old=compression
  compression=id
  if(!persist())compression=old
  drawSheet();updateUsage();break
 }
 case 'sharing':{
  const old=sharing
  sharing=id
  if(!persist())sharing=old
  drawSheet();composer();break
 }
 case 'boundary':setStart(+id);break
 case 'version':switchVersion(+id,idx);break
 case 'hit':visitHit(c,+idx);break
 case 'copyPage':copyText(stack.at(-1).id);closeAll();break
 case 'externalPage':case 'previewPage':Mori.link(stack.at(-1).id,a==='previewPage');break
 case 'fold':{
  const group=$('bucket-'+id)
  const opening=folded.has(id)
 group.getAnimations().forEach(a=>a.cancel())
 group.hidden=false
 group.previousElementSibling.firstElementChild.setAttribute('aria-expanded',String(opening))
 if(opening)folded.delete(id)
 else folded.add(id)
 if(motionAllowed()){
  const frames=[{height:'0px',opacity:.2},{height:group.scrollHeight+'px',opacity:1}]
  const anim=group.animate(opening?frames:frames.reverse(),{duration:210,easing:'cubic-bezier(.22,.75,.22,1)'})
  anim.onfinish=()=>{group.hidden=folded.has(id)}
 }else group.hidden=!opening
  scheduleSave()
  break
 }
 case 'exitFind':setChatSearch(false);break
 case 'clearFind':$('find').value='';$('find').oninput();$('find').focus();break
 case 'sidebar':sidebar(!isSideOpen());break
 case 'back':back();break
 case 'dismiss':dismissSheet();break
 case 'keepEditing':$('providerConfirm').close();break
 case 'discardProvider':$('providerConfirm').close('discard');break
 case 'bottom':toBottom(true);break
 case 'chat':if(batch)startBatch(+id);else choose(c);break
 case 'batchStart':startBatch(+id);break
 case 'batchPin':case 'batchDelete':case 'batchExit':case 'batchAll':case 'batchConfirm':batchAction(a);break
 case 'shareReply':shareReply(m,id);break
 case 'cardPrev':renderCard(cardIndex-1);break
 case 'cardNext':renderCard(cardIndex+1);break
 case 'exportCard':exportImage(id);break
 case 'branch':{
  if(job?.chat===active&&active.messages.indexOf(job.msg)<=+id)return notify(tr('请等待这条回复生成完毕'))
  const edit=m.role==='me'
  const fork=forkChat(+id+(edit?0:1))
  if(edit){fork.draft=m.text;fork.pic=m.pic||'';fork.file=m.file}
  chats.unshift(fork)
  choose(fork)
  persist()
  if(edit&&fork.model)input.focus()
  break
 }
 case 'go':
  choose(c)
  scrollArea.querySelector(`[data-msg="${idx}"]`)?.scrollIntoView({block:'center'})
  break
 case 'new':createChat();break
 case 'family':{
  const choices=$('choices-'+id)
  const opening=choices.hidden
  if(opening&&!$('filter').value.trim()){
   for(const header of sheet.querySelectorAll('.family [aria-expanded="true"]')){
    const panel=$(header.getAttribute('aria-controls'))
    if(panel.querySelector('[aria-pressed="true"]'))continue
    panel.hidden=true
    header.setAttribute('aria-expanded','false')
   }
  }
  choices.hidden=!opening
  $('provider-'+id).setAttribute('aria-expanded',String(opening))
  if(opening)$('provider-'+id).scrollIntoView({block:'nearest'})
  break
 }
 case 'checkUpdate':checkUpdate();break
 case 'changes':showNotes();break
 case 'hideNotes':hideNotes();break
 case 'allNotes':Mori.openRepository('changes');break
 case 'brandDraw':if(motionAllowed()){
  const path=sheet.querySelector('.brandDraw path')
  path.getAnimations().forEach(a=>a.cancel())
  path.animate([{strokeDasharray:100,strokeDashoffset:100},{strokeDasharray:100,strokeDashoffset:0}],{duration:640,easing:'cubic-bezier(.35,.06,.22,1)'})
 }break
 case 'website':Mori.link('https://loopline.thelinai.com',false);break
 case 'github':Mori.openRepository(a);break
 case 'openRelease':if(latest?.version){flag('updateSeen',latest.version);refreshRelease()} if(/^[vV]?\d+\.\d+\.\d+$/.test(latest?.tag))Mori.link('https://github.com/JayLinton/loopline/releases/tag/'+latest.tag,false);else Mori.openRepository('changes');break
 case 'clearCache':confirmCache();break
 case 'cancelCache':$('cacheConfirm').close();break
 case 'confirmClear':$('cacheConfirm').close();measureStorage(true);break
 case 'rescan':measureStorage();break
 case 'month':changeMonth(+id);break
 case 'day':stack.at(-1).day=id;drawSheet();break
 case 'recover':recoverChat(+id);break
 case 'filter':openFilter(id);break
 case 'filterPick':pickFilter(+id);break
 case 'retention':showDays();break
 case 'hideDays':hideDays();break
 case 'editDays':dismissDays();break
 case 'presetDays':$('keepDays').value=id;refreshDays();break
 case 'saveDays':saveDays();break
 case 'confirmDays':saveDays(true);break
 case 'purge':confirmPurge(id);break
 case 'cancelPurge':$('purgeConfirm').close();break
 case 'purgeOK':purge();break
 case 'copyVersion':copyText('Loopline '+appVersion+' · Android',tr('已复制版本信息'));break
 case 'pick':
  if(stack.at(-1)?.id==='default'&&stack.at(-1).name==='models'){
   const previous=preferred
   preferred=id
   if(persist())back()
   else preferred=previous
   break
  }
  active.model=id
  renderBar();renderThread();closeAll()
  if(mobile.matches)sidebar(false)
  notify(tr('已切换到 ')+fullModelName(id));break
 case 'chooseWall':$('wallFile').click();break
 case 'clearWall':applyWallpaper(null);break
 case 'theme':
  theme=document.documentElement.dataset.theme==='dark'?'light':'dark';applyLook();break
 case 'look':theme=id;applyLook();drawSheet();break
 case 'font':font=+id;applyLook();drawSheet();break
 case 'toggle':
  if(id.startsWith('dav')){
   const el=sheet.querySelector('[data-do="toggle:'+id+'"]')
   el.setAttribute('aria-checked',String(el.getAttribute('aria-checked')!=='true'))
   if(id==='davAuto'){flag('syncAuto',el.getAttribute('aria-checked')==='true'?'1':'0');queueSync();break}
   if(id==='davapiKeys'&&el.getAttribute('aria-checked')==='true')setSyncToggle('providers',true)
   if(id==='davproviders'&&el.getAttribute('aria-checked')==='false')setSyncToggle('apiKeys',false)
   syncChanged();break
  }
  if(id==='web'){
   if(!canSearch(active.model))break
   toggleSearch()
   sheet.querySelector('[data-do="toggle:web"]').setAttribute('aria-checked',String(active.web))
   break
  }
  if(id==='skipMedia'||id==='skipKeys'){
   if(id==='skipMedia')skipMedia=!skipMedia
   else skipKeys=!skipKeys
   $('backupSize').innerHTML=backupInfo()
   sheet.querySelector('[data-do="toggle:'+id+'"]').setAttribute('aria-checked',String(id==='skipMedia'?skipMedia:skipKeys))
   break
  }
  if(id==='compress'){
   active.compress=active.compress===false
   updateUsage()
   sheet.querySelector('[data-do="toggle:compress"]').setAttribute('aria-checked',String(active.compress))
   break
  }
  if(id==='haptics')haptics=!haptics
  else if(id==='tools')showTools=!showTools
  else if(id==='tokens')showTokens=!showTokens
  else if(id==='background'){
   background=!background
   if(background)Mori.notifications()
  }else enterSend=!enterSend
  applyLook()
  sheet.querySelector('[data-do="toggle:'+id+'"]').setAttribute('aria-checked',String({haptics,tools:showTools,tokens:showTokens,background,enter:enterSend}[id]))
  break
 case 'language':
  languageMode=id
  language=resolveLanguage()
  applyLanguage()
  renderSide();renderBar();renderThread();composer()
  persist();back();break
 case 'preset':{
  const draft=presetDraft(id)
  if(stack.at(-1).name==='presets'){
   const prev=stack.at(-2)
   guardProviderExit(prev,()=>{
    cancelFetch(prev.draft)
    prev.draft=draft
    prev.initial=providerSettings(draft)
    prev.scroll=0
    back()
   })
  }else push('provider','add',{preset:draft})
  break
 }
 case 'resetName':$('alias').value=automaticName(stack.at(-1).draft,stack.at(-1).id);break
 case 'copyId':copyText(stack.at(-1).draft.models[stack.at(-1).id]);break
 case 'field':openField(id);break
 case 'fieldPick':toggleField(id,idx);break
 case 'resetFields':{
  const frame=stack.at(-1)
  handle('searchMode:auto')
  frame.media=frame.custom=null
  refreshFields(frame)
  break
 }
 case 'saveName':{
  const {draft,custom,media}=stack.at(-1)
  const mode=stack.at(-1).searchMode
  draft.customSearch??={}
  if(mode==='auto')delete draft.customSearch[id]
  else draft.customSearch[id]=mode==='yes'
  if(media)draft.customMedia[id]=media
  else delete draft.customMedia[id]
  if(custom)draft.customEfforts[id]=custom
  else delete draft.customEfforts[id]
  const name=$('alias').value.trim()
  if(!name||name===automaticName(draft,id))delete draft.aliases[id]
  else draft.aliases[id]=name
  back();break
 }
 case 'startup':{
  closeFilter()
  if(!Object.hasOwn(startupLabels,id)||startup===id)break
  const previous=startup
  startup=id
  if(!persist())startup=previous
  $('startup').querySelector('.value').textContent=tr(startupLabels[startup])
  break
 }
 case 'responses':{
  const d=stack.at(-1).draft
  d.responses=!d.responses
  sheet.querySelector('[data-do="responses"]').setAttribute('aria-checked',String(d.responses))
  break
 }
 case 'protocol':chooseProtocol(id);break
 case 'probe':fetchModels(stack.at(-1).draft,true);break
 case 'mergeBackup':case 'confirmRestore':{
  clearTimeout(timer)
  if(!(a==='mergeBackup'?mergeBackup():Mori.finishImport(true))){back();return notify(tr('恢复失败，原数据已保留'))}
  reviewBackup=null;closeAll();restore();applyLanguage();applyLook();renderSide();choose(active)
  notify(tr('已恢复备份'))
  break
 }
 case 'exportBackup':case 'importBackup':startBackup(a==='exportBackup');break
 case 'fetchModels':fetchModels(stack.at(-1).draft);break
 case 'editSelection':push('selection');break
 case 'checkModel':updateSelection(stack.at(-1),id);break
 case 'toggleAll':updateSelection(stack.at(-1));break
 case 'confirmSelection':{
  const {draft,checked}=stack.at(-1)
  if(!checked.size)return
  draft.selected=new Set(checked)
  back()
  break
 }
 case 'remove':{
  const p=providers[id]
  if(!p||$('providerConfirm'))break
  showDeleteDialog('provider',id,tr('删除服务商和密钥')+'？',p.label+tr(' 的对话记录会保留。'),'keepEditing','removeOK:'+id,tr('删除服务商'),app)
  break
 }
 case 'removeOK':$('providerConfirm')?.close();disableProvider(id,true);break
 case 'enable':guardProviderExit(stack.at(-1),()=>{
  const p=providers[id]
  if(p.missingKey||!p.selected.size)return notify(tr('请先填写密钥并选择模型'))
  if(commitProvider(+id,{...p,off:false},null))notify(tr('已启用'))
 });break
 case 'disable':guardProviderExit(stack.at(-1),()=>disableProvider(id));break
 case 'saveProvider':saveProvider(stack.at(-1).draft);break
 case 'pin':
  c.pinned=!c.pinned;renderList();closeAll();break
 case 'renameOK':
  if(!$('rename').value.trim())return notify(tr('请输入标题'))
  c.title=$('rename').value.trim()
  renderList();closeAll();break
 case 'delete':confirmDiscard(c);break
 case 'cancelDiscard':$('discardConfirm').close();break
 case 'deleteOK':
  if(!$('discardConfirm')?.open||$('discardConfirm').dataset.target!==id)return
  $('discardConfirm').close()
  discardChat(c)
  break
 case 'trace':{
  const el=$('thread').querySelector('[data-msg="'+id+'"] .reply')
  expanded.set(m,el.querySelector('button').getAttribute('aria-expanded')!=='true')
  el.innerHTML=replyBody(m,id)
  break
 }
 case 'copy':{
  const t=stack.at(-1)?.anchor?.thought?m.reason:plain(m)
  if(!overlay.hidden)closeAll()
  copyText(t);break
 }
 case 'selectText':{
  const anchor=stack.at(-1).anchor
  const source=$('thread').querySelector('[data-msg="'+id+'"] '+(anchor?.thought?'.thought':m.role==='me'?'.bubble':'.answer'))
  closeAll()
  beginSelection(source,anchor)
  break
 }
 case 'selectAll':getSelection().selectAllChildren(selectionRoot);layoutSelection();break
 case 'copyPart':case 'quotePart':{
  const text=getSelection().toString()
  clearSelection()
  if(!text)break
  if(a==='copyPart')copyText(text)
  else setDraft('「'+text+'」\n'+input.value)
  break
 }
 case 'save':{
  const y=scrollArea.scrollTop
  m.saved=!m.saved
  if(!overlay.hidden)closeAll()
  renderThread();scrollArea.scrollTop=y
  notify(m.saved?tr('已收藏'):tr('已取消收藏'));break
 }
 case 'continueReply':
  if(!job&&active.messages[+id]?.error)stream(+id,null,'',true)
  break
 case 'retry':
  if(!overlay.hidden)closeAll()
  stream(+id);break
 case 'reuse':closeAll();editMessage(+id);break
 case 'cancelEdit':cancelEdit();break
 case 'document':closeAll();$('documentInput').click();break
 case 'clearFile':replaceFile(draftFor(active));break
 case 'quote':closeAll();setDraft('「'+(plain(m).slice(0,90)||tr('图片'))+'」\n'+input.value);break
 case 'clearPic':discardImage(draftFor(active));composer();break
 case 'camera':case 'upload':closeAll();$(a).click();break
 case 'stop':stop();break
 case 'send':send();break
 default:push(a,id)
 }
}
async function wallpaperStore(value){
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('loopline-appearance',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('images')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result
   const tx=db.transaction('images',value===undefined?'readonly':'readwrite')
   const store=tx.objectStore('images')
   const req=value===undefined?store.get('chat'):value?store.put(value,'chat'):store.delete('chat')
   tx.oncomplete=()=>{db.close();resolve(value===undefined?req.result:value)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
async function wallpaperBlob(file){
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>15000000)throw Error()
 const bitmap=await createImageBitmap(file)
 try{
  const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(bitmap.width*scale))
  canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error()
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  return await new Promise((ok,fail)=>canvas.toBlob(blob=>blob?ok(blob):fail(),'image/jpeg',.88))
 }finally{bitmap.close()}
}
let wallUrl='',wallRevision=0
async function applyWallpaper(file){
 const id=++wallRevision
 try{
  const value=file?await wallpaperBlob(file):file
  if(id!==wallRevision)return
  const blob=await wallpaperStore(value)
  if(id!==wallRevision)return
  if(wallUrl)URL.revokeObjectURL(wallUrl)
  wallUrl=blob?URL.createObjectURL(blob):''
  $('main').classList.toggle('hasWallpaper',!!wallUrl)
  $('main').style.setProperty('--chat-wall',wallUrl?'url('+wallUrl+')':'none')
  if(stack.at(-1)?.name==='appearance')drawSheet()
 }catch{if(file!==undefined)notify(tr('请使用 15 MB 以内的 JPG、PNG 或 WebP 图片'))}
}
$('wallFile').onchange=e=>{
 const file=e.target.files[0]
 e.target.value=''
 if(file)applyWallpaper(file)
}
$('camera').onchange=$('upload').onchange=async e=>{
 const file=e.target.files[0]
 e.target.value=''
 try{
  if(!file)return
  if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>15*1024**2)return notify(tr('请选择 15 MB 以内的 JPG、PNG 或 WebP 照片'))
  const target=draftFor(active)
  const img=await createImageBitmap(file)
  const canvas=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(img.width,img.height))
  canvas.width=Math.max(1,img.width*scale);canvas.height=Math.max(1,img.height*scale)
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close()
  if(target!==draftFor(active)||!discardImage(target,canvas.toDataURL('image/jpeg',.9)))return
  composer()
  if(target===active)scheduleSave()
 }catch{notify(tr('无法打开这张图片'))}
 finally{if(e.target.id==='camera')Mori.photoRead()}
}
const drawerMotion=(()=>{
 const main=$('main'),side=$('side'),veil=$('veil')
 let frame=0,progress=0,width=0,start=0
 let restoreTimer
 function restoreGlass(){
  clearTimeout(restoreTimer)
  app.classList.remove('closing')
 }
 main.addEventListener('transitionend',e=>{
  if(e.target===main&&e.propertyName==='transform')restoreGlass()
 })
 function paint(){
  frame=0
  main.style.transform=veil.style.transform='translate3d('+progress*width+'px,0,0)'
  side.style.transform='translate3d('+(progress-1)*22+'%,0,0)'
  veil.style.opacity=progress
 }
 return {
  begin(){
   if(!$('chats').hasChildNodes())renderList()
   restoreGlass()
   width=side.getBoundingClientRect().width
   start=main.getBoundingClientRect().left/width
   app.classList.add('dragging')
  },
  drag(dx){
   progress=Math.min(1,Math.max(0,start+dx/width))
   if(!frame)frame=requestAnimationFrame(paint)
  },
  finish(dx,ms,wasOpen){
   // An interrupted transition changes the painted offset, never the gesture threshold.
   const distance=wasOpen?-dx:dx
   const commit=distance>=28||(distance>=12&&ms<=180&&distance>=ms*.20)
   return commit?!wasOpen:wasOpen
  },
  reset(open){
   const dragging=app.classList.contains('dragging')
   if(open||!mobile.matches)restoreGlass()
   else if(dragging||isSideOpen()){
    app.classList.add('closing')
    clearTimeout(restoreTimer)
    restoreTimer=setTimeout(restoreGlass,330)
   }
   if(!dragging)return
   cancelAnimationFrame(frame)
   frame=0
   app.classList.remove('dragging')
   main.style.transform=side.style.transform=veil.style.transform=veil.style.opacity=''
  }
 }
})()
let selectionRoot,dragEnd
function clearSelection(){
 if(!selectionRoot)return
 selectionRoot.classList.remove('selecting')
 selectionRoot=dragEnd=null
 $('selectionTools')?.remove()
 getSelection().removeAllRanges()
}
function textPoint(x,y){
 const hit=document.caretRangeFromPoint(x,y)
 if(hit&&hit.startContainer.nodeType===3&&selectionRoot.contains(hit.startContainer)&&!hit.startContainer.parentElement.closest('.snippet>div'))return hit
}
function beginSelection(source,{x,y}){
 if(!source?.textContent.trim())return
 selectionRoot=source
 source.classList.add('selecting')
 const sel=getSelection(),hit=textPoint(x,y)
 if(hit){
  sel.removeAllRanges()
  sel.addRange(hit)
  if(sel.modify){
   sel.modify('move','backward','word')
   sel.modify('extend','forward','word')
  }
 }
 if(!hit||!sel.toString().trim()||!source.contains(sel.anchorNode)||!source.contains(sel.focusNode))sel.selectAllChildren(source)
 $('main').insertAdjacentHTML('beforeend',`<div id="selectionTools"><div class="selectTools" role="toolbar" aria-label="${tr('选取文字')}"><button data-do="selectAll">${tr('全选')}</button><button data-do="quotePart">${tr('引用')}</button><button data-do="copyPart">${tr('复制')}</button></div>
  <span class="grip" data-edge="start"></span><span class="grip" data-edge="end"></span></div>`)
 const tools=$('selectionTools')
 tools.onpointerdown=e=>{
  e.preventDefault()
  const edge=e.target.dataset.edge
  if(!edge)return
  e.target.setPointerCapture(e.pointerId)
  dragEnd=edge
  layoutSelection()
 }
 tools.onpointermove=e=>{
  if(!dragEnd)return
  const start=dragEnd==='start'
  const hit=textPoint(e.clientX,e.clientY+(start?19:-19))
  if(!hit)return
  const range=getSelection().getRangeAt(0).cloneRange()
  if(start)range.setStart(hit.startContainer,hit.startOffset)
  else range.setEnd(hit.startContainer,hit.startOffset)
  if(!range.collapsed&&range.toString().trim()){
   getSelection().removeAllRanges()
   getSelection().addRange(range)
   layoutSelection()
  }
 }
 tools.onpointerup=tools.onpointercancel=()=>{dragEnd=null;layoutSelection()}
 layoutSelection()
}
function layoutSelection(){
 if(!selectionRoot)return
 const sel=getSelection()
 if(!selectionRoot.isConnected||sel.isCollapsed||!selectionRoot.contains(sel.anchorNode))return clearSelection()
 const rects=Array.from(sel.getRangeAt(0).getClientRects()).filter(r=>r.width&&r.height)
 if(!rects.length)return clearSelection()
 const top=$('bar').getBoundingClientRect().bottom,bottom=document.querySelector('footer').getBoundingClientRect().top||visibleHeight()
 const tools=$('selectionTools'),bar=tools.firstElementChild
 const first=rects[0],last=rects.at(-1)
 const place=(node,x,y)=>{
  node.hidden=!dragEnd&&(y<top||y>bottom)
  node.style.left=x+'px'
  node.style.top=y+'px'
 }
 place(tools.children[1],first.left,first.top)
 place(tools.children[2],last.right,last.bottom)
 bar.hidden=!!dragEnd||last.bottom<top||first.top>bottom
 if(bar.hidden)return
 const above=first.top-top>bar.offsetHeight+24
 const r=above?first:last
 bar.style.top=(above?first.top-24-bar.offsetHeight:Math.min(last.bottom+24,bottom-bar.offsetHeight-4))+'px'
 bar.style.left=Math.max(8,Math.min(innerWidth-bar.offsetWidth-8,(r.left+r.right-bar.offsetWidth)/2))+'px'
}
scrollArea.addEventListener('scroll',layoutSelection,true)
window.addEventListener('resize',layoutSelection)
let pressTimer,gesture,ignoreClick=0
function longMenu(target,x,y){
 if(!overlay.hidden||target.closest('.readbar'))return
 const item=target.closest('[data-msg]')
 if(item&&item.querySelector('.typing'))return
 const row=target.closest('.chatitem')
 if(!item&&!row)return
 getSelection()?.removeAllRanges()
 if(item){
  const r=target.getBoundingClientRect()
  push('message',item.dataset.msg,{x:x??r.left+r.width/2,y:y??r.top+r.height/2,more:!!target.closest('.actions'),thought:!!target.closest('.thought')})
 }
 else{
  if(!target.closest('.ib'))return startBatch(+row.querySelector('.title').dataset.do.slice(5))
  const trigger=row.querySelector('.ib')
  const r=trigger.getBoundingClientRect()
  push('options',trigger.dataset.do.split(':')[1],{x:x??r.left+r.width/2,y:y??r.top+r.height/2})
 }
}
app.addEventListener('contextmenu',e=>{
 if(!e.target.closest('[data-msg],.chatitem'))return
 e.preventDefault();clearTimeout(pressTimer)
 if(!selectionRoot)longMenu(e.target,e.clientX,e.clientY)
})
app.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.target.closest('#viewer,#rail'))return
 ignoreClick=0
 if(selectionRoot){
  if(e.target.closest('#selectionTools'))return
  clearSelection()
  if(e.target.closest('#reading')){ignoreClick=performance.now()+400;return}
 }
 const isHandle=e.target.closest('.grab,.nav,.notesHandle')&&!e.target.closest('button,.page')
 const horizontal=e.target.closest('pre,.table-scroll')
 const open=isSideOpen()
 const side=overlay.hidden&&!app.classList.contains('searching')&&mobile.matches&&(open
  ?!(e.target===document.activeElement&&e.target.matches('input')&&e.target.value)
  :!e.target.closest('textarea,input')&&(!horizontal||horizontal.scrollWidth<=horizontal.clientWidth))
 gesture={pointer:e.pointerId,started:e.timeStamp,
  panel:$('daysPanel')||$('notesPanel')||sheet,x:e.clientX,y:e.clientY,down:isHandle&&mobile.matches,open,side}
 if(e.pointerType==='touch'&&e.target.closest('[data-msg],.chatitem')){
  clearTimeout(pressTimer)
  pressTimer=setTimeout(()=>{
  longMenu(e.target,e.clientX,e.clientY);ignoreClick=performance.now()+400
  },450)
 }
})
app.addEventListener('pointermove',e=>{
 if(!gesture||gesture.pointer!==e.pointerId)return
 const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y
 if(Math.abs(dx)+Math.abs(dy)>9)clearTimeout(pressTimer)
 const threshold=gesture.open?6:9
 if(gesture.side&&!gesture.drag&&Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx))gesture.side=false
 const toward=gesture.open?-dx:dx
 if(gesture.side&&(gesture.drag||(toward>threshold&&toward>Math.abs(dy)*(gesture.open?1.05:1.3)))){
  if(!gesture.drag){
   gesture.drag=true
   drawerMotion.begin()
   app.setPointerCapture(e.pointerId)
   clearTimeout(pressTimer)
  }
  drawerMotion.drag(dx)
 }
 if(gesture.down&&dy>0)gesture.panel.style.transform=`translateY(${dy}px)`
})
function release(e){
 clearTimeout(pressTimer)
 if(!gesture||gesture.pointer!==e.pointerId)return
 const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y
 gesture.panel.style.transform=''
 if(e.type==='pointerup'){
  if(gesture.down&&dy>75){if($('daysDrawer'))hideDays();else if($('notesDrawer'))hideNotes();else dismissSheet();ignoreClick=performance.now()+200}
 }
 const swipe=gesture.side&&overlay.hidden&&Math.abs(dx)>Math.max(10,Math.abs(dy)*1.15)
 if(gesture.drag||swipe){
  sidebar(e.type==='pointerup'?drawerMotion.finish(dx,e.timeStamp-gesture.started,gesture.open):gesture.open)
  ignoreClick=performance.now()+300
 }
 gesture=null
}
window.addEventListener('pointercancel',release)
window.addEventListener('pointerup',release)
app.addEventListener('click',e=>{
 if(performance.now()<ignoreClick)return
 const b=e.target.closest('[data-do]')
 if($('filterMenu')&&!e.target.closest('#filterMenu,.statFilters,.modelField,#startup')){
  closeFilter()
  if(!b?.matches('[data-do^="saveName:"],[data-do="resetFields"]'))return
 }
 if(b&&readingAction(b))return
 if(b&&stack[0]?.name==='settings'&&haptics&&/^(responses$|(startup|sharing|compression|toggle|look|language|font|pick|protocol):)/.test(b.dataset.do)&&b.dataset.do!=='toggle:haptics')Mori.tick()
 if(b&&/^(message|options):/.test(b.dataset.do))return e.detail?longMenu(b,e.clientX,e.clientY):longMenu(b)
 const link=e.target.closest('.prose a')
 if(link){e.preventDefault();return linkMenu(link)}
 if(b&&!b.disabled){handle(b.dataset.do);if(/^(chat|go|new|pick|theme|look|font|toggle|strength|renameOK|pin|deleteOK|save|reuse|quote)(:|$)/.test(b.dataset.do))scheduleSave()}
})
input.oninput=()=>{
 const target=draftFor(active)
 target.draft=input.value
 composer()
 if(target===active)scheduleDraft(active)
}
document.addEventListener('keydown',e=>{
 if(e.isComposing)return
 if($('shareConfirm'))return
 if($('discardConfirm')?.open||$('providerConfirm')?.open)return
 if(e.key==='Escape'){
  if(selectionRoot)return clearSelection()
  if(!overlay.hidden)back()
  else if(app.classList.contains('searching')){e.preventDefault();setChatSearch(false)}
  else if(mobile.matches&&isSideOpen())sidebar(false)
  else if(editing)cancelEdit()
  else if(job)stop()
 }
 if(e.key==='Enter'&&e.target===input&&!e.shiftKey&&(enterSend||e.ctrlKey||e.metaKey)){e.preventDefault();send()}
 if(e.key==='Enter'&&e.target.id==='rename'){handle('renameOK:'+stack.at(-1).id);scheduleSave()}
 if(e.key==='Enter'&&e.target.matches('.bubble,.prose'))longMenu(e.target)
})
let hideJump
scrollArea.addEventListener('scroll',()=>{
 scrolling()
 clearTimeout(hideJump)
 $('jump').classList.remove('quiet')
 if(!job&&!$('jump').hidden)hideJump=setTimeout(()=>$('jump').classList.add('quiet'),1600)
},{passive:true})
const dockObserver=new ResizeObserver(syncDock)
window.addEventListener('resize',syncDock)
dockObserver.observe(scrollArea)
window.moriSystemChanged=()=>{
 applyLook()
 const resolved=resolveLanguage()
 if(language===resolved)return
 language=resolved
 applyLanguage()
 renderBar();renderSide();renderThread();composer()
 if(!overlay.hidden&&!transferring){
  const values=new Map([...sheet.querySelectorAll('input[id]')].map(el=>[el.id,el.value]))
  drawSheet()
  for(const [id,value] of values)if($(id)&&$(id).type!=='range'){
   $(id).value=value
   if($(id).type==='search')$(id).dispatchEvent(new Event('input'))
  }
 }
}
mobile.addEventListener('change',()=>{
 setChatSearch(false)
 app.classList.remove('collapsed','drawer')
 renderSide();sidebar(!mobile.matches)
 if(!overlay.hidden){$('main').inert=true;$('side').inert=true}
})
function applyLanguage(){
 document.documentElement.lang=language
 Mori.language(language)
 input.placeholder=tr('有什么想聊的？')
 input.setAttribute('aria-label',tr('消息'))
 $('veil').setAttribute('aria-label',tr('关闭侧栏'))
 $('side').setAttribute('aria-label',tr('会话列表'))
 $('jump').innerHTML=button('bottom','arrow-down',tr('回到最新消息'),19)
 $('plus').innerHTML=button('attach','plus',tr('添加附件'),23)
}
// Either the page or the encrypted store can finish first.
let launchComplete=false
function loadSavedDirectory(){
 if(!launchComplete&&mobile.matches)requestIdleCallback(()=>{if(!$('chats').hasChildNodes())renderList()},{timeout:600})
 launchComplete=true
 requestIdleCallback(()=>ensureDirectory(...providers.filter(p=>!p.off)),{timeout:1600})
}
window.startLoopline=()=>{
 if(!Mori.hasVault())return
 delete window.startLoopline
 restore()
 applyLanguage()
 applyLook()
 renderSide(false)
 if(!mobile.matches)sidebar(true)
 if(startup==='welcome')createChat(true)
 else choose(active,true)
 dockObserver.observe(document.querySelector('footer'))
 document.addEventListener('visibilitychange',()=>{if(document.hidden)persist()})
 Mori.ready()
 applyWallpaper()
}
window.startLoopline()
