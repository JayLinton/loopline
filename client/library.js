let trash=[],retention=30,activity={},expiryTimer
const dayMs=86400000
function pruneTrash(){
 clearTimeout(expiryTimer)
 const now=Date.now(),before=trash
 trash=trash.filter(c=>c.deletedAt+retention*dayMs>now)
 if(trash.length){
  const next=trash.reduce((t,c)=>Math.min(t,c.deletedAt+retention*dayMs),now+dayMs)
  expiryTimer=setTimeout(pruneTrash,Math.max(100,next-now))
 }
 if(before.length!==trash.length){
  persist()
  if(['settings','trash'].includes(stack.at(-1)?.name))drawSheet()
 }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)pruneTrash()})
function discardChat(c){
 if(!c)return
 if(job?.chat===c)stop()
 const prev=chats,was=active
 trash.unshift({...c,deletedAt:Date.now()})
 chats=chats.filter(o=>o!==c)
 if(!chats.length)chats.push(conversation(++uid,tr('新对话'),tr('今天'),'','',preferred))
 if(active===c)active=chats[0]
 if(!persist()){active=was;chats=prev;trash.shift();return}
 pruneTrash()
 closeAll()
 if(was===c)choose(active)
 else renderList()
 notify(tr('已移入回收站'))
}
function discardImage(c,replacement=''){
 if(c===editing){c.pic=replacement;return true}
 if(!c.pic||c.pic===replacement){c.pic=replacement;return true}
 const image=conversation(++uid,tr('待发送照片'),tr('今天'),'','',c.model)
 trash.unshift({...image,deletedAt:Date.now(),imageOnly:true,pic:c.pic})
 c.pic=replacement
 if(!persist()){c.pic=trash.shift().pic;return false}
 pruneTrash()
 notify(tr('已移入回收站'))
 return true
}
function recoverChat(id){
 pruneTrash()
 const i=trash.findIndex(c=>c.id===id)
 if(i<0)return
 const item=trash.splice(i,1)[0]
 const {deletedAt,imageOnly,fileOnly,...chat}=item
 if(!usable(chat.model))chat.model=''
 const previous=active
 if(imageOnly||fileOnly)active=chat
 chats.unshift(chat)
 if(!persist()){active=previous;chats.shift();trash.splice(i,0,item);return}
 if(imageOnly||fileOnly){choose(chat);return notify(tr('已恢复至新草稿'))}
 renderList();renderThread();drawSheet();notify(tr('已恢复对话'))
}
const dayText=n=>language==='en'?n+(n===1?' day':' days'):n+' 天'
function trashPage(){
 const rows=trash.map(c=>{
  const days=dayText(Math.max(1,Math.ceil((c.deletedAt+retention*dayMs-Date.now())/dayMs)))
  const label=language==='en'?days+' left':days+'后永久删除'
  return '<div class="row">'+(c.imageOnly?'<img width="40" height="40" alt="" src="'+safe(c.pic)+'">':'')+'<span class="name">'+safe(c.title)+'<small>'+label+'</small></span><button class="restoreChat" data-do="recover:'+c.id+'">'+tr('恢复')+'</button>'+button('purge:'+c.id,'trash-2',tr('永久删除'),18,'erase')+'</div>'
 }).join('')
 return group(line('retention','history',tr('保留天数'),dayText(retention)),'',tr('保留期从删除时算起，包含对话中的图片与收藏。'))+
 (rows?group(rows,tr('最近删除'))+group(line('purge:all','trash-2',tr('清空回收站'),'','','red')):'<div class="emptyBin">'+svg('trash-2',35)+tr('回收站为空')+'</div>')
}
function showDays(){
 if($('daysDrawer'))return
 sheet.inert=true
 overlay.insertAdjacentHTML('beforeend','<div id="daysDrawer"><div class="notesShade" data-do="hideDays"></div>'+
  '<section id="daysPanel" role="dialog" aria-modal="true" aria-labelledby="daysTitle">'+
  '<div class="notesHandle"><i></i><h2 id="daysTitle">'+tr('保留天数')+'</h2>'+button('hideDays','x',tr('取消'),19)+'</div>'+
  '<div id="daysEdit"><label class="duration"><input id="keepDays" inputmode="numeric" enterkeyhint="done" autocomplete="off" aria-label="'+tr('保留天数')+'" value="'+retention+'"><span>'+tr('天')+'</span></label>'+
  '<div class="dayPresets">'+[7,14,30,90].map(n=>'<button data-do="presetDays:'+n+'">'+dayText(n)+'</button>').join('')+'</div>'+
  '<p id="daysHint" role="status"></p><button class="saveDays" data-do="saveDays">'+tr('保存')+'</button></div>'+
  '<div id="daysWarning" hidden></div></section></div>')
 const field=$('keepDays')
 field.oninput=refreshDays
 field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();saveDays()}}
 field.onfocus=()=>field.setSelectionRange(0,field.value.length)
 refreshDays()
 field.focus({preventScroll:true})
}
function validDays(value){return /^\d{1,3}$/.test(value)&&+value>=1&&+value<=365}
function refreshDays(){
 const value=$('keepDays').value,valid=validDays(value)
 if(language==='en')$('keepDays').nextElementSibling.textContent=+value===1?'day':'days'
 $('keepDays').setAttribute('aria-invalid',String(!valid))
 $('daysHint').classList.toggle('error',!valid)
 $('daysHint').textContent=tr(valid?'请输入 1 到 365 之间的整数。更改也会应用到已删除的对话。':'保留天数应为 1 至 365')
 for(const b of $('daysEdit').querySelectorAll('.dayPresets button'))b.setAttribute('aria-pressed',String(valid&&+value===+b.dataset.do.split(':')[1]))
}
function hideDays(){
 if(!$('daysDrawer'))return
 $('daysDrawer').remove()
 sheet.inert=false
 sheet.querySelector('[data-do="retention"]')?.focus({preventScroll:true})
}
function dismissDays(){
 if($('daysWarning').hidden)return hideDays()
 $('daysWarning').hidden=true
 $('daysEdit').hidden=false
 $('keepDays').focus({preventScroll:true})
}
function saveDays(confirmed=false){
 const value=$('keepDays').value
 if(!validDays(value)){refreshDays();return}
 const days=+value,cutoff=Date.now()-days*dayMs
 const count=trash.filter(c=>c.deletedAt<=cutoff).length
 const warning=$('daysWarning')
 if(count&&(!confirmed||warning.dataset.count!==String(count))){
  $('keepDays').blur()
  $('daysEdit').hidden=true
  warning.dataset.count=count
  warning.hidden=false
  warning.innerHTML='<p>'+safe(language==='en'?'Keeping items for '+dayText(days)+' will permanently delete '+count+(count===1?' item. ':' items. '):'保留期改为 '+dayText(days)+' 后，将立即永久删除 '+count+' 项。')+tr('此操作无法撤销。')+'</p>'+
   '<button class="saveDays danger" data-do="confirmDays">'+tr('立即永久删除')+'</button><button class="editAgain" data-do="editDays">'+tr('修改期限')+'</button>'
  warning.querySelector('.editAgain').focus({preventScroll:true})
  return
 }
 const prev=retention,old=trash
 retention=days
 trash=trash.filter(c=>c.deletedAt>cutoff)
 if(!persist()){retention=prev;trash=old;return}
 pruneTrash()
 hideDays()
 stack.at(-1).scroll=sheet.querySelector('.sheetBody').scrollTop
 drawSheet()
}
function confirmPurge(id){
 const all=id==='all',item=trash.find(c=>c.id===+id),count=trash.length
 if(!count||(!all&&!item)||$('purgeConfirm'))return
 const title=all?tr('清空回收站？'):tr('永久删除？')
 const message=all?(language==='en'?'Permanently delete '+count+(count===1?' item':' items')+' from Trash?':'将永久删除 '+count+' 项。'):
  (language==='en'?'Permanently delete “'+item.title+'”?':'将永久删除「'+item.title+'」。')
 showDeleteDialog('purge',id,title,message+(language==='en'?' ':'')+tr('此操作无法撤销。'),'cancelPurge','purgeOK',tr('永久删除'),sheet)
}
function confirmDiscard(c){
 if(!c||$('discardConfirm'))return
 closeAll()
 const message=language==='en'?'“'+c.title+'” and its attachments and bookmarks will stay in Trash for '+dayText(retention)+'.':
  '「'+c.title+'」及其附件和收藏将在回收站保留 '+retention+' 天。'
 showDeleteDialog('discard',c.id,tr('删除这段对话？'),message,'cancelDiscard','deleteOK:'+c.id,tr('删除对话'),app)
}
function showDeleteDialog(key,id,title,message,cancel,confirm,label,parent,cancelLabel=tr('取消')){
 const dialog=document.createElement('dialog')
 dialog.id=key+'Confirm'
 dialog.className='confirmBox'
 dialog.setAttribute('aria-labelledby',key+'Title')
 dialog.setAttribute('aria-describedby',key+'Message')
 dialog.innerHTML='<h2 id="'+key+'Title" tabindex="-1" autofocus>'+safe(title)+'</h2><p id="'+key+'Message">'+safe(message)+'</p>'+
  '<div><button data-do="'+cancel+'">'+safe(cancelLabel)+'</button><button data-do="'+confirm+'" class="danger">'+safe(label)+'</button></div>'
 dialog.onclose=()=>dialog.remove()
 dialog.onclick=e=>{
  if(e.target!==dialog)return
  const r=dialog.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()
 }
 dialog.dataset.target=id
 parent.append(dialog)
 dialog.showModal()
 return dialog
}
function purge(){
 const dialog=$('purgeConfirm')
 if(!dialog?.open||stack.at(-1)?.name!=='trash')return
 const id=dialog.dataset.target
 const old=trash
 trash=trash.filter(c=>id!=='all'&&c.id!==+id)
 dialog.close()
 if(!persist()){trash=old;return}
 stack.at(-1).scroll=sheet.querySelector('.sheetBody').scrollTop
 pruneTrash()
 drawSheet()
}
const two=n=>String(n).padStart(2,'0')
const dateKey=d=>d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())
function recordUsage(protocol,raw,history,msg){
 const u=JSON.parse(raw||'{}')
 let input=u.prompt_tokens,output=u.completion_tokens,total=u.total_tokens
 if(protocol==='anthropic'){
  input=u.input_tokens+(u.cache_creation_input_tokens||0)+(u.cache_read_input_tokens||0)
  output=u.output_tokens
 }else if(protocol==='gemini'){
  input=u.promptTokenCount
  total=u.totalTokenCount
  output=total>=input?total-input:u.candidatesTokenCount+(u.thoughtsTokenCount||0)
 }
 const valid=n=>Number.isSafeInteger(n)&&n>=0
 if(!valid(output)&&total>=input)output=total-input
 if(!valid(input)&&total>=output)input=total-output
 const missing=!valid(output)||input+output===0
 const estimated=!valid(input)||missing
 if(!valid(input)||input+output===0)input=history.reduce((n,m)=>n+estimate(m),0)
 if(missing)output=estimate({text:msg.text+(msg.reason||'')})
 msg.outputTokens=output
 msg.estimated=missing
 const day=dateKey(new Date())
 const bucket=perModel[msg.model]??={}
 for(const stats of [activity,bucket]){
  const row=stats[day]??=[0,0,0,0]
  row[0]++;row[1]+=input;row[2]+=output
  if(estimated)row[3]++
 }
}
let perModel={}
function filterOptions(state,key){
 if(key==='startup')return Object.entries(startupLabels).map(([id,label])=>[id,tr(label)])
 const ids=Object.keys(perModel)
 if(key==='provider')return [['',tr('全部服务商')],...[...new Set(ids.map(id=>id.split('.')[0]))].map(id=>[id,providers[id].label])]
 return [['',tr('全部模型')],...ids.filter(id=>!state.provider||id.split('.')[0]===state.provider)
  .map(id=>[id,modelName(id),state.provider?'':modelProvider(id).label])]
}
function usageFilters(state){
 return '<div class="statFilters">'+['provider','modelFilter'].map(key=>{
  const items=filterOptions(state,key)
  const [,label,sub]=items.find(([v])=>v===state[key])||items[0]
  const text=label+(sub?' · '+sub:'')
  return '<button id="'+key+'" data-do="filter:'+key+'" aria-haspopup="listbox" aria-expanded="false" aria-label="'+safe(items[0][1]+' · '+text)+'"><span>'+safe(text)+'</span>'+svg('chevron-down',15)+'</button>'
 }).join('')+'</div>'
}
function closeFilter(){
 const menu=$('filterMenu')
 if(!menu)return
 const state=stack.at(-1)
 const trigger=$(state.filter)
 delete state.filter
 menu.remove()
 trigger?.setAttribute('aria-expanded','false')
 trigger?.focus({preventScroll:true})
}
function openFilter(key){
 const state=stack.at(-1)
 if($('filterMenu')){
  const same=state.filter===key
  closeFilter()
  if(same)return
 }
 state.filter=key
 const trigger=$(key),items=filterOptions(state,key)
 trigger.setAttribute('aria-expanded','true')
 const menu=document.createElement('div')
 menu.id='filterMenu'
 menu.setAttribute('role','listbox')
 menu.setAttribute('aria-label',key==='startup'?tr('启动时打开'):items[0][1])
 menu.innerHTML=items.map(([id,label,sub],i)=>{
  const on=id===(key==='startup'?startup:state[key]||'')
  const action=key==='startup'?'startup:'+id:'filterPick:'+i
  return '<button role="option" aria-selected="'+on+'" data-do="'+action+'">'+
   (key==='modelFilter'&&id?modelLogo(modelId(id),18):'')+
   '<span>'+safe(label)+(sub?'<small>'+safe(sub)+'</small>':'')+'</span>'+(on?check():'')+'</button>'
 }).join('')+(items.length===1?'<p class="hint">'+tr('还没有用量记录')+'</p>':'')
 showOptions(menu,trigger,key==='provider')
}
// Both the settings page and the bottom sheet host anchored option lists.
function showOptions(menu,trigger,alignLeft){
 sheet.append(menu)
 const bounds=sheet.getBoundingClientRect(),rect=trigger.getBoundingClientRect()
 const left=(alignLeft?rect.left:rect.right-menu.offsetWidth)-bounds.left
 const below=Math.min(bounds.bottom,visibleHeight()-safeBottom)-rect.bottom-16
 const above=rect.top-Math.max(bounds.top,safeTop)-16
 const flip=below<Math.min(menu.offsetHeight,300)&&above>below
 menu.style.left=Math.max(10,Math.min(bounds.width-menu.offsetWidth-10,left))+'px'
 menu.style.maxHeight=Math.min(394,flip?above:below)+'px'
 menu.style.top=((flip?rect.top-menu.offsetHeight-7:rect.bottom+7)-bounds.top)+'px'
 menu.style.transformOrigin=(alignLeft?'left':'right')+(flip?' bottom':' top')
 const selected=menu.querySelector('[aria-selected=true]')||menu.querySelector('button')
 menu.scrollTop=selected.offsetTop-(menu.clientHeight-selected.offsetHeight)/2
 selected.focus({preventScroll:true})
 menu.onkeydown=e=>{
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
  e.preventDefault()
  const buttons=[...menu.querySelectorAll('button')]
  const i=buttons.indexOf(document.activeElement)
  const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:i+(e.key==='ArrowDown'?1:-1)
  buttons[next]?.focus()
 }
}
function pickFilter(index){
 const state=stack.at(-1),key=state.filter
 const id=filterOptions(state,key)[index][0]
 if(key==='provider'&&id!==(state.provider||''))state.modelFilter=''
 state[key]=id
 closeFilter()
 state.scroll=sheet.querySelector('.sheetBody').scrollTop
 drawSheet()
 $(key).focus({preventScroll:true})
}
window.addEventListener('resize',closeFilter)
function filteredActivity(state){
 if(state.modelFilter)return perModel[state.modelFilter]
 if(!state.provider)return activity
 const result={}
 for(const [id,days] of Object.entries(perModel)){
  if(id.split('.')[0]!==state.provider)continue
  for(const [date,counts] of Object.entries(days)){
   const row=result[date]??=[0,0,0,0]
   counts.forEach((n,i)=>row[i]+=n)
  }
 }
 return result
}
function changeMonth(step){
 const state=stack.at(-1),m=state.month
 state.month=new Date(m.getFullYear(),m.getMonth()+step,1)
 state.day=''
 drawSheet()
}
function usagePage(state){
 const daily=filteredActivity(state)
 const today=dateKey(new Date())
 const month=state.month??=new Date()
 const key=dateKey(month).slice(0,7),current=key===today.slice(0,7)
 const year=month.getFullYear(),m=month.getMonth(),length=new Date(year,m+1,0).getDate()
 const entries=Object.entries(daily).filter(([k])=>k.startsWith(key+'-'))
 const [count,incoming,outgoing,estimated]=entries.reduce((r,[,v])=>r.map((n,i)=>n+v[i]),[0,0,0,0])
 const max=Math.max(1,...entries.map(([,v])=>v[0]))
 const fmt=n=>n.toLocaleString(language)
 const title=month.toLocaleDateString(language,{month:'long',year:'numeric'})
 const head='<div class="months">'+button('month:-1','chevron-left',tr('上个月'))+'<strong>'+title+'</strong>'+button('month:1','chevron-right',tr('下个月'),21,'',current?'disabled':'')+'</div>'
 const metric=(label,n)=>'<div><small>'+tr(label)+'</small><b>'+fmt(n)+'</b></div>'
 const totals='<div class="totals">'+metric('回复次数',count)+metric('活跃天数',entries.length)+metric('输入 Token',incoming)+metric('输出 Token',outgoing)+'</div>'
 const selected=state.day|| (current?today:key+'-01')
 const labels=language==='en'?['Mo','Tu','We','Th','Fr','Sa','Su']:[...'一二三四五六日']
 let grid=labels.map(s=>'<span>'+s+'</span>').join('')
 const offset=(new Date(year,m,1).getDay()+6)%7
 for(let i=1;i<=length;i++){
  const k=key+'-'+two(i),n=daily[k]?.[0]||0
  grid+='<button data-do="day:'+k+'" style="grid-column:'+((offset+i-1)%7+1)+'" aria-pressed="'+(k===selected)+'" data-heat="'+Math.ceil(4*n/max)+'" '+(k>today?'disabled':'')+' aria-label="'+k+' · '+n+' '+tr('回复次数')+'">'+i+'</button>'
 }
 const [n,a,b]=daily[selected]||[0,0,0]
 const legend='<div class="legend">'+tr('少')+[0,1,2,3,4].map(i=>'<i data-heat="'+i+'"></i>').join('')+tr('多')+'</div>'
 const note=language==='en'?'Filters cover usage since 0.17.0. Estimated usage for '+estimated+' replies this month.':'筛选统计从 0.17.0 开始。本月有 '+estimated+' 次用量为估算值。'
 return usageFilters(state)+head+totals+'<div class="calendar"><div class="calendarTitle">'+tr('每日回复')+legend+'</div><div class="dates">'+grid+'</div><div class="dayInfo"><span>'+selected.slice(5).replace('-',' / ')+'</span>'+n+' '+tr('次回复')+' · '+fmt(a+b)+' Tokens</div></div><p class="note">'+note+'</p>'
}
let storageId=0,clearing=false
function measureStorage(clear=false){
 const id=++storageId
 clearing=clear
 if(clear){
  $('disk').querySelector('.row .disk2').parentElement.querySelector('.value').innerHTML='<span class="cacheSpinner" role="status" aria-label="'+tr('正在清理…')+'"></span>'
  $('disk').querySelectorAll('button').forEach(b=>b.disabled=true)
 }else $('disk').innerHTML='<p class="hint">'+tr('正在计算…')+'</p>'
 Mori.storage(id,clear)
}
function sizeLabel(bytes){
 let n=bytes,i=0
 while(n>=1024&&i<3){n/=1024;i++}
 return n.toLocaleString(language,{maximumFractionDigits:2})+' '+['B','KiB','MiB','GiB'][i]
}
window.storageResult=(id,sizes)=>{
 if(id!==storageId||!$('disk'))return
 if(!sizes){$('disk').innerHTML=group(line('rescan','rotate-cw',tr('重新计算')),'',tr('暂时无法获取存储空间'));return}
 const total=sizes.reduce((n,x)=>n+x,0)
 const rows=sizes.map((n,i)=>'<div class="row"><i class="disk'+i+'"></i><span class="name">'+tr(['应用','用户数据','缓存'][i])+'</span><span class="value">'+sizeLabel(n)+'</span></div>').join('')
 const bars=sizes.map((n,i)=>'<i class="disk'+i+'" style="flex:'+n+'"></i>').join('')
 $('disk').innerHTML='<div class="diskTotal"><small>'+tr('已占用')+'</small><strong>'+sizeLabel(total)+'</strong><div>'+bars+'</div></div>'+
 group(rows,'',tr('用量由 Android 统计。用户数据包含回收站。'))+
 group(line('clearCache','trash-2',tr('清理缓存'),'','','clean')+line('rescan','rotate-cw',tr('重新计算'),'',''),'',tr('清理网页、模型目录和版本缓存。系统缓存可能保留，对话和密钥不受影响。'))
 if(clearing)notify(tr('已完成缓存清理'))
}
function confirmCache(){
 const dialog=document.createElement('dialog')
 dialog.id='cacheConfirm'
 dialog.className='confirmBox'
 dialog.innerHTML='<h2>'+tr('清理缓存？')+'</h2><p>'+tr('将清理网页、模型目录和版本缓存。对话、图片和密钥会保留。')+'</p><div><button data-do="cancelCache">'+tr('取消')+'</button><button data-do="confirmClear">'+tr('清理缓存')+'</button></div>'
 dialog.onclose=()=>dialog.remove()
 $('disk').append(dialog)
 dialog.showModal()
}
