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
 const frame={name,id,anchor}
 if(name==='provider')frame.draft=anchor?.preset??newDraft(id)
 if(name==='detail'){
  const prev=stack.at(-1)
  frame.draft=prev.draft
  ensureDirectory(frame.draft)
  frame.custom=frame.draft.customEfforts[id]??null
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
 if(stack.at(-1)?.name==='backup'&&transferring)return notify(tr('正在处理备份'))
 if(stack.at(-1)?.name==='confirmImport')Mori.finishImport(false)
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
const line=(a,icon,t,v='',r=next(),css='')=>`<button class="row ${css}" data-do="${a}">${icon?svg(icon,20):''}<span class="name">${safe(t)}</span>${v?`<span class="value">${safe(v)}</span>`:''}${r}</button>`
const toggle=(key,icon,t,on)=>`<button class="row" role="switch" aria-checked="${on}" data-do="toggle:${key}">${svg(icon,20)}<span class="name">${t}</span><span class="switch"></span></button>`
const group=(content,head='',foot='')=>`${head?'<h3>'+safe(head)+'</h3>':''}<div class="group">${content}</div>${foot?'<p class="note">'+safe(foot)+'</p>':''}`
const segment=(key,items,val)=>`<div class="segment">${items.map(([v,t])=>`<button data-do="${key}:${v}" aria-pressed="${v===val}">${t}</button>`).join('')}</div>`
const looks=()=>[['auto',tr('跟随系统')],['light',tr('浅色')],['dark',tr('深色')]]
function settings(){
 const enabled=providers.filter(p=>!p.off)
 const saved=chats.reduce((n,c)=>n+c.messages.filter(m=>m.saved).length,0)
 return group(line('providers','layers-2',tr('服务商管理'),enabled.length?tr('已启用 ')+enabled.length+tr(' 个'):tr('添加服务商'))+
  line('models','orbit',tr('当前模型'),fullModelName(active.model)),tr('模型服务'))+
 group(line('appearance','contrast',tr('外观与字号'),looks().find(a=>a[0]===theme)[1]+' · '+font+' px')+
  line('languages','globe',tr('语言'),languageMode==='auto'?tr('跟随系统'):language==='en'?'English':'简体中文')+
  toggle('tools','ellipsis',tr('显示回复操作栏'),showTools)+toggle('enter','corner-down-left',tr('回车发送消息'),enterSend)+toggle('background','radio',tr('后台生成'),background),tr('对话偏好'))+
 group(line('saved','bookmark',tr('我的收藏'),saved+tr(' 条'))+line('backup','archive',tr('备份与恢复'))+
  `<button class="row" data-do="about">${svg('info')}<span class="name">${tr('关于 Loopline')}</span><span class="value">${appVersion}</span>${next()}</button>`,tr('应用'))
}
const credits=[['Lucide','ISC / MIT'],['Lobe Icons','MIT'],['markdown-it','MIT']]
function about(){
 return `<div class="aboutBrand">${monogram}<h2>Loopline</h2><button data-do="copyVersion" aria-label="${tr('复制版本信息')}">Android · ${appVersion}</button></div>`+
 group(line('checkUpdate','rotate-cw',tr('检查更新'))+line('changes','history',tr('更新日志'))+line('github','github','GitHub'))+
 group(line('privacy','key-round',tr('数据与隐私'))+line('licenses','file-text',tr('开源许可')))
}
function repositoryForm(){
 const repo=Mori.repository()
 return group(`<label class="field block"><span>${tr('项目仓库')}</span><input id="repo" value="${safe(repo)}" placeholder="owner/repository" autocomplete="off" spellcheck="false" maxlength="170"></label>`)+
  (repo?group(line('openRepo','github',tr('打开仓库'),repo)):'')
}
let releaseId=0
function checkUpdate(){
 releaseTag=''
 if(!Mori.repository())return push('github')
 push('update')
 Mori.checkRelease(++releaseId)
}
function newerVersion(tag){
 const parts=tag.replace(/^v/i,'').split('.').map(Number)
 const current=appVersion.split('.').map(Number)
 return (parts.map((v,i)=>v-current[i]).find(Boolean)||0)>0
}
let releaseTag=''
function updateInfo(){
 const message={error:'检查失败，请稍后重试',missing:'未找到公开仓库或正式发行版',invalid:'无法识别版本号'}
 const newer=releaseTag&&!message[releaseTag]&&newerVersion(releaseTag)
 const status=!releaseTag?'正在检查…':message[releaseTag]||(newer?'发现新版本':'已是最新版本')
 return details([['Loopline · '+appVersion,tr(status)+(newer?' · '+releaseTag:'')]])+
 (newer?group(line('openRelease','download',tr('查看发布页'))):'')
}
window.releaseResult=(id,tag)=>{
 if(id!==releaseId)return
 releaseTag=tag
 if(stack.at(-1)?.name==='update')drawSheet()
 else pageTransition?.finished.then(()=>{if(stack.at(-1)?.name==='update')drawSheet()})
}
function details(items){
 return items.map(([title,body])=>`<section class="detail"><h3>${safe(title)}</h3><p>${safe(body)}</p></section>`).join('')
}
function appearance(){
 return `<div class="appear">${looks().map(([key,label])=>`<button aria-pressed="${theme===key}" data-do="look:${key}"><div class="sample ${key}"><i></i><b></b><b></b><em></em></div><span>${label}</span><span class="circle">${theme===key?svg('check',13):''}</span></button>`).join('')}</div>`+
 group(`<div class="preview" style="font-size:var(--body)">${tr('雨停以后，山的轮廓慢慢浮了出来。风穿过松林，湖面起了一层细小的波纹。')}</div><div class="inset">${segment('font',[[15,tr('小')],[16,tr('标准')],[18,tr('大')],[20,tr('特大')]],font)}</div>`,tr('正文字号'))
}
function savedList(){
 let rows=''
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
 </div><div class="effortLabels" data-count="${steps.length}">${steps.map((key,i)=>`<button style="left:${position(i)}" data-do="strength:${key}" aria-label="${levels[key].label}">${levels[key].name}</button>`).join('')}</div>`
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
 const labels=sheet.querySelectorAll('.effortLabels button')
 const effortSteps=modelSteps(),max=effortSteps.length-1
 const paint=(v,mode=effortSteps[Math.round(v)],stretch=0)=>{
  track.dataset.mode=mode
  track.style.setProperty('--pos',v*100/max+'%')
  track.style.setProperty('--stretch',stretch)
  range.value=Math.round(v)
  range.setAttribute('aria-valuetext',levels[mode].label)
  $('effortTitle').textContent=levels[mode].label
  for(const b of labels)b.setAttribute('aria-pressed',b.dataset.do==='strength:'+mode)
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
  if(e.type==='pointerup')commit()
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
 case 'models':
  title=tr('切换模型')
  contents=`<label class="search">${svg('search',17)}<input id="filter" type="search" placeholder="${tr('搜索模型或服务商')}"></label><div id="results">${modelRows()}</div>`
  flat=true
  break
 case 'languages':title=tr('语言');contents=group([['auto',tr('跟随系统')],['zh-CN','简体中文'],['en','English']].map(([key,label])=>line('language:'+key,'',label,'',key===languageMode?check():'')).join(''));break
 case 'detail':title=tr('模型详情');contents=modelDetails(state);save='saveName:'+id;break
 case 'icons':title=tr('服务商图标');contents=providerIconPicker(stack.at(-2).draft);break
 case 'presets':title=tr('添加服务商');contents=presetList();break
 case 'providers':title=tr('模型服务商');contents=providersList();break
 case 'provider':title=providers[id]?.label||tr('添加服务商');contents=providerForm(state.draft);save='saveProvider:'+id;break
 case 'selection':title=tr('选择模型');contents=catalogForm(state);break
 case 'settings':title=tr('设置');contents=settings();break
 case 'appearance':title=tr('外观与字号');contents=appearance();break
 case 'confirmImport':
  title=tr('确认恢复')
  contents=group(line('confirmRestore','upload',tr('覆盖并恢复'),'','','red')+line('back','x',tr('取消'),'',''),tr('备份内有 ')+id,tr('恢复会替换本机所有对话、密钥和设置，无法撤销。'))
  break
 case 'backup':title=tr('备份与恢复');contents=backupForm();break
 case 'about':title=tr('关于');contents=about();break
 case 'changes':
  title=tr('更新日志')
  contents=details([['0.12.0',tr('思考档位优先采用服务商数据，缺失时从在线目录补全。可在模型详情中查看来源、手动调整或恢复自动识别。')],['0.11.1',tr('聊天输入框只显示思考强度文字，更新 GitHub 图标，修复部分模型的思考档位识别。')],['0.11.0',tr('按模型调整思考档位，更新侧栏搜索框和关于页，支持从 GitHub 检查更新。')],['0.10.0',tr('语言默认跟随系统。新增服务商图标选择与更多官方预设，重新设计思考强度滑杆。')],['0.9.0',tr('新增官方服务商预设、模型详情与自定义名称、英文界面和分档思考滑杆。精简欢迎页，调整模型对齐与设置布局。')],['0.8.0',tr('新增对话分支、加密备份与恢复、服务商连接测试和后台生成。调整顶部按钮和模型菜单样式。')],['0.7.0',tr('在消息原文中选取、复制和引用片段。模型列表按服务商折叠，搜索时展开匹配项。重新整理了设置和关于页，更新了应用图标与会话选中样式。')],
   ['0.6.2',tr('应用更名为 Loopline。')],['0.6.0',tr('新增 Anthropic 和 Gemini 原生协议，优化连续滑动侧栏与键盘过渡。')]])
  break
 case 'github':title='GitHub';contents=repositoryForm();save='saveRepo';break
 case 'update':title=tr('检查更新');contents=updateInfo();break
 case 'privacy':
  title=tr('数据与隐私')
  contents=details([[tr('本机存储'),tr('API 密钥、聊天记录和图片加密保存在本机，密钥由 Android Keystore 保护。卸载应用或清除应用数据后无法恢复。')],
   [tr('发送与接收'),tr('获取模型和发送消息时，应用会用你的 API 密钥连接所选服务商。继续已有对话时，历史上下文和图片也会发给当前服务商，包括切换前的内容。')],
   [tr('在线模型目录'),tr('缺少思考档位时，应用下载 modelinfo.dev 公共目录，在本机匹配模型。不会向目录发送 API 密钥、服务商地址、模型名称或聊天内容。')],
   [tr('删除数据'),tr('删除服务商会移除其 API 密钥，保留历史对话。删除对话会同时移除其中的收藏。服务商对已接收数据的处理取决于其隐私政策。')]])
  break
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
  contents=group(line('pin:'+id,c.pinned?'pin-off':'pin',c.pinned?tr('取消置顶'):(language==='en'?'Pin':'置顶'),'','')+line('rename:'+id,'pencil',tr('重命名'),'','')+line('delete:'+id,'trash-2',tr('删除对话'),'','','red'))
  break
 case 'rename':
  title=tr('重命名');save='renameOK:'+id
  contents=group(`<label class="field"><input id="rename" maxlength="60" value="${safe(c.title)}" aria-label="${tr('对话标题')}"></label>`);break
 case 'delete':
  title=tr('删除这段对话？')
  contents=group(line('deleteOK:'+id,'trash-2',tr('确认删除'),'','','red')+line('dismiss','x',tr('取消'),'',''),'','“'+c.title+tr('”及其中的收藏将一起移除。'));break
 case 'message':
  title=msg.role==='me'?tr('我的消息'):fullModelName(msg.model)
  contents=group(((msg.text||state.anchor?.thought)?line('copy:'+id,'copy',tr('复制文本'),'','')+line('selectText:'+id,'type',tr('选取文字'),'',''):'')+(msg.role==='me'?line('reuse:'+id,'pencil',tr('重新编辑并发送'),'',''):line('save:'+id,'bookmark',msg.saved?tr('取消收藏'):tr('收藏回复'),'','')+line('retry:'+id,'rotate-cw',tr('重新生成'),'',''))+line('quote:'+id,'text-quote',tr('引用消息'),'','')+line('branch:'+id,'git-branch',tr('从这里新建分支'),'',''))
  break
 case 'attach':
  title=tr('添加到对话')
  contents=group(line('upload','images',tr('从相册选择'),'','')+line('saved','bookmark',tr('查看收藏')))
  break
 case 'zoom':
  title=tr('查看图片')
  contents=`<button data-do="dismiss" aria-label="${tr('退出预览')}"><img alt="${tr('照片预览')}" src="${msg.pic}"></button>`
 }
 const page=stack[0].name==='settings'
 const leading=page||stack.length>1?button('back','chevron-left',tr('返回'),23):save?'<button data-do="dismiss" class="link">'+tr('取消')+'</button>':'<span></span>'
 const trailing=save?`<button class="link" data-do="${save}">${tr('保存')}</button>`:page?'<span></span>':button('dismiss','x',language==='en'?'Close':'关闭',18,'close')
 const header=(page?'':'<div class="grab"><i></i></div>')+`<div class="nav">${leading}<h2>${safe(title)}</h2>${trailing}</div>`
 const footer=flat?`<div class="sheetEnd"><button class="link" data-do="providers">${svg('settings-2',18)}${tr('管理服务商')}</button></div>`:name==='selection'?'<div class="sheetEnd"><button class="link" id="confirmSelection" data-do="confirmSelection">'+tr('确认选择')+'</button></div>':''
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
 if(dropdown)placeModels()
 if(name==='message'||name==='options'){
  sheet.innerHTML='<div class="sheetBody">'+contents+'</div>'
  placeMenu()
 }
 if(state.scroll)sheet.querySelector('.sheetBody').scrollTop=state.scroll
 sheet.focus({preventScroll:true})
 if(name==='effort')bindEffort()
 if(name==='provider')bindDraft(state.draft)
 if(name==='selection'){
  $('findModels').value=state.query||''
  catalogRows(state)
  $('available').scrollTop=state.listTop||0
  $('findModels').oninput=()=>{catalogRows(state);$('available').scrollTop=0}
 }
 if($('filter'))$('filter').oninput=e=>{
  $('results').innerHTML=modelRows(e.target.value)
  $('results').scrollTop=0
 }
 if($('rename'))$('rename').select()
}
