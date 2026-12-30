// System shares create drafts, never a network request.
window.incomingShare=data=>{
 if(data.file){
  data.file.name=data.file.name.replace(/[\\/\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').slice(-128)
  if(!validFile(data.file))return notify(tr('无法读取分享内容，请检查格式、大小及读取权限'))
 }
 if(!overlay.hidden && stack.some(f=>f.name==='provider'&&providerSettings(f.draft)!==f.initial)){
  if(data.create)return notify(tr('请先保存服务商设置'))
  const pending=conversation(++uid,tr('分享的内容'),tr('今天'),'','',preferred)
  Object.assign(pending,{draft:data.text||'',file:data.file,pic:data.pic||'',updated:Date.now()})
  chats.unshift(pending)
  if(persist()){renderList();notify(tr('已保存到新对话草稿'))}
  return
 }
 if(batch)endBatch()
 createChat()
 if(data.create){scheduleSave();return}
 active.draft=input.value=data.text||''
 active.pic=data.pic||''
 active.file=data.file
 active.updated=Date.now()
 active.title=(data.file?.name||data.text?.trim()||tr('分享的图片')).slice(0,48)
 composer();renderThread();renderList()
 if(persist())notify(tr('已添加到新对话'))
}

let batch=null
function startBatch(id){
 if(!batch){
  closeAll()
  setChatSearch(false)
  batch=new Set()
  app.classList.add('batching')
  if(haptics)Mori.tick()
 }
 if(batch.has(id))batch.delete(id);else batch.add(id)
 batchUI()
}
function batchUI(){
 const rows=[...$('chats').querySelectorAll('.chatitem')]
 const all=rows.length&&rows.every(r=>batch.has(+r.querySelector('.title').dataset.do.slice(5)))
 const pin=[...batch].some(id=>!chats.find(c=>c.id===id)?.pinned)
 for(const row of rows){
  const b=row.querySelector('.title'),checked=batch.has(+b.dataset.do.slice(5))
  b.setAttribute('aria-pressed',String(checked))
  b.innerHTML='<i>'+(checked?svg('check',14):'')+'</i><span>'+safe(b.title)+'</span>'
 }
 if(!$('batchHeader'))$('sideTools').insertAdjacentHTML('beforeend','<div id="batchHeader"></div>')
 $('batchHeader').innerHTML='<div class="batchHead"><button data-do="batchExit">'+tr('取消')+'</button><strong>'+
 (language==='en'?batch.size+' selected':'已选 '+batch.size+' 项')+'</strong><button data-do="batchAll">'+(all?tr('取消全选'):tr('全选'))+'</button></div>'
 $('sideEnd').innerHTML='<div class="batchEnd">'+
  '<button data-do="batchPin" '+(batch.size?'':'disabled')+'>'+svg(pin?'pin':'pin-off',18)+(pin?tr('置顶'):tr('取消置顶'))+'</button>'+
  '<button data-do="batchDelete" class="danger" '+(batch.size?'':'disabled')+'>'+svg('trash-2',18)+tr('删除')+'</button></div>'
}
function endBatch(){
 if(!batch)return
 batch=null
 app.classList.remove('batching')
 renderSide()
}
function batchAction(action){
 if(!batch)return
 const list=chats.filter(c=>batch.has(c.id))
 if(action==='batchExit')return endBatch()
 if(action==='batchAll'){
  const ids=[...$('chats').querySelectorAll('.chatitem .title')].map(b=>+b.dataset.do.slice(5))
  batch=new Set(ids.every(id=>batch.has(id))?[]:ids)
  return batchUI()
 }
 if(!list.length)return
 if(action==='batchPin'){
  const old=list.map(c=>c.pinned),next=list.some(c=>!c.pinned)
  list.forEach(c=>c.pinned=next)
  if(!persist()){list.forEach((c,i)=>c.pinned=old[i]);return}
  return endBatch()
 }
 if(action==='batchDelete'){
  const label=language==='en'?'Delete '+list.length+' conversations?':'删除 '+list.length+' 段对话？'
  const copy=language==='en'?'You can restore them from Trash for '+dayText(retention)+'.':'可在 '+retention+' 天内从回收站恢复。'
  return showDeleteDialog('discard','batch',label,copy,'cancelDiscard','batchConfirm',tr('删除'),app)
 }
 if(action!=='batchConfirm'||!$('discardConfirm')?.open||$('discardConfirm').dataset.target!=='batch')return
 $('discardConfirm').close()
 if(list.includes(job?.chat))return notify(tr('请先停止正在生成的回复'))
 const before=chats,was=active,oldTrash=trash
 chats=chats.filter(c=>!batch.has(c.id))
 if(!chats.length)chats.push(conversation(++uid,tr('新对话'),tr('今天'),'','',preferred))
 if(list.includes(active))active=chats[0]
 const now=Date.now()
 // Keep lazy record serializers intact while moving whole conversations.
 list.forEach(c=>c.deletedAt=now)
 trash=[...list,...trash]
 if(!persist()){
  list.forEach(c=>delete c.deletedAt)
  chats=before;active=was;trash=oldTrash;return
 }
 endBatch();pruneTrash()
 if(was!==active){choose(active);sidebar(true)}
 notify(tr('已移入回收站'))
}

// Render only the chosen answer. Do not include reasoning, prompts, URLs behind labels or other messages.
function cardLayout(m){
 const copy={...m};splitThinking(copy)
 const template=document.createElement('template')
 template.innerHTML=renderMarkdown(copy.text)
 const measure=document.createElement('canvas').getContext('2d'),pages=[[]]
 let y=160
 function block(text,style='body'){
  const code=style==='code',size=style==='title'?47:code?30:36
  const lineHeight=Math.round(size*1.62),font=(style==='title'?'bold ':'')+size+'px '+(code?'monospace':'sans-serif')
  measure.font=font
  function line(s){
   if(y+lineHeight>11500){pages.push([]);y=160}
   pages.at(-1).push({y,s,font,style,lineHeight})
   y+=lineHeight
  }
  const indent=style==='quote'||code?32:0
  for(const part of text.replace(/\n+$/,'').split('\n')){
   let s='',width=0
   for(const word of part.match(/[A-Za-z0-9_]{1,22}|./gu)||[]){
    const advance=measure.measureText(word).width
    if(width+advance>820-indent*2&&s){line(s);s='';width=0}
    width+=advance;s+=word
   }
   line(s)
  }
  y+=code?36:25
 }
 const dom=template.content
 dom.querySelectorAll('button,.readbar,.katex-html').forEach(n=>n.remove())
 dom.querySelectorAll('br').forEach(n=>n.replaceWith('\n'))
 dom.querySelectorAll('math').forEach(n=>n.replaceWith(n.querySelector('annotation')?.textContent||n.textContent))
 dom.querySelectorAll('img').forEach(n=>n.replaceWith(n.alt))
 for(const n of dom.children){
  const text=n.textContent.trim()
  if(!text)continue
  if(n.matches('ul,ol')){
   for(const [j,li] of Array.from(n.children).entries())block((n.matches('ol')?(j+(n.start||1))+'.  ':'•  ')+li.textContent.trim())
  }else if(n.querySelector('table')||n.matches('table')){
   block([...n.querySelectorAll('tr')].map(r=>[...r.cells].map(c=>c.textContent).join('   │   ')).join('\n'),'code')
  }else if(n.querySelector('pre')||n.matches('pre'))block((n.querySelector('pre')||n).textContent,'code')
  else block(text,n.matches('h1,h2,h3,h4,h5,h6')?'title':n.matches('blockquote')?'quote':'body')
 }
 if(!pages[0].length)block(copy.text)
 return pages
}
let imagePages=[],cardIndex=0
function renderCard(i){
 const canvas=$('replyCard'),lines=imagePages[i]
 if(!canvas||!lines)return
 cardIndex=i
 canvas.width=960
 canvas.height=lines.at(-1).y+lines.at(-1).lineHeight+116
 const ctx=canvas.getContext('2d'),dark=document.documentElement.dataset.theme==='dark'
 const ink=dark?'#eeeff3':'#1b1d23',muted=dark?'#a6a9b5':'#686c76'
 ctx.fillStyle=dark?'#191a1d':'#fff'
 ctx.fillRect(0,0,960,canvas.height)
 ctx.textBaseline='middle'
 ctx.save();ctx.translate(63,44);ctx.scale(.74,.74);ctx.fillStyle='#e14c2b'
 ctx.fill(new Path2D(document.querySelector('.mori path')?.getAttribute('d')||monogram.match(/ d="([^"]+)/)[1]))
 ctx.restore()
 ctx.fillStyle=ink;ctx.font='bold 42px sans-serif';ctx.fillText('Loopline',152,82)
 ctx.fillStyle=muted;ctx.font='26px sans-serif';ctx.textAlign='right'
 ctx.fillText(new Date().toLocaleDateString(language),890,84);ctx.textAlign='left'
 for(const {s,style,y,lineHeight:h,font} of lines){
  if(style==='quote'||style==='code'){
   ctx.fillStyle=style==='quote'?'#c1c6cf':dark?'#24262c':'#f4f5f8'
   ctx.fillRect(68,y,style==='quote'?5:824,h+1)
  }
  ctx.fillStyle=style==='quote'?muted:ink;ctx.font=font
  ctx.fillText(s,style==='quote'||style==='code'?99:69,y+h/2,style==='quote'||style==='code'?762:822)
 }
 ctx.fillStyle=dark?'#36373b':'#e1e3e8';ctx.fillRect(70,canvas.height-86,820,2)
 ctx.fillStyle=muted;ctx.font='25px sans-serif'
 ctx.fillText(tr('内容由 AI 生成'),70,canvas.height-44)
 ctx.textAlign='right';ctx.fillText(imagePages.length>1?(i+1)+' / '+imagePages.length:'Loopline',890,canvas.height-44)
 $('cardPaging').hidden=imagePages.length===1
 $('cardNumber').textContent=(i+1)+' / '+imagePages.length
 $('prevCard').disabled=!i;$('nextCard').disabled=i===imagePages.length-1
 sheet.querySelector('.sheetBody').scrollTop=0
}
function shareReply(m,id){
 if(!m?.text?.trim())return notify(tr('暂无可分享的内容'))
 try{
  imagePages=cardLayout(m)
  push('replyImage',id)
  renderCard(0)
 }catch{if($('replyCard'))closeAll();notify(tr('无法生成图片'))}
}
function exportImage(save){
 const canvas=$('replyCard')
 if(!canvas)return
 try{
  const data=canvas.toDataURL('image/png').split(',')[1]
  if(!data)throw Error()
  Mori.exportCard(data,save)
 }catch{notify(tr('无法生成图片'))}
}