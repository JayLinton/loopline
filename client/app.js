const $ = id => document.getElementById(id)
const safe = val => String(val??'').replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x])
function svg(name,size=20){
 return `<svg class="icon i-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true">${icons[name]}</svg>`
}
function button(action,icon,label,size=21,css='',extra=''){
 return `<button class="ib ${css}" data-do="${action}" title="${safe(label)}" aria-label="${safe(label)}" ${extra}>${svg(icon,size)}</button>`
}
const monogram=`<svg class="mori" viewBox="0 0 100 100" aria-hidden="true"><path fill="var(--echo)" d="M9 69C25 62 58 34 60 17C61 9 49 12 39 27C23 52 25 80 49 78C67 77 83 55 79 46C77 41 68 48 63 56C49 77 56 103 90 60C93 56 98 59 95 64C70 109 34 99 52 58C61 38 80 29 86 42C94 58 72 84 49 85C14 87 11 52 32 23C47 2 71 1 68 20C65 40 31 68 13 77C7 80 3 72 9 69Z"/></svg>`
const providers=[]
const modelId=id=>providers[id.split('.')[0]].models[id.split('.')[1]]
const modelName=id=>id?displayName(modelProvider(id),+id.split('.')[1]):tr('添加服务商')
const modelProvider=id=>providers[id.split('.')[0]]
let uid=0
function conversation(id,title,group,ask,reply,model='0.0',pic='',saved=false){
 return {id,title,group,model,web:true,messages:ask?[{role:'me',text:ask,pic},{role:'ai',text:reply,model,saved}]:[],draft:'',pic:''}
}
let chats=[conversation(++uid,tr('新对话'),tr('今天'),'','','')]
let active=chats[0], preferred='', theme='auto', font=16, showTools=true, enterSend=true, job=null
const mobile=matchMedia('(max-width: 800px)')
const app=$('app'), scrollArea=$('reading'), input=$('prompt'), sheet=$('sheet'), overlay=$('overlay')
let safeTop=0,safeBottom=0,keyboard=0,dockMotion,threadMotion
const visibleHeight=()=>innerHeight-keyboard
window.applySafeArea=([top,bottom,ime,pixels=0])=>{
 const dock=document.querySelector('footer'),thread=$('thread')
 const animate=keyboard!==pixels/devicePixelRatio&&overlay.hidden&&!app.classList.contains('drawer')&&
  dock.offsetHeight&&!!$('bar').firstChild&&!matchMedia('(prefers-reduced-motion: reduce)').matches
 const from=animate?$('composer').getBoundingClientRect().bottom:0
 const oldY=animate?thread.getBoundingClientRect().top:0
 dockMotion?.cancel()
 threadMotion?.cancel()
 app.classList.remove('keyboardMoving')
 keyboard=pixels/devicePixelRatio
 app.style.setProperty('--keyboard',keyboard+'px')
 app.classList.toggle('ime',!!ime)
 safeTop=top/devicePixelRatio
 safeBottom=bottom/devicePixelRatio
 app.style.setProperty('--safe-top',safeTop+'px')
 app.style.setProperty('--safe-bottom',safeBottom+'px')
 if($('bar').firstChild)syncDock()
 if(!overlay.hidden)requestAnimationFrame(()=>{placeModels();placeMenu()})
 if(!animate)return
 const offset=from-$('composer').getBoundingClientRect().bottom
 const delta=oldY-thread.getBoundingClientRect().top
 const timing={duration:ime?210:175,easing:'cubic-bezier(.2,0,.16,1)'}
 const shift=(el,y)=>el.animate([{transform:'translate3d(0,'+y+'px,0)'},{transform:'translate3d(0,0,0)'}],timing)
 app.classList.add('keyboardMoving')
 dockMotion=shift(dock,offset)
 if(Math.abs(delta)>1)threadMotion=shift(thread,delta)
 dockMotion.onfinish=()=>{
  app.classList.remove('keyboardMoving')
  scrolling()
 }
}
window.applySafeArea(JSON.parse(Mori.safeArea()))
// Keep auto only as a legacy backup value and an internal "omit parameter" sentinel.
const levels=Object.fromEntries(Object.entries({
 auto:'',off:'Off',minimal:'Minimal',low:'Low',medium:'Medium',high:'High',xhigh:'Extra',max:'Max'
}).map(([key,label])=>[key,{name:label,label}]))
const byModel=new Map()
const effortOrder=['off','minimal','low','medium','high','xhigh','max']
function reportedEfforts(m){
 const cap=m.capabilities||{}
 const raw=m.supported_reasoning_efforts??m.supportedReasoningEfforts??m.reasoning_efforts??m.reasoning_effort_levels??
  m.supported_reasoning_levels??m.supportedThinkingLevels??m.thinkingLevels??m.reasoning_effort??
  cap.reasoning_effort??cap.effort??cap.reasoning?.efforts??cap.thinking?.levels
 const values=Array.isArray(raw)?raw:raw?.levels??raw?.values??raw?.enum??raw
 const entries=Array.isArray(values)?values:values&&typeof values==='object'?
   Object.keys(values).filter(key=>values[key]===true||values[key]?.supported===true):[]
 const found=entries.map(x=>String(x?.reasoning_effort??x?.effort??x?.value??x?.level??x).toLowerCase())
  .map(x=>['none','disabled'].includes(x)?'off':x==='automatic'?'auto':x)
 const types=cap.thinking?.types
 if(types?.disabled?.supported===true)found.push('off')
 const steps=effortOrder.filter(key=>found.includes(key))
 if(steps.length)return steps
 if(raw===false||raw?.supported===false||m.thinking===false||cap.reasoning===false||
    Array.isArray(values)&&!values.length)return []
 if(Array.isArray(m.supported_parameters)&&!m.supported_parameters.some(x=>['reasoning_effort','reasoning','thinking'].includes(x)))return []
}
const mediaDirectory=new Map(),directory=new Map(),directoryNames=new Map()
let directoryPending=0
function ensureDirectory(...items){
 const keys=new Set()
 for(const p of items)for(const k of p.available){
  if(p.names?.[k]&&p.efforts?.[k]&&p.media?.[k]?.input&&p.media?.[k]?.output)continue
  const id=p.models[k].trim().toLowerCase()
  if(id.length<=256)keys.add(id)
  keys.add(id.split('/').pop().slice(0,256))
 }
 if(!keys.size)return
 directoryPending++
 Mori.loadDirectory(JSON.stringify([...keys]))
}
window.receiveDirectory=(raw,refresh=false)=>{
 if(!refresh&&directoryPending)directoryPending--
 const entries=Object.entries(JSON.parse(raw))
 const frame=stack.at(-1)
 const oldName=frame?.name==='detail'?displayName(frame.draft,frame.id):null
 for(const [id,entry] of entries){
  if(entry.name)directoryNames.set(id,entry.name)
  if(entry.modalities)mediaDirectory.set(id,reportedMedia(entry))
  const steps=reportedEfforts({reasoning_efforts:Array.isArray(entry)?entry:entry.steps})
  if(steps)directory.set(id,steps)
 }
 if(active.model&&$('model')?.querySelector('strong')?.textContent!==modelName(active.model))renderBar()
 renderEffort()
 if(frame?.name==='detail'&&$('alias')){
  const el=$('alias'),name=displayName(frame.draft,frame.id)
  if(el.value===oldName&&!el.dataset.edited&&name!==oldName)el.value=name
  el.placeholder=automaticName(frame.draft,frame.id)
  sheet.querySelector('.modelIdentity h2').textContent=name
  refreshFields(frame)
 }
 if(frame?.name==='selection'&&$('findModels'))catalogRows(frame)
 if(frame?.name==='provider'&&$('draftSummary'))refreshDraft(frame.draft)
 if(frame?.name==='models'&&$('results'))for(const row of $('results').querySelectorAll('[data-do^="pick:"]')){
  const key=row.dataset.do.slice(5)
  row.querySelector('.name').textContent=modelName(key)
  row.setAttribute('aria-label',fullModelName(key))
 }
 if(frame?.name==='effort'){
  if(modelSteps().length<2)closeAll()
  else drawSheet()
 }
}
function effortInfo(p,k,custom=p.customEfforts?.[k]){
 if(custom)return {steps:custom,source:tr('自定义')}
 if(p.efforts?.[k])return {steps:p.efforts[k],source:tr('服务商')}
 const id=p.models[k].trim().toLowerCase(), short=id.split('/').pop()
 const match=directory.get(id)??directory.get(short)
 if(match)return {steps:match,source:tr('在线目录')}
 return {steps:inferSteps(p,short),source:tr(directoryPending?'查询中…':'本地推断')}
}
function modelSteps(id=active.model){
 return id?effortInfo(modelProvider(id),id.split('.')[1]).steps:[]
}
function inferSteps(p,m){
 if(p.protocol==='gemini'){
  if(/^gemini-3-pro/.test(m))return ['low','high']
  if(/^gemini-3.*flash/.test(m))return ['minimal','low','medium','high']
  if(/^gemini-2\.5-pro|^gemini-[34]/.test(m))return ['low','medium','high']
  if(!/^gemini-2\.5/.test(m))return []
 }
 if(p.protocol==='anthropic'){
  if(/^claude-(opus|sonnet|haiku)-[5-9]|^claude-(fable|mythos)/.test(m))return ['low','medium','high','xhigh','max']
  if(/^claude-(opus|sonnet)-4-[7-9]/.test(m))return ['off','low','medium','high','xhigh','max']
  if(/^claude-(opus|sonnet)-4-6/.test(m))return ['off','low','medium','high','max']
 }
 if(/^(gpt-4|text-embedding|whisper|dall-e)/.test(m))return []
 if(/^o[134]/.test(m))return ['low','medium','high']
 if(/^gpt-5\.[2-9]/.test(m))return ['off','low','medium','high','xhigh']
 if(/^gpt-5(-mini|-nano)?$/.test(m))return ['minimal','low','medium','high']
 return ['off','low','medium','high']
}
function currentLevel(){
 const steps=modelSteps(),saved=byModel.get(active.model)
 return steps.includes(saved)?saved:['medium','high','low','minimal','xhigh','max','off'].find(key=>steps.includes(key))||'auto'
}
function renderEffort(){
 const key=currentLevel(),level=levels[key],button=$('effort')
 button.hidden=modelSteps().length<2
 button.dataset.level=key
 button.title=tr('思考强度 · ')+level.name
 button.setAttribute('aria-label',button.title)
 button.textContent=level.label
}
// Keep the pre-resize reading position even when Android delivers the IME inset late.
let readingHeight=0,followingLatest=true
const bottomGap=()=>scrollArea.scrollHeight-scrollArea.scrollTop-scrollArea.clientHeight
function syncDock(){
 const height=scrollArea.clientHeight
 const pinned=followingLatest&&(readingHeight!==height||bottomGap()<4)
 readingHeight=height
 app.style.setProperty('--reserve',document.querySelector('footer').offsetHeight+keyboard+'px')
 if(pinned&&active.messages.length)toBottom()
 scrolling()
}
const toBottom=(smooth=false)=>scrollArea.scrollTo({top:scrollArea.scrollHeight,behavior:smooth?'smooth':'instant'})
function scrolling(){
 refreshRail()
 if(app.classList.contains('keyboardMoving'))return
 const gap=bottomGap()
 $('main').classList.toggle('flatBackdrop',scrollArea.scrollHeight<=scrollArea.clientHeight+1)
 if(scrollArea.clientHeight===readingHeight)followingLatest=gap<4
 $('jump').hidden=gap<4
 $('bar').classList.toggle('scrolled',scrollArea.scrollTop>8)
}
function plain(m){return m.text}
let showTokens=true,folded=new Set()
function answerCount(m){
 if(!m.text||m.error)return ''
 const count=m.outputTokens??estimate({text:m.text+(m.reason||'')})
 return '<span class="answerCount">'+(m.outputTokens==null||m.estimated?'≈ ':'')+count.toLocaleString(language)+' Tokens</span>'
}
function actionBar(m,i){
 return `<div class="actions">${button('copy:'+i,'copy',tr('复制回复'),17)}${button('retry:'+i,'rotate-cw',tr('重新生成'),17)}${button('shareReply:'+i,'share',tr('分享回复'),17)}${button('message:'+i,'ellipsis',tr('更多操作'),19)}${answerCount(m)}</div>`
}
function message(m,i){
 const waiting=job?.msg===m
 const who=m.model && m.model!==active.model?`<div class="by">${modelLogo(modelId(m.model),16)}${safe(fullModelName(m.model))}</div>`:''
 return `<article data-msg="${i}" class="${m.role}">${m.role==='me'?
 (m.file?fileTag(m.file):'')+(m.pic?`<button data-do="zoom:${i}" aria-label="${tr('放大照片')}" class="photo"><img loading="lazy" decoding="async" src="${m.pic}" alt="${tr('对话中的照片')}"></button>`:'')+(m.text?`<div class="bubble" tabindex="0">${safe(m.text)}</div>`:''):
 who+`<div class="reply">${replyBody(m,i)}</div>${waiting?'':versionsBar(m,i)+actionBar(m,i)}`}</article>`
}
function renderThread(bottom=false){
 clearSelection()
 const empty=!active.messages.length&&!(active.parent&&active.model)
 $('thread').classList.toggle('empty',empty)
 $('thread').innerHTML=!active.model&&empty?`<div class="welcome firstRun">${monogram}<h1 class="wordmark">Loopline</h1>
  <h2>${tr('连接你的第一个模型')}</h2>
  <p>${tr('选择服务商，填入 API Key，再获取并选择模型。')}</p>
  <small>${tr('密钥在本机加密保存，模型费用由服务商收取。')}</small>
  ${active.pic||active.file||active.draft?'<p class="pendingShare">'+tr('草稿已保留，连接后可继续编辑')+'</p>':''}
  <button class="begin" data-do="providers">${tr('选择服务商')}${svg('chevron-right',17)}</button>
  <button class="restoreStart" data-do="backup">${svg('archive',16)}${tr('从备份恢复')}</button></div>`:empty?`<div class="welcome">${monogram}<h1 class="wordmark">Loopline</h1></div>`:active.messages.map(message).join('')
 if(active.start&&active.start<=active.messages.length){
  const next=$('thread').querySelector('[data-msg="'+active.start+'"]')
  if(next)next.insertAdjacentHTML('beforebegin',boundaryMark())
  else $('thread').insertAdjacentHTML('beforeend',boundaryMark())
 }
 buildRail()
 updateUsage()
 const origin=active.parent&&chats.find(c=>c.id===active.parent)
 if(origin)$('thread').insertAdjacentHTML('afterbegin',`<button class="origin" data-do="chat:${origin.id}">${svg('git-branch',15)}<span>${tr('返回原对话 · ')}${safe(origin.title)}</span></button>`)
 if(bottom)toBottom()
 scrolling()
}
const brandStroke='<svg viewBox="0 0 100 100" class="mori" aria-hidden="true"><path pathLength="100" d="M10 73C30 62 64 29 64 17C64 5 45 12 34 31C11 72 39 99 69 71C87 54 88 32 73 46C49 69 49 117 93 62" stroke="var(--echo)" stroke-width="8" stroke-linecap="round" fill="none"/></svg>'
const motionAllowed=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches
function renderBar(){
 const old=$('model'),oldName=old?.title,oldWidth=old?.offsetWidth
 $('main').classList.toggle('setup',!active.model)
 if(!active.model){
  $('bar').innerHTML=button('sidebar','menu',tr('会话列表'),21,'menu')+(active.messages.length?'<button id="model" data-do="models">'+tr('选择模型')+svg('chevron-down',14)+'</button>'+button('new','square-pen',tr('新建对话'),20):'')
  return
 }
 const model=safe(modelName(active.model))
 $('bar').innerHTML=button('sidebar','menu',tr('会话列表'),21,'menu')+`<button id="model" data-do="models" title="${model}" aria-label="${tr('切换模型，当前为')}${model}">${modelLogo(modelId(active.model),20)}<strong>${model}</strong>${svg('chevron-down',14)}</button>`+button('new','square-pen',tr('新建对话'),20)
 const pill=$('model')
 if(oldWidth&&oldName!==pill.title&&motionAllowed()){
  const dst=pill.offsetWidth
  pill.animate([{width:oldWidth+'px'},{width:dst+'px'}],{duration:245,easing:'cubic-bezier(.2,.8,.2,1)'})
  pill.querySelector('strong').animate([{opacity:0,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:210})
 }
 renderEffort()
}
function renderList(){
 const q=$('find').value.trim().toLowerCase()
 if(q){$('chats').innerHTML=searchResults(chats,q,true);return}
 let list=''
 for(const [key,label] of Object.entries({pinned:'置顶',today:'今天',yesterday:'昨天',week:'过去 7 天',older:'更早'})){
  const group=tr(label)
  const rows=chats.filter(c=>(messageCount(c)||c.parent||c.draft||c.pic||c.file)&&(c.pinned?tr('置顶'):dayGroup(c.updated||Date.now()))===group)
  if(!rows.length)continue
  const open=!folded.has(key)
  list+=`<h3><button data-do="fold:${key}" aria-expanded="${open}" aria-controls="bucket-${key}">${group}${svg('chevron-down',14)}</button></h3><div id="bucket-${key}" ${open?'':'hidden'}>`+rows.map(c=>`<div class="chatitem ${c===active?'selected':''}"><button data-do="chat:${c.id}" class="title" title="${safe(c.title)}">${safe(c.title)}</button>${button('options:'+c.id,'ellipsis',tr('管理对话'),18)}</div>`).join('')+'</div>'
 }
 $('chats').innerHTML=list||'<p class="hint">'+(q?tr('没有匹配的对话'):tr('还没有对话'))+'</p>'
 if(batch)batchUI()
}
function setChatSearch(on,refresh=true){
 if(app.classList.contains('searching')===on)return
 const box=$('sideTools').querySelector('.search')
 const list=$('chats')
 const motion=motionAllowed()&&box&&isSideOpen()
 const from=motion&&box.getBoundingClientRect(),top=motion&&list.getBoundingClientRect().top
 app.classList.toggle('searching',on)
 if(!on){
  $('find').blur()
  $('find').value=''
  $('clearFind').hidden=true
  if(refresh)renderList()
 }
 list.scrollTop=0
 if(motion&&from.width){
  const to=box.getBoundingClientRect()
  const time={duration:215,easing:'cubic-bezier(.2,.78,.18,1)'}
  box.animate([{transformOrigin:'left center',transform:'translate3d('+(from.left-to.left)+'px,'+(from.top-to.top)+'px,0) scaleX('+from.width/to.width+')'},{transformOrigin:'left center',transform:'none'}],time)
  list.animate([{transform:'translateY('+(top-list.getBoundingClientRect().top)+'px)',opacity:.38},{transform:'none',opacity:1}],time)
 }
}
function renderSide(withList=true){
 const query=$('find')?.value||''
 $('brand').innerHTML=monogram
 $('fold').innerHTML=button('sidebar','panel-left',tr('收起侧栏'),20)
 $('sideTools').innerHTML=`<div class="searchLine">${button('exitFind','chevron-left',tr('返回'),21,'exitFind')}<div class="search">${svg('search',17)}<input type="search" id="find" enterkeyhint="search" placeholder="${tr('搜索对话')}" aria-label="${tr('搜索对话')}">${button('clearFind','x',tr('清除搜索'),13,'clearFind','id="clearFind" hidden')}</div></div><button class="sideaction" data-do="new">${svg('square-pen',19)}${tr('新建对话')}</button><button class="sideaction" data-do="saved">${svg('bookmark',19)}${tr('收藏')}</button>`
 const find=$('find')
 find.value=query
 $('clearFind').hidden=!query
 find.onfocus=()=>setChatSearch(true)
 find.oninput=()=>{
  $('clearFind').hidden=!find.value
  $('chats').scrollTop=0
  renderList()
 }
 find.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)find.blur()}
 $('sideTools').querySelector('.search').onclick=e=>{if(!e.target.closest('button'))find.focus()}
 if(withList)renderList()
 sideFooter()
}
function sideFooter(){
 if(batch)return batchUI()
 const dark=document.documentElement.dataset.theme==='dark'
 $('sideEnd').innerHTML=`<button class="sideaction" data-do="settings">${svg('cog',21)}${tr('设置')}</button>${button('theme',dark?'sun':'moon',dark?tr('切换浅色'):tr('切换深色'),20)}`
}
function composer(){
 updateUsage()
 const draft=draftFor(active),{pic,file}=draft
 const generating=job?.chat===active, filled=!!(input.value.trim()||pic||file)
 $('editing').hidden=draft===active
 if(draft!==active)$('editing').innerHTML=svg('pencil',15)+'<details class="editImpact"><summary>'+tr('新建分支，保留原对话')+' · '+active.messages.slice(draft.index+1).length+'</summary>'+active.messages.slice(draft.index+1).map(m=>'<p>'+safe((m.text||tr('附件')).slice(0,72))+'</p>').join('')+'</details>'+button('cancelEdit','x',tr('取消编辑'),17)
 $('submit').innerHTML=generating?'<button class="ib send" data-do="stop" aria-label="'+tr('停止生成')+'"><span class="stop"></span></button>':button('send','arrow-up',tr('发送'),21,'send',filled?'':'disabled')
 $('attachment').hidden=!pic&&!file
 $('attachment').innerHTML=(pic?`<img src="${pic}" alt="${tr('待发送照片')}">${button('clearPic','x',tr('移除图片'),15)}`:'')+(file?fileTag(file,true):'')
 input.style.height='24px'
 input.style.height=(input.value?Math.min(112,input.scrollHeight):24)+'px'
 syncDock()
}
function applyLook(){
 const mode=theme==='auto'?(Mori.systemDark()?'dark':'light'):theme
 Mori.theme(mode==='dark',theme)
 document.documentElement.dataset.theme=mode
 document.documentElement.style.setProperty('--body',font+'px')
 document.querySelector('meta[name="theme-color"]').content=mode==='dark'?'#111214':'#fdfdfd'
 app.classList.toggle('hideActions',!showTools)
 app.classList.toggle('hideTokens',!showTokens)
 sideFooter()
}
function sidebar(on){
 if(!on&&batch)endBatch()
 if(!on)setChatSearch(false)
 if(on&&!$('chats').hasChildNodes())renderList()
 if(mobile.matches)document.activeElement?.blur()
 drawerMotion.reset(on)
 app.classList.toggle(mobile.matches?'drawer':'collapsed',mobile.matches?on:!on)
 $('side').inert=!on
 $('main').inert=mobile.matches&&on
}
function choose(c,initial=false){
 if(c.toJSON){try{void c.messages}catch{return}}
 editing=null
 active=c
 setChatSearch(false,false)
 if(mobile.matches)sidebar(false)
 if(!overlay.hidden)closeAll()
 $('find').value=''
 input.value=c.draft
 renderBar()
 if(!initial||!mobile.matches)renderList()
 composer()
 renderThread(c.messages.length>2)
 $('chats').scrollTop=0
}
function createChat(initial=false){
 const blank=chats.find(c=>!c.parent&&!messageCount(c)&&!c.draft&&!c.pic&&!c.file)
 if(blank){blank.model=preferred;blank.web=true;return choose(blank,initial)}
 const c=conversation(++uid,tr('新对话'),tr('今天'),'','',preferred)
 chats.unshift(c)
 choose(c,initial)
}
