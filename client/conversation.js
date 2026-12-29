let haptics=true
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
const estimate=m=>6+Math.ceil(m.text.replace(/[^\x00-\x7F]/g,'xxxx').length/3.6)+(m.pic?1024:0)
function capacity(id){
 const n=modelProvider(id).limits?.[id.split('.')[1]]
 return Number.isSafeInteger(n)&&n>=512?n:32768
}
function contextStats(c,end=c.messages.length,draft=false){
 const list=c.messages.slice(c.start||0,end).filter(m=>!m.error)
 if(draft&&(c.draft||c.pic))list.push({text:c.draft||'',pic:c.pic})
 const limit=capacity(c.model),used=list.reduce((n,m)=>n+estimate(m),0)
 return {list,used,limit,ratio:used/limit}
}
// Extract short excerpts locally. Never mutate the transcript or request a second completion.
function outbound(c,at){
 const {list,limit,ratio}=contextStats(c,at)
 if(c.compress===false||ratio<.85||list.length<2)return list
 const tail=[list.pop()]
 let size=estimate(tail[0])
 while(list.length&&size+estimate(list.at(-1))<=limit*.55){
  size+=estimate(list.at(-1))
  tail.unshift(list.pop())
 }
 if(!list.length)return tail
 const budget=Math.floor(Math.min(limit*.16,limit*.82-size))
 if(budget<80)return tail
 const head=tr('早期对话摘录（省略图片）')
 const notes=[]
 let used=estimate({text:head})
 for(const m of list.reverse()){
  const line=(m.role==='me'?'Q: ':'A: ')+m.text.slice(0,Math.min(180,budget-used)).replace(/\s+/g,' ')
  const cost=estimate({text:line})
  if(used+cost>budget)break
  notes.unshift(line);used+=cost
 }
 if(notes.length){
  const text=head+'\n'+notes.join('\n')
  if(tail[0].role==='me')tail[0]={...tail[0],text:text+'\n\n'+tail[0].text}
  else tail.unshift({role:'me',text})
 }
 return tail
}
function updateUsage(){
 const meter=$('usage')
 if(!active.model){meter.hidden=true;return}
 const s=contextStats(active,active.messages.length,true)
 meter.hidden=s.ratio<.8
 meter.textContent=tr('上下文约 ')+Math.round(s.ratio*100)+'%'+(s.ratio>=.85&&active.compress!==false?' · '+tr('自动压缩'):'')
}
function contextOptions(){
 if(!active.model)return group(line('models','orbit',tr('选择模型')))
 const {used,limit,ratio}=contextStats(active,active.messages.length,true)
 const source=modelProvider(active.model).limits?.[active.model.split('.')[1]]?tr('服务商'):tr('估算上限')
 return group('<div class="meter"><strong>'+tr('上下文约 ')+Math.round(ratio*100)+'%</strong><progress max="1" value="'+Math.min(1,ratio)+'"></progress><small>'+used.toLocaleString()+' / '+limit.toLocaleString()+' tokens · '+source+'</small></div>'+
  toggle('compress','layers-2',tr('自动压缩'),active.compress!==false),'',tr('达到 85% 时自动摘录早期文字，省略早期图片。原消息保留。'))+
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
function searchResults(list,q){
 if(!q)return ''
 const rows=[]
 for(const c of list){
  const title=highlightText(c.title,q)
  let matched=false
  c.messages.forEach((m,i)=>{
   const at=m.text.toLowerCase().indexOf(q)
   if(at<0)return
   matched=true
   const excerpt=(at>20?'…':'')+m.text.slice(Math.max(0,at-20),at+q.length+45)
   rows.push('<button class="hit" data-do="hit:'+c.id+':'+i+'"><strong>'+title+'</strong><span>'+highlightText(excerpt,q)+'</span></button>')
  })
  if(!matched&&c.title.toLowerCase().includes(q))rows.push('<button class="hit" data-do="chat:'+c.id+'"><strong>'+title+'</strong></button>')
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
