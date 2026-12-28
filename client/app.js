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
const logo=(i,size=23)=>providerBadge(providers[i],size)
const modelId=id=>providers[id.split('.')[0]].models[id.split('.')[1]]
const modelName=id=>id?displayName(modelProvider(id),+id.split('.')[1]):tr('添加服务商')
const modelProvider=id=>providers[id.split('.')[0]]
let uid=0
function conversation(id,title,group,ask,reply,model='0.0',pic='',saved=false){
 return {id,title,group,model,messages:ask?[{role:'me',text:ask,pic},{role:'ai',text:reply,model,saved}]:[],draft:'',pic:''}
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
const levels={
 minimal:{get name(){return tr('极低')},get label(){return tr('极低')}},
 xhigh:{get name(){return tr('极高')},get label(){return tr('极高')}},
 max:{get name(){return tr('最高')},get label(){return tr('最高')}},
 auto:{get name(){return tr('自动')},get label(){return tr('自动思考')}},
 off:{get name(){return tr('关闭')},get label(){return tr('快速回答')}},
 low:{get name(){return tr('低')},get label(){return tr('轻度思考')}},
 medium:{get name(){return tr('中')},get label(){return tr('标准思考')}},
 high:{get name(){return tr('高')},get label(){return tr('深度思考')}}
}
const byModel=new Map()
const effortOrder=['auto','off','minimal','low','medium','high','xhigh','max']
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
 if(types?.adaptive?.supported===true)found.push('auto')
 if(types?.disabled?.supported===true)found.push('off')
 const steps=effortOrder.filter(key=>found.includes(key))
 if(steps.length)return steps
 if(raw===false||raw?.supported===false||m.thinking===false||cap.reasoning===false||
    Array.isArray(values)&&!values.length)return []
 if(Array.isArray(m.supported_parameters)&&!m.supported_parameters.some(x=>['reasoning_effort','reasoning','thinking'].includes(x)))return []
}
let directory=new Map(),directoryPending=false,directoryNext=0
function ensureDirectory(p){
 if(!p||directoryPending||Date.now()<directoryNext||!p.available.some(k=>!p.efforts?.[k]))return
 directoryPending=true
 Mori.loadDirectory()
}
window.receiveDirectory=raw=>{
 directoryPending=false
 const entries=Object.entries(JSON.parse(raw))
 directoryNext=Date.now()+(entries.length?3600000:300000)
 if(entries.length){
  directory=new Map()
  for(const [id,values] of entries){
   const steps=reportedEfforts({reasoning_efforts:values})
   if(steps)directory.set(id,steps)
  }
 }
 renderEffort()
 const frame=stack.at(-1)
 if(frame?.name==='detail')refreshLevels(frame)
 if(frame?.name==='effort'){
  if(modelSteps().length<2)closeAll()
  else drawSheet()
 }
}
function effortInfo(p,k,custom=p.customEfforts?.[k]){
 if(custom)return {steps:custom,source:tr('自定义')}
 if(p.efforts?.[k])return {steps:p.efforts[k],source:tr('服务商')}
 const id=p.models[k].toLowerCase(), short=id.split('/').pop()
 const match=directory.get(id)??directory.get(short)
 if(match)return {steps:match,source:'modelinfo.dev'}
 return {steps:inferSteps(p,short),source:tr(directoryPending?'查询中…':'本地推断')}
}
function modelSteps(id=active.model){
 return id?effortInfo(modelProvider(id),id.split('.')[1]).steps:[]
}
function inferSteps(p,m){
 if(p.protocol==='gemini'){
  if(/^gemini-3-pro/.test(m))return ['auto','low','high']
  if(/^gemini-3.*flash/.test(m))return ['auto','minimal','low','medium','high']
  if(/^gemini-2\.5-pro|^gemini-[34]/.test(m))return ['auto','low','medium','high']
  if(!/^gemini-2\.5/.test(m))return []
 }
 if(p.protocol==='anthropic'){
  if(/^claude-(opus|sonnet|haiku)-[5-9]|^claude-(fable|mythos)/.test(m))return ['auto','low','medium','high','xhigh','max']
  if(/^claude-(opus|sonnet)-4-[7-9]/.test(m))return ['auto','off','low','medium','high','xhigh','max']
  if(/^claude-(opus|sonnet)-4-6/.test(m))return ['auto','off','low','medium','high','max']
 }
 if(/^(gpt-4|text-embedding|whisper|dall-e)/.test(m))return []
 if(/^o[134]/.test(m))return ['auto','low','medium','high']
 if(/^gpt-5\.[2-9]/.test(m))return ['auto','off','low','medium','high','xhigh']
 if(/^gpt-5(-mini|-nano)?$/.test(m))return ['auto','minimal','low','medium','high']
 return ['auto','off','low','medium','high']
}
function currentLevel(){
 const steps=modelSteps(),saved=byModel.get(active.model)
 return steps.includes(saved)?saved:steps.includes('auto')?'auto':steps.includes('medium')?'medium':steps[0]||'auto'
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
 const pinned=readingHeight===height?bottomGap()<24:followingLatest
 readingHeight=height
 app.style.setProperty('--reserve',document.querySelector('footer').offsetHeight+keyboard+'px')
 if(pinned&&active.messages.length)toBottom()
 scrolling()
}
const toBottom=(smooth=false)=>scrollArea.scrollTo({top:scrollArea.scrollHeight,behavior:smooth?'smooth':'instant'})
function scrolling(){
 if(app.classList.contains('keyboardMoving'))return
 const gap=bottomGap()
 if(scrollArea.clientHeight===readingHeight)followingLatest=gap<24
 $('jump').hidden=gap<96
 $('bar').classList.toggle('scrolled',scrollArea.scrollTop>8)
}
function plain(m){return m.text}
function actionBar(m,i){
 return `<div class="actions">${button('copy:'+i,'copy',tr('复制回复'),17)}${button('retry:'+i,'rotate-cw',tr('重新生成'),17)}${button('save:'+i,'bookmark',m.saved?tr('取消收藏'):tr('收藏回复'),17,m.saved?'marked':'')}${button('message:'+i,'ellipsis',tr('更多操作'),19)}</div>`
}
function message(m,i){
 const waiting=job?.msg===m
 const who=m.model && m.model!==active.model?`<div class="by">${modelLogo(modelId(m.model),16)}${safe(fullModelName(m.model))}</div>`:''
 return `<article data-msg="${i}" class="${m.role}">${m.role==='me'?
 (m.pic?`<button data-do="zoom:${i}" aria-label="${tr('放大照片')}" class="photo"><img src="${m.pic}" alt="${tr('对话中的照片')}"></button>`:'')+(m.text?`<div class="bubble" tabindex="0">${safe(m.text)}</div>`:''):
 who+`<div class="reply">${replyBody(m,i)}</div>${waiting?'':actionBar(m,i)}`}</article>`
}
function renderThread(bottom=false){
 clearSelection()
 const empty=!active.messages.length&&!(active.parent&&active.model)
 $('thread').classList.toggle('empty',empty)
 $('thread').innerHTML=!active.model&&empty?'<div class="welcome">'+monogram+'<h1 class="wordmark">Loopline</h1><button class="begin" data-do="'+(providers.some(p=>!p.removed)?'providers':'provider:add')+'">'+svg('plus',20)+(providers.some(p=>!p.removed)?tr('管理服务商'):tr('添加服务商'))+'</button></div>':empty?`<div class="welcome">${monogram}<h1 class="wordmark">Loopline</h1></div>`:active.messages.map(message).join('')
 const origin=active.parent&&chats.find(c=>c.id===active.parent)
 if(origin)$('thread').insertAdjacentHTML('afterbegin',`<button class="origin" data-do="chat:${origin.id}">${svg('git-branch',15)}<span>${tr('返回原对话 · ')}${safe(origin.title)}</span></button>`)
 if(bottom)toBottom()
 scrolling()
}
function renderBar(){
 $('main').classList.toggle('setup',!active.model)
 if(!active.model){
  $('bar').innerHTML=button('sidebar','menu',tr('会话列表'),21,'menu')+(active.messages.length?'<button id="model" data-do="models">'+tr('选择模型')+svg('chevron-down',14)+'</button>'+button('new','square-pen',tr('新建对话'),20):'')
  return
 }
 const model=safe(modelName(active.model))
 $('bar').innerHTML=button('sidebar','menu',tr('会话列表'),21,'menu')+`<button id="model" data-do="models" title="${model}" aria-label="${tr('切换模型，当前为')}${model}">${modelLogo(modelId(active.model),20)}<strong>${model}</strong>${svg('chevron-down',14)}</button>`+button('new','square-pen',tr('新建对话'),20)
 renderEffort()
}
function renderList(){
 const q=$('find').value.trim().toLowerCase()
 let list=''
 for(const group of [tr('置顶'),tr('今天'),tr('昨天'),tr('过去 7 天'),tr('更早')]){
  const rows=chats.filter(c=>(c.messages.length||c.parent)&&(c.pinned?tr('置顶'):dayGroup(c.updated))===group && [c.title,...c.messages.map(m=>m.text)].join(' ').toLowerCase().includes(q))
  if(!rows.length)continue
  list+=`<h3>${group}</h3>`+rows.map(c=>`<div class="chatitem ${c===active?'selected':''}"><button data-do="chat:${c.id}" class="title" title="${safe(c.title)}">${safe(c.title)}</button>${button('options:'+c.id,'ellipsis',tr('管理对话'),18)}</div>`).join('')
 }
 $('chats').innerHTML=list||'<p class="hint">'+(q?tr('没有匹配的对话'):tr('还没有对话'))+'</p>'
}
function renderSide(){
 $('brand').innerHTML=monogram
 $('fold').innerHTML=button('sidebar','panel-left',tr('收起侧栏'),20)
 $('sideTools').innerHTML=`<label class="search">${svg('search',17)}<input type="search" id="find" placeholder="${tr('搜索对话')}" aria-label="${tr('搜索对话')}"></label><button class="sideaction" data-do="new">${svg('square-pen',19)}${tr('新建对话')}</button><button class="sideaction" data-do="saved">${svg('bookmark',19)}${tr('收藏')}</button>`
 $('find').oninput=renderList
 renderList()
 sideFooter()
}
function sideFooter(){
 const dark=document.documentElement.dataset.theme==='dark'
 $('sideEnd').innerHTML=`<button class="sideaction" data-do="settings">${svg('cog',21)}${tr('设置')}</button>${button('theme',dark?'sun':'moon',dark?tr('切换浅色'):tr('切换深色'),20)}`
}
function composer(){
 const generating=job?.chat===active, filled=!!(input.value.trim()||active.pic)
 $('submit').innerHTML=generating?'<button class="ib send" data-do="stop" aria-label="'+tr('停止生成')+'"><span class="stop"></span></button>':button('send','arrow-up',tr('发送'),21,'send',filled?'':'disabled')
 $('attachment').hidden=!active.pic
 $('attachment').innerHTML=active.pic?`<img src="${active.pic}" alt="${tr('待发送照片')}">${button('clearPic','x',tr('移除图片'),15)}`:''
 input.style.height='24px'
 input.style.height=(input.value?Math.min(112,input.scrollHeight):24)+'px'
 syncDock()
}
function applyLook(){
 const mode=theme==='auto'?(Mori.systemDark()?'dark':'light'):theme
 Mori.theme(mode==='dark')
 document.documentElement.dataset.theme=mode
 document.documentElement.style.setProperty('--body',font+'px')
 document.querySelector('meta[name="theme-color"]').content=mode==='dark'?'#111214':'#fdfdfd'
 app.classList.toggle('hideActions',!showTools)
 sideFooter()
}
function sidebar(on){
 if(mobile.matches)document.activeElement?.blur()
 drawerMotion.reset(on)
 app.classList.toggle(mobile.matches?'drawer':'collapsed',mobile.matches?on:!on)
 $('side').inert=!on
 $('main').inert=mobile.matches&&on
}
function choose(c){
 active=c
 if(mobile.matches)sidebar(false)
 if(!overlay.hidden)closeAll()
 $('find').value=''
 input.value=c.draft
 renderBar()
 renderList()
 composer()
 renderThread(c.messages.length>2)
 $('chats').scrollTop=0
}
function createChat(){
 const blank=chats.find(c=>!c.parent&&!c.messages.length&&!c.draft&&!c.pic)
 if(blank){blank.model=preferred;return choose(blank)}
 const c=conversation(++uid,tr('新对话'),tr('今天'),'','',preferred)
 chats.unshift(c)
 choose(c)
}
