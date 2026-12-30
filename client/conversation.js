let compression='extract'
function compressionHelp(){
 return tr(compression==='off'?'保留完整上下文，接近上限时提醒。':compression==='recent'?'达到 85% 后仅发送最近的对话，原消息保留。':'达到 85% 后摘录早期消息的开头与结尾，不额外计费。')
}
let haptics=true,sharing='always'
const sharingLabels={always:'始终携带',ask:'每次询问',isolate:'自动隔离'}
function originFor(id){
 if(!id)return ''
 const p=modelProvider(id)
 return p?.endpoint?JSON.stringify([id.split('.')[0],p.endpoint,p.protocol||'openai']):''
}
function markOrigins(c){
 function normalize(m){
  if(typeof m.origin!=='string'||!m.origin.endsWith(',"responses"]'))return
  try{
   const [id,endpoint,protocol]=JSON.parse(m.origin)
   if(protocol==='responses')m.origin=JSON.stringify([id,endpoint,'openai'])
  }catch{}
 }
 c.messages.forEach((m,i)=>{
  normalize(m)
  const next=c.messages[i+1]
  if(m.origin===undefined)m.origin=originFor(m.role==='ai'?m.model:next?.role==='ai'&&!next.alternatives?.length?next.model:'')
  for(const alt of m.alternatives||[]){
   normalize(alt)
   if(alt.origin===undefined)alt.origin=originFor(alt.model)
  }
 })
}
function sharingOptions(){
 return group(Object.entries(sharingLabels).map(([id,label])=>line('sharing:'+id,'',tr(label),'',sharing===id?check():'')).join(''),
  tr('跨服务商上下文'),tr('切换服务商后，是否发送其他服务商的历史消息及附件。自动隔离仅发送当前服务商的记录和新输入。'))
}
function confirmHistory(p,onAllow,onIsolate){
 if($('shareConfirm'))return
 const d=document.createElement('dialog')
 d.id='shareConfirm'
 d.className='confirmBox'
 d.setAttribute('aria-labelledby','shareTitle')
 const detail=language==='en'?'Send history from other providers, including any attachments, to '+p.label+'?':'本次将向「'+p.label+'」发送其他服务商的历史消息，可能包含附件。'
 d.innerHTML='<h2 id="shareTitle">'+tr('携带跨服务商上下文？')+'</h2><p>'+safe(detail)+'</p>'+
  '<div><button value="yes">'+tr('本次携带')+'</button></div>'+
  (onIsolate?'<div><button value="no">'+tr('本次隔离')+'</button></div>':'')+
  '<div><button autofocus value="cancel">'+tr('取消')+'</button></div>'
 d.onclick=e=>{
  const value=e.target.closest('button')?.value
  if(!value&&e.target!==d)return
  d.close();d.remove()
  if(value==='yes')onAllow()
  if(value==='no')onIsolate?.()
 }
 d.onclose=()=>d.remove()
 app.append(d);d.showModal()
}
function versionsOf(m){
 const {alternatives=[],version=0,...current}=m
 const all=alternatives.slice()
 all.splice(version,0,current)
 return all
}
function versionsBar(m,i){
 if(!m.alternatives?.length)return ''
 return '<div class="versions">'+button('version:'+i+':prev','chevron-left',tr('上一版'),16,'',m.version?'':'disabled')+
  (m.version+1)+' / '+(m.alternatives.length+1)+button('version:'+i+':next','chevron-right',tr('下一版'),16,'',m.version<m.alternatives.length?'':'disabled')+'</div>'
}
function switchVersion(i,step){
 if(job?.chat===active)return notify(tr('请先停止正在生成的回复'))
 const m=active.messages[i],all=versionsOf(m),v=m.version+(step==='prev'?-1:1)
 if(!all[v])return
 const el=scrollArea.querySelector('[data-msg="'+i+'"]')
 const top=el.getBoundingClientRect().top
 const next=all.splice(v,1)[0]
 active.messages[i]={...next,version:v,alternatives:all,saved:m.saved}
 if(!persist()){active.messages[i]=m;return}
 renderThread();renderList()
 const target=scrollArea.querySelector('[data-msg="'+i+'"]')
 scrollArea.scrollTop+=target.getBoundingClientRect().top-top
 if(target.getBoundingClientRect().bottom<100)target.scrollIntoView({block:'end'})
}
function undoRetry(j){
 if(!j.previous)return false
 j.chat.messages[j.index]=j.previous
 return true
}
const estimate=m=>6+Math.ceil(m.text.replace(/[^\x00-\x7F]/g,'xxxx').length/3.6)+(m.pic?1024:0)+(m.file?Math.ceil(m.file.size/3):0)
function capacity(id){
 const n=modelProvider(id).limits?.[id.split('.')[1]]
 return Number.isSafeInteger(n)&&n>=512?n:32768
}
function contextStats(c,end=c.messages.length,draft=false,isolate=sharing==='isolate'){
 const target=originFor(c.model)
 const pending=draft&&draftFor(c)
 if(pending&&pending!==c)end=pending.index
 const list=c.messages.slice(c.start||0,end).filter(m=>!m.error&&(!isolate||m.origin===target))
 if(pending&&(pending.draft||pending.pic||pending.file))list.push({text:pending.draft||'',pic:pending.pic,file:pending.file})
 const limit=capacity(c.model),used=list.reduce((n,m)=>n+estimate(m),0)
 return {list,used,limit,ratio:used/limit}
}
// Extract short excerpts locally. Never mutate the transcript or request a second completion.
function outbound(c,at,isolate=sharing==='isolate'){
 const {list,limit,ratio}=contextStats(c,at,false,isolate)
 if(compression==='off'||c.compress===false||ratio<.85||list.length<2)return list
 const tail=[list.pop()]
 let size=estimate(tail[0])
 while(list.length&&size+estimate(list.at(-1))<=limit*.55){
  size+=estimate(list.at(-1))
  tail.unshift(list.pop())
 }
 if(tail[0].role!=='me'&&tail.length>1)tail.shift()
 if(!list.length||compression==='recent')return tail
 const budget=Math.floor(Math.min(limit*.16,limit*.82-size))
 if(budget<80)return tail
 const head=tr('早期对话摘录（省略图片）')
 const notes=[]
 let foreign=false
 let used=estimate({text:head})
 for(const m of list.reverse()){
  const line=(m.role==='me'?'Q: ':'A: ')+(m.text.length>180?m.text.slice(0,96)+' … '+m.text.slice(-80):m.text).slice(0,budget-used).replace(/\s+/g,' ')
  const cost=estimate({text:line})
  if(used+cost>budget)break
  if(m.origin!==originFor(c.model))foreign=true
  notes.unshift(line);used+=cost
 }
 if(notes.length){
  const text=head+'\n'+notes.join('\n')
  if(tail[0].role==='me')tail[0]={...tail[0],foreign,text:text+'\n\n'+tail[0].text}
  else tail.unshift({role:'me',origin:originFor(c.model),foreign,text})
 }
 return tail
}
function updateUsage(){
 const meter=$('usage')
 if(!active.model){meter.hidden=true;return}
 const s=contextStats(active,active.messages.length,true)
 meter.hidden=s.ratio<.8
 meter.textContent=tr('上下文约 ')+Math.round(s.ratio*100)+'%'+(s.ratio>=.85&&compression!=='off'&&active.compress!==false?' · '+tr('自动压缩'):'')
}
function usagePercent(ratio){
 return ratio>0&&ratio<.01?'<1%':Math.round(ratio*100)+'%'
}
function contextPercent(){
 return active.model?usagePercent(contextStats(active,active.messages.length,true).ratio):''
}
function contextOptions(){
 if(!active.model)return group(line('models','orbit',tr('选择模型')))
 const {used,limit,ratio}=contextStats(active,active.messages.length,true)
 const source=modelProvider(active.model).limits?.[active.model.split('.')[1]]?tr('服务商'):tr('估算上限')
 const label=tr('上下文用量'),pct=Math.min(100,ratio*100)
 return group(`<div class="meter ${ratio>=1?'full':ratio>=.8?'near':''}">
  <div><span>${label}</span><strong>${safe(usagePercent(ratio))}</strong></div>
  <div class="track" role="progressbar" aria-label="${label}" aria-valuenow="${pct.toFixed(2)}"><i style="width:${pct}%;min-width:${used?5:0}px"></i></div>
  <div><small>${used.toLocaleString()} / ${limit.toLocaleString()} tokens</small><small>${source}</small></div>
 </div>`+
  (compression==='off'?'':toggle('compress','layers-2',tr('自动压缩'),active.compress!==false)),'',compressionHelp())+
  group(line('boundary:'+active.messages.length,'scan-line',tr('清除上下文'),'','','red')+(active.start?line('boundary:0','undo-2',tr('恢复全部上下文')):''))
}
function setStart(n){
 if(job?.chat===active)return notify(tr('请先停止正在生成的回复'))
 const prior=active.start
 active.start=n
 if(!persist()){active.start=prior;return}
 closeAll();renderThread();notify(n?tr('已更新上下文，原消息保留'):tr('已恢复全部上下文'))
}
function boundaryMark(){
 return '<button class="cut" data-do="context">'+tr('上下文从这里开始')+'</button>'
}
function highlightText(s,q){
 if(!q)return safe(s)
 const lower=s.toLowerCase()
 let out='',start=0,i
 while((i=lower.indexOf(q,start))>=0){
  out+=safe(s.slice(start,i))+'<mark>'+safe(s.slice(i,i+q.length))+'</mark>'
  start=i+q.length
 }
 return out+safe(s.slice(start))
}
function searchResults(list,q,history=false){
 if(!q)return ''
 const rows=[]
 for(const c of list){
  const title=highlightText(c.title,q)
  let matched=false
  const when=c.updated||Date.now(),group=dayGroup(when)
  const date=group===tr('今天')||group===tr('昨天')?group:new Date(when).toLocaleDateString(language,{month:'short',day:'numeric'})
  function row(action,description){
   const heading='<strong>'+title+'</strong>'
   if(!history)return '<button class="hit" data-do="'+action+'">'+heading+description+'</button>'
   return '<button class="hit historyHit" data-do="'+action+'"><i>'+svg('message-square',17)+'</i><div>'+heading+description+'</div><time>'+safe(date)+'</time></button>'
  }
  c.messages.forEach((m,i)=>{
   const at=m.text.toLowerCase().indexOf(q)
   if(at<0)return
   matched=true
   const excerpt=(at>20?'…':'')+m.text.slice(Math.max(0,at-20),at+q.length+45)
   rows.push(row('hit:'+c.id+':'+i,'<span>'+highlightText(excerpt,q)+'</span>'))
  })
  if(!matched&&c.title.toLowerCase().includes(q))rows.push(row('chat:'+c.id,''))
 }
 return rows.join('')||'<p class="hint">'+tr('没有匹配的对话')+'</p>'
}
function visitHit(c,i){
 const q=($('inside')||$('find')).value.trim().toLowerCase()
 choose(c)
 const msg=scrollArea.querySelector('[data-msg="'+i+'"]')
 if(!msg)return
 const walker=document.createTreeWalker(msg.querySelector('.answer,.bubble')||msg,NodeFilter.SHOW_TEXT)
 const nodes=[]
 while(walker.nextNode())if(walker.currentNode.data.toLowerCase().includes(q))nodes.push(walker.currentNode)
 for(const node of nodes){
  const span=document.createElement('span')
  span.innerHTML=highlightText(node.data,q)
  node.replaceWith(span)
 }
 const target=msg.querySelector('mark')||msg
 target.scrollIntoView({block:'center'})
 followingLatest=bottomGap()<3
}
