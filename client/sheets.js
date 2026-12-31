let stack=[], focusBefore, noticeTimer
function notify(text){
 clearTimeout(noticeTimer)
 $('toast').textContent=text
 $('toast').hidden=false
 noticeTimer=setTimeout(()=>$('toast').hidden=true,1750)
}
let pageTransition
function navigatePage(direction,render){
 if(!document.startViewTransition||matchMedia('(prefers-reduced-motion: reduce)').matches){
  render()
  return
 }
 pageTransition?.skipTransition()
 const root=document.documentElement
 root.dataset.navigation=direction
 const transition=pageTransition=document.startViewTransition(render)
 transition.finished.finally(()=>{
  if(pageTransition===transition){
   delete root.dataset.navigation
   pageTransition=null
  }
 })
}
function push(name,id,anchor){
 if(overlay.hidden)focusBefore=document.activeElement
 else stack.at(-1).scroll=sheet.querySelector('.sheetBody')?.scrollTop
 if(name==='backup'){skipKeys=true;skipMedia=false}
 const frame={name,id,anchor}
 if(name==='provider'){
  frame.draft=anchor?.preset??newDraft(id)
  frame.initial=providerSettings(frame.draft)
 }
 if(name==='detail'){
  const prev=stack.at(-1)
  frame.draft=prev.draft
  ensureDirectory(frame.draft)
  frame.custom=frame.draft.customEfforts[id]??null
  frame.media=frame.draft.customMedia[id]??null
  frame.searchMode=({true:'yes',false:'no'})[frame.draft.customSearch?.[id]]||'auto'
  if(prev.name==='selection'){
   prev.query=$('findModels').value
   prev.listTop=$('available').scrollTop
  }
 }
 if(name==='selection'){
  frame.draft=stack.at(-1).draft
  frame.checked=new Set(frame.draft.selected)
 }
 const show=()=>{stack.push(frame);drawSheet()}
 if(name==='settings'||stack[0]?.name==='settings')navigatePage('forward',show)
 else show()
}
function back(){
 if($('viewer')?.returnToThumb?.())return
 if(syncBusy)return notify(tr('正在同步…'))
 if($('filterMenu'))return closeFilter()
 if($('daysDrawer'))return dismissDays()
 if($('cacheConfirm')?.open)return $('cacheConfirm').close()
 if($('purgeConfirm')?.open)return $('purgeConfirm').close()
 if($('notesDrawer'))return hideNotes()
 if(stack.at(-1)?.name==='backup'&&transferring)return notify(tr('正在处理备份'))
 if(stack.at(-1)?.name==='confirmImport'){reviewBackup=null;Mori.finishImport(false)}
 const frame=stack.at(-1)
 if(frame?.name==='provider')return guardProviderExit(frame,leaveSheet)
 leaveSheet()
}
function dismissSheet(){
 if($('viewer')?.returnToThumb?.())return
 guardProviderExit(stack.find(frame=>frame.name==='provider'),closeAll)
}
function leaveSheet(){
 if(stack[0]?.name==='settings')navigatePage('back',popSheet)
 else popSheet()
}
function popSheet(){
 const frame=stack.pop()
 if(frame?.name==='provider')cancelFetch(frame.draft)
 if(stack.length)drawSheet()
 else closeAll()
}
function closeAll(){
 imagePages=[]
 closeFilter()
 hideDays()
 hideNotes()
 for(const frame of stack)if(frame.name==='provider')cancelFetch(frame.draft)
 stack=[]
 overlay.classList.remove('pages')
 $('model')?.setAttribute('aria-expanded','false')
 $('effort').setAttribute('aria-expanded','false')
 overlay.hidden=true
 sheet.innerHTML=''
 sheet.removeAttribute('style')
 $('main').inert=app.classList.contains('drawer')
 $('side').inert=app.classList.contains('collapsed')||(mobile.matches&&!app.classList.contains('drawer'))
 if(focusBefore?.isConnected&&focusBefore!==input)focusBefore.focus({preventScroll:true})
}
const check=()=>svg('check',20)
const next=()=>svg('chevron-right',16)
const line=(a,icon,t,v='',r=next(),css='')=>`<button class="row ${css}" data-do="${a}">${a==='website'?monogram:icon?svg(icon,20):''}<span class="name">${safe(t)}</span>${v?`<span class="value">${safe(v)}</span>`:''}${r}</button>`
const toggle=(key,icon,t,on)=>`<button class="row" role="switch" aria-checked="${on}" data-do="toggle:${key}">${svg(icon,20)}<span class="name">${t}</span><span class="switch"></span></button>`
const group=(content,head='',foot='')=>`${head?'<h3>'+safe(head)+'</h3>':''}<div class="group">${content}</div>${foot?'<p class="note">'+safe(foot)+'</p>':''}`
const segment=(key,items,val)=>`<div class="segment">${items.map(([v,t])=>`<button data-do="${key}:${v}" aria-pressed="${v===val}">${t}</button>`).join('')}</div>`
const looks=()=>[['auto',tr('跟随系统')],['light',tr('浅色')],['dark',tr('深色')]]
function settings(){
 const enabled=providers.filter(p=>!p.off).length
 const saved=chats.reduce((n,c)=>n+c.messages.filter(m=>m.saved).length,looseStars.length)
 return group(line('providers','layers-2',tr('服务商管理'),enabled?tr('已启用 ')+enabled+tr(' 个'):tr('添加服务商'))+
  line('models:default','orbit',tr('默认模型'),fullModelName(preferred))+
  line('stats','chart-column',tr('用量统计')),tr('模型服务'))+
 group(line('preferences','message-square',tr('对话偏好'))+
  line('appearance','contrast',tr('外观与字号'),looks().find(a=>a[0]===theme)[1])+
  line('languages','globe',tr('语言'),languageMode==='auto'?tr('跟随系统'):language==='en'?'English':'简体中文'),tr('通用'))+
 group(line('saved','bookmark',tr('我的收藏'),saved?saved+tr(' 条'):'')+
  line('trash','trash-2',tr('回收站'),trash.length?trash.length+tr(' 条'):'')+
  line('dav','monitor-smartphone',tr('跨设备同步'))+line('backup','archive',tr('备份与恢复'))+line('storage','hard-drive',tr('存储空间')),tr('数据管理'))+
 group(line('about','info',tr('关于 Loopline'),appVersion))
}
const startupLabels={welcome:'欢迎页',last:'上次对话'}
function preferences(){
 return group('<button class="row" id="startup" data-do="filter:startup" aria-haspopup="listbox" aria-expanded="false">'+
  svg('history',20)+'<span class="name">'+tr('启动时打开')+'</span><span class="value">'+tr(startupLabels[startup])+'</span>'+svg('chevron-down',16)+'</button>')+
 group(toggle('enter','corner-down-left',tr('回车发送消息'),enterSend)+
  toggle('background','radio',tr('后台生成'),background),tr('发送与生成'))+
 group(toggle('tools','ellipsis',tr('显示回复操作栏'),showTools)+
  toggle('tokens','chart-column',tr('显示 Token 数'),showTokens),tr('回复显示'))+
 group('<div class="inset">'+segment('compression',[['extract',tr('本地摘录')],['recent',tr('保留最近')],['off',tr('关闭')]],compression)+'</div>',tr('上下文压缩策略'),compressionHelp())+
 sharingOptions()+
 group(toggle('haptics','smartphone',tr('触感反馈'),haptics),tr('交互'))
}
const credits=[['Lucide','ISC / MIT'],['Lobe Icons','MIT'],['markdown-it','MIT'],['highlight.js','BSD-3-Clause'],['KaTeX','MIT'],['ModelInfo','CC BY 4.0']]
function about(){
 return `<div class="aboutBrand"><button class="brandDraw" data-do="brandDraw" aria-label="Loopline">${brandStroke}</button><h2>Loopline</h2><button data-do="copyVersion" aria-label="${tr('复制版本信息')}">Android · ${appVersion}</button></div>`+
 group(updateRow()+updateMode()+line('changes','history',tr('更新日志')))+
 group(line('website','globe',tr('官网'))+line('github','github','GitHub')+line('licenses','file-text',tr('开源许可')))
}
function appearance(){
 return `<div class="appear">${looks().map(([key,label])=>`<button aria-pressed="${theme===key}" data-do="look:${key}"><div class="sample ${key}"><i></i><b></b><b></b><em></em></div><span>${label}</span><span class="circle">${theme===key?svg('check',13):''}</span></button>`).join('')}</div>`+
 group(`<div class="preview" style="font-size:var(--body)">${tr('雨停以后，山的轮廓慢慢浮了出来。风穿过松林，湖面起了一层细小的波纹。')}</div><div class="inset">${segment('font',[[15,tr('小')],[16,tr('标准')],[18,tr('大')],[20,tr('特大')]],font)}</div>`,tr('正文字号'))
}
function savedList(){
 let rows=looseStars.map((v,i)=>`<button class="saved row" data-do="loose:${i}"><span class="name">${safe(v.model||'Loopline')}<small>${safe(v.text)}</small></span>${next()}</button>`).join('')
 for(const c of chats)c.messages.forEach((m,i)=>{
  if(m.saved)rows+=`<button class="saved row" data-do="go:${c.id}:${i}"><span class="name">${safe(c.title)}<small>${safe(plain(m))}</small></span>${next()}</button>`
 })
 return rows?group(rows):'<p class="hint">'+tr('还没有收藏的回复')+'</p>'
}
function effortOptions(){
 const steps=modelSteps(),max=steps.length-1
 const current=currentLevel(),at=steps.indexOf(current)
 const position=i=>100*i/Math.max(1,max)+'%'
 return `<div class="effortHeader"><h2>${tr('思考强度')}</h2><output id="effortTitle">${levels[current].label}</output></div>
 <div class="effortTrack" id="effortTrack" data-mode="${current}" style="--pos:${position(at)}">
  <div class="rail">${steps.map((_,i)=>`<i style="left:${position(i)}"></i>`).join('')}<div class="energy"><canvas width="720" height="80"></canvas></div><span class="thumb"></span></div>
  <input type="range" id="effortRange" aria-label="${tr('思考强度')}" min="0" max="${max}" step="1" value="${at}">
 </div>`
}
function paintStars(canvas){
 const ctx=canvas.getContext('2d')
 if(!ctx)return
 let seed=27
 const rand=()=>((seed=seed*16807%2147483647)/2147483647)
 const {width:w,height:h}=canvas
 for(let i=0;i<850;i++){
  const x=rand()*w,y=rand()*h,r=rand()
  ctx.fillStyle='rgba(255,255,255,'+(.1+r**6*.8)+')'
  ctx.beginPath()
  ctx.arc(x,y,.35+1.3*r**9,0,Math.PI*2)
  ctx.fill()
 }
}
function bindEffort(){
 const track=$('effortTrack'),range=$('effortRange')
 paintStars(track.querySelector('canvas'))
 const effortSteps=modelSteps(),max=effortSteps.length-1
 const paint=(v,mode=effortSteps[Math.round(v)],stretch=0)=>{
  track.dataset.mode=mode
  track.style.setProperty('--pos',v*100/max+'%')
  track.style.setProperty('--stretch',stretch)
  range.value=Math.round(v)
  range.setAttribute('aria-valuetext',levels[mode].label)
  $('effortTitle').textContent=levels[mode].label
 }
 function commit(){
  byModel.set(active.model,effortSteps[+range.value])
  renderEffort()
  scheduleSave()
 }
 const reset=()=>paint(Math.max(0,effortSteps.indexOf(currentLevel())),currentLevel())
 let bounds,last,time,relax
 function move(e){
  const v=Math.max(0,Math.min(max,(e.clientX-bounds.left)*max/bounds.width))
  const speed=Math.abs(e.clientX-last)/Math.max(1,e.timeStamp-time)
  last=e.clientX
  time=e.timeStamp
  paint(v,undefined,Math.min(.32,speed*.23))
  clearTimeout(relax)
  relax=setTimeout(()=>track.style.setProperty('--stretch',0),65)
 }
 track.onpointerdown=e=>{
  if(!e.isPrimary)return
  track.setPointerCapture(e.pointerId)
  bounds=track.querySelector('.rail').getBoundingClientRect()
  track.classList.add('dragging')
  last=e.clientX
  time=e.timeStamp
  move(e)
 }
 track.onpointermove=e=>{if(track.hasPointerCapture(e.pointerId))move(e)}
 track.onpointerup=track.onpointercancel=e=>{
  if(!track.hasPointerCapture(e.pointerId))return
  track.classList.remove('dragging')
  if(e.type==='pointerup'){move(e);commit()}
  reset()
 }
 range.oninput=()=>{paint(+range.value);commit()}
 reset()
}
function placeModels(){
 if(overlay.hidden||!sheet.classList.contains('dropdown'))return
 const anchor=$('model')?.getBoundingClientRect()
 if(!anchor)return
 const top=anchor.bottom+8
 const left=Math.max(12,Math.min(anchor.left,innerWidth-sheet.offsetWidth-12))
 Object.assign(sheet.style,{
  top:top+'px',left:left+'px',maxHeight:Math.max(0,visibleHeight()-top-safeBottom-12)+'px',
  transformOrigin:(anchor.left+anchor.width/2-left)+'px top'
 })
 overlay.style.setProperty('--shade-top',top-4+'px')
}
function placeMenu(){
 if(overlay.hidden||!sheet.matches('.message'))return
 const {x,y}=stack.at(-1).anchor
 const w=sheet.offsetWidth,h=sheet.offsetHeight
 const left=Math.max(10,Math.min(x-w/2,innerWidth-w-10))
 const below=y+14+h<=visibleHeight()-safeBottom-10
 const top=Math.max(safeTop+10,Math.min(below?y+14:y-h-14,visibleHeight()-safeBottom-h-10))
 Object.assign(sheet.style,{left:left+'px',top:top+'px',transformOrigin:Math.max(0,Math.min(w,x-left))+'px '+(below?'top':'bottom')})
}
window.addEventListener('resize',()=>{placeModels();placeMenu()})
function drawSheet(){
 $('toast').hidden=true
 const state=stack.at(-1)
 const {name,id}=state
 const c=chats.find(o=>o.id===+id),msg=active.messages[id]
 let title='',contents='',save='',flat=false
 switch(name){
 case 'reader':title=id;contents='<div class="prose">'+state.anchor.outerHTML+'</div>';break
 case 'context':title=tr('上下文');contents=contextOptions();break
 case 'link':title=new URL(id).hostname;contents=linkOptions(id);break
 case 'inside':
  title=tr('对话内搜索')
  contents='<label class="search">'+svg('search',17)+'<input type="search" id="inside" placeholder="'+title+'" aria-label="'+title+'"></label><div id="matches"></div>'
  break
 case 'models':
  title=tr(id==='default'?'默认模型':'切换模型')
  contents=`<label class="search">${svg('search',17)}<input id="filter" type="search" placeholder="${tr('搜索模型或服务商')}"></label><div id="results">${modelRows('',id==='default'?preferred:active.model)}</div>`
  flat=true
  break
 case 'languages':title=tr('语言');contents=group([['auto',tr('跟随系统')],['zh-CN','简体中文'],['en','English']].map(([key,label])=>line('language:'+key,'',label,'',key===languageMode?check():'')).join(''));break
 case 'detail':title=tr('模型详情');contents=modelDetails(state);save='saveName:'+id;break
 case 'presets':title=tr('添加服务商');contents=presetList();break
 case 'providers':title=tr('模型服务商');contents=providersList();break
 case 'provider':title=providers[id]?.label||tr('添加服务商');contents=providerForm(state.draft);save='saveProvider:'+id;break
 case 'selection':title=tr('选择模型');contents=catalogForm(state);break
 case 'settings':title=tr('设置');contents=settings();break
 case 'appearance':title=tr('外观与字号');contents=appearance();break
 case 'confirmImport':
  title=tr('确认恢复')
  contents=group(line('mergeBackup','plus',tr('合并并跳过重复对话'),'','','link')+line('confirmRestore','upload',tr('覆盖并恢复'),'','','red')+line('back','x',tr('取消'),'',''),tr('备份内有 ')+id,tr('合并保留本机设置。覆盖会替换全部本机数据，无法撤销。'))
  break
 case 'backup':title=tr('备份与恢复');contents=backupForm();break
 case 'dav':title=tr('跨设备同步');contents=syncForm();break
 case 'loose':title=tr('收藏');contents=group('<div class="preview" style="white-space:pre-wrap;overflow-wrap:anywhere">'+safe(looseStars[id].text)+'</div>'+line('removeStar:'+id,'bookmark',tr('取消收藏'),'','','red'));break
 case 'about':title=tr('关于');contents=about();break
 case 'stats':title=tr('用量统计');contents=usagePage(state);break
 case 'trash':title=tr('回收站');contents=trashPage();break
 case 'preferences':title=tr('对话偏好');contents=preferences();break
 case 'storage':title=tr('存储空间');contents='<div id="disk"></div>';break
 case 'licenses':
  title=tr('开源许可')
  contents=group(credits.map(([label,type],i)=>line('license:'+i,'',label,type)).join(''))
  break
 case 'license':
  title=credits[id][0]
  contents='<div class="licenseText">'+safe($('license-'+id).content.textContent)+'</div>'
  break
 case 'remove':
  title=tr('删除服务商？')
  contents=group(line('removeOK:'+id,'trash-2',tr('删除服务商和密钥'),'','','red')+line('back','x',tr('取消'),'',''),'',providers[id].label+tr(' 的对话记录会保留。'))
  break
 case 'saved':title=tr('收藏');contents=savedList();break
 case 'effort':title=tr('思考强度');contents=effortOptions();break
 case 'options':
  title=c.title
  contents=group(line('pin:'+id,c.pinned?'pin-off':'pin',c.pinned?tr('取消置顶'):(language==='en'?'Pin':'置顶'),'','')+line('batchStart:'+id,'circle-check',tr('多选'),'','')+line('rename:'+id,'pencil',tr('重命名'),'','')+line('delete:'+id,'trash-2',tr('删除对话'),'','','red'))
  break
 case 'rename':
  title=tr('重命名');save='renameOK:'+id
  contents=group(`<label class="field"><input id="rename" maxlength="60" value="${safe(c.title)}" aria-label="${tr('对话标题')}"></label>`);break
 case 'message':{
  const more=msg.role==='ai'&&state.anchor?.more
  title=msg.role==='me'?tr('我的消息'):fullModelName(msg.model)
  contents=group(((msg.text||state.anchor?.thought)?(more?'':line('copy:'+id,'copy',tr('复制文本'),'',''))+line('selectText:'+id,'type',tr('选取文字'),'',''):'')+(msg.role==='me'?line('reuse:'+id,'pencil',tr('重新编辑并发送'),'',''):line('save:'+id,'bookmark',msg.saved?tr('取消收藏'):tr('收藏回复'),'','')+(more?'':line('retry:'+id,'rotate-cw',tr('重新生成'),'','')))+line('quote:'+id,'text-quote',tr('引用消息'),'','')+line('boundary:'+id,'scan-line',tr('从这里开始上下文'),'','')+line('branch:'+id,'git-branch',tr('从这里新建分支'),'','')+(more?line('inside','search',tr('对话内搜索'),'',''):''))
  break
 }
 case 'attach':
  title=tr('添加到对话')
  contents='<div class="attachmentActions">'+[['camera','camera','相机'],['upload','images','相册'],['document','file-text','文件']]
   .map(([action,icon,label])=>'<button data-do="'+action+'">'+svg(icon,24)+tr(label)+'</button>').join('')+'</div>'+
   group(searchToggle()+line('context','layers-2',tr('上下文'),contextPercent()),'',canSearch(active.model)?tr('文件上限 10 MiB。联网由当前服务商提供，可能额外计费。'):tr('当前模型或接口未启用原生联网。'))
  break
 case 'replyImage':
  title=tr('分享回复')
  contents='<canvas id="replyCard"></canvas>'
  break
 case 'zoom':
  title=tr('查看图片')
  contents='<div id="viewer"><output></output></div>'
 }
 const page=stack[0].name==='settings'||name==='reader'
 const leading=page||stack.length>1?button('back','chevron-left',tr('返回'),23):save?'<button data-do="dismiss" class="link">'+tr('取消')+'</button>':'<span></span>'
 const trailing=save?`<button class="link" data-do="${save}">${tr('保存')}</button>`:page?'<span></span>':button('dismiss','x',language==='en'?'Close':'关闭',18,'close')
 const header=(page?'':'<div class="grab"><i></i></div>')+`<div class="nav">${leading}<h2>${safe(title)}</h2>${trailing}</div>`
 const footer=name==='replyImage'?`<div class="cardFooter"><div id="cardPaging" hidden>${button('cardPrev','chevron-left',tr('上一张'),19,'','id="prevCard"')}<span id="cardNumber"></span>${button('cardNext','chevron-right',tr('下一张'),19,'','id="nextCard"')}</div>
  <div><button data-do="saveImage">${svg('download',18)}${tr('保存至相册')}</button><button data-do="sendImage">${svg('share',18)}${tr('分享图片')}</button></div></div>`:flat?`<div class="sheetEnd"><button class="link" data-do="providers">${svg('sliders-horizontal',18)}${tr('管理服务商')}</button></div>`:name==='selection'?'<div class="sheetEnd"><button class="link" id="confirmSelection" data-do="confirmSelection">'+tr('确认选择')+'</button></div>':''
 $('main').inert=$('side').inert=true
 overlay.hidden=false
 sheet.removeAttribute('style')
 const dropdown=name==='models'&&stack.length===1&&!!$('model')&&!isSideOpen()
 overlay.classList.toggle('pages',page)
 sheet.className=name+(name==='options'?' message':'')+(flat?' flat':'')+(dropdown?' dropdown':'')+(page?' page':'')
 $('model')?.setAttribute('aria-expanded',String(dropdown))
 $('effort').setAttribute('aria-expanded',String(name==='effort'))
 sheet.setAttribute('aria-label',title)
 sheet.innerHTML=name==='zoom'?trailing+contents:(dropdown||name==='effort'?'':header)+'<div class="sheetBody">'+contents+'</div>'+footer
 if(name==='zoom')bindGallery(+id)
 if(dropdown)placeModels()
 if(name==='message'||name==='options'){
  sheet.innerHTML='<div class="sheetBody">'+contents+'</div>'
  placeMenu()
 }
 if(state.scroll)sheet.querySelector('.sheetBody').scrollTop=state.scroll
 sheet.focus({preventScroll:true})
 if(name==='inside'){
  $('inside').oninput=e=>$('matches').innerHTML=searchResults([active],e.target.value.trim().toLowerCase())
  $('inside').focus()
 }
 if(name==='storage')measureStorage()
 if(name==='dav')bindSync()
 if(name==='stats'&&state.filter)openFilter(state.filter)
 if(name==='detail'){
  $('alias').oninput=e=>e.target.dataset.edited='true'
  if(state.filter)openField(state.filter.slice(6))
 }
 if(name==='effort')bindEffort()
 if(name==='provider')bindDraft(state.draft)
 if(name==='selection'){
  $('findModels').value=state.query||''
  catalogRows(state)
  $('available').scrollTop=state.listTop||0
  $('findModels').oninput=()=>{catalogRows(state);$('available').scrollTop=0}
 }
 if($('filter'))$('filter').oninput=e=>{
  $('results').innerHTML=modelRows(e.target.value,id==='default'?preferred:active.model)
  $('results').scrollTop=0
 }
 if($('rename'))$('rename').select()
}
