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

// Only render the selected answer. Link destinations and hidden reasoning stay private.
const cardSans='Roboto, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif'
const cardMono='"Roboto Mono", "Cascadia Mono", Consolas, "Liberation Mono", monospace'
function cardLayout(m){
 const copy={...m}
 splitThinking(copy)
 if(!copy.text.trim()||copy.text.trimStart().startsWith('<think>'))return []
 const template=document.createElement('template')
 template.innerHTML=renderMarkdown(copy.text)
 const root=template.content
 root.querySelectorAll('button,.katex-html').forEach(n=>n.remove())
 root.querySelectorAll('math').forEach(n=>n.replaceWith(n.querySelector('annotation')?.textContent||n.textContent))
 const measure=document.createElement('canvas').getContext('2d')
 const pages=[]
 let page,y
 function nextPage(){
  page={ops:[],bottom:160}
  pages.push(page)
  y=160
 }
 nextPage()
 const bottom=11400
 const body={size:35,color:'body'}
 const colors={keyword:'keyword','selector-tag':'keyword',tag:'keyword',literal:'keyword',string:'string',regexp:'string',attr:'string',doctag:'string',title:'blue',name:'blue',built_in:'blue',type:'blue',number:'number',variable:'number',symbol:'number',comment:'muted',quote:'muted'}
 function font(s){
  return (s.italic?'italic ':'')+(s.bold?'bold ':s.medium?'500 ':'')+s.size+'px '+(s.mono?cardMono:cardSans)
 }
 function width(text,s){
  measure.font=font(s)
  return measure.measureText(text).width
 }
 function rich(node,style){
  const runs=[]
  function walk(n,s){
   if(n.nodeType===3){
    if(n.data)runs.push({text:n.data.replace(/\t/g,'    '),style:s})
    return
   }
   if(n.nodeType!==1)return
   if(n.matches('br')){runs.push({text:'\n',style:s});return}
   const t={...s}
   if(n.matches('strong,b')){t.bold=true;t.color='ink'}
   if(n.matches('em,i'))t.italic=true
   if(n.matches('del,s'))t.strike=true
   if(n.matches('a'))t.color='blue'
   if(n.matches('code')&&!s.mono)Object.assign(t,{mono:true,chip:true,size:Math.round(s.size*.88),color:'code'})
   for(const name of n.classList){
    const key=name.startsWith('hljs-')?name.slice(5):''
    if(colors[key])t.color=colors[key]
    if(key==='comment')t.italic=true
   }
   for(const child of n.childNodes)walk(child,t)
  }
  for(const n of node)walk(n,style)
  return runs
 }
 // Keep a line's style runs separate so bold, links and code survive automatic wrapping.
 function wrap(runs,max,continuation=0){
  const lines=[]
  let line={parts:[],width:0}
  function newline(indent=0){
   lines.push(line)
   line={parts:[],width:indent}
  }
  function append(text,s){
   const pad=s.chip?8:0
   const w=width(text,s)
   if(w+2*pad>max-continuation&&text.length>1&&[...text].length>1){
    for(const c of text)append(c,s)
    return
   }
   let last=line.parts.at(-1)
   if(line.width+w+(last?.style===s?0:2*pad)>max&&line.parts.length){
    newline(continuation)
    last=null
   }
   if(last?.style===s){
    last.text+=text
    last.width+=w
   }else{
    line.parts.push({text,style:s,width:w,x:line.width+pad})
    line.width+=2*pad
   }
   line.width+=w
  }
  for(const {text,style} of runs){
   const tokens=style.mono?/\n|[A-Za-z0-9_]+|[^\S\n]+|./gu:/\n|[^\S\n]+|[“‘（【《]?(?:[A-Za-z0-9_]+|.)[，。！？、；：”’）】》]*/gu
   for(const token of text.match(tokens)||[]){
    if(token==='\n')newline()
    else append(token,style)
   }
  }
  if(line.parts.length||!lines.length)lines.push(line)
  return lines
 }
 function room(h){
  if(y+h>bottom&&page.ops.length)nextPage()
 }
 function rect(x,top,w,h,color,r=0){
  page.ops.push({x,y:top,w,h,color,r})
 }
 function paint(line,x,mid){
  for(const part of line.parts){
   const {style:s,width:w}=part,left=x+part.x
   if(s.chip)rect(left-7,mid-s.size*.66,w+14,s.size*1.32,'chip',8)
   page.ops.push({text:part.text,font:font(s),color:s.color,x:left,y:mid})
   if(s.strike)rect(left,mid,w,2,s.color)
  }
 }
 function advance(h){y+=h;page.bottom=y}
 function paragraph(nodes,x,w,s,marker){
  const runs=rich(nodes,s)
  if(!runs.some(run=>run.text.trim())&&!marker)return
  const h=Math.round(s.size*(s.heading?1.34:1.76))
  const lines=wrap(runs,w)
  if(s.heading){
   if(page.ops.length)y+=20
   room(h*lines.length+100)
  }
  for(const [index,line] of lines.entries()){
   room(h)
   if(s.quote)rect(x-30,y+(index?0:6),5,h-(index?0:6)-(index===lines.length-1?6:0),'quote',2)
   if(!index&&marker)paint(marker.line,marker.x,y+h/2)
   paint(line,x,y+h/2)
   advance(h)
  }
  y+=s.heading?21:marker?7:32
 }
 function snippet(n,x,w){
  const lang=n.querySelector('.readbar span')?.textContent||''
  const pre=n.matches('pre')?n:n.querySelector('pre')
  const runs=rich(pre.childNodes,{...body,mono:true,size:28,color:'code'})
  if(runs.length)runs.at(-1).text=runs.at(-1).text.replace(/\n$/,'')
  // Keep short overflows on one line without shrinking long blocks into fine print.
  const natural=pre.textContent.replace(/\t/g,'    ').split('\n').reduce((max,text)=>Math.max(max,width(text,{mono:true,size:28})),0)
  const fit=Math.floor(28*(w-60)/Math.max(1,natural))
  if(fit>=25&&fit<28)for(const run of runs)run.style.size=fit
  const lines=wrap(runs,w-60,32),h=46,head=lang?77:23
  const label=({__proto__:null,js:'JavaScript',ts:'TypeScript',python:'Python',py:'Python',javascript:'JavaScript',typescript:'TypeScript',json:'JSON',sql:'SQL',html:'HTML',css:'CSS',bash:'Bash'})[lang]||lang
  for(let offset=0;offset<lines.length;){
   room(head+h+26)
   const count=Math.min(lines.length-offset,Math.floor((bottom-y-head-26)/h))
   rect(x,y,w,head+count*h+26,'panel',24)
   if(lang)paint(wrap([{text:String(label).slice(0,32),style:{size:25,medium:true,color:'muted'}}],w-60)[0],x+30,y+41)
   y+=head
   for(const line of lines.slice(offset,offset+count)){
    paint(line,x+30,y+h/2)
    advance(h)
   }
   advance(26)
   offset+=count
  }
  y+=30
 }
 function table(node,x,w){
  const rows=Array.from(node.rows)
  if(!rows.length)return
  const n=rows[0].cells.length
  const limit=Math.max(2,Math.floor(w/125))
  // Repeat the first column to identify rows when the table needs several panels.
  for(let start=1;start<Math.max(n,2);start+=limit-1){
   const ids=[0]
   for(let j=start;j<Math.min(n,start+limit-1);j++)ids.push(j)
   const size=ids.length>4?26:31,h=Math.ceil(size*1.6)
   const weights=ids.map(()=>Math.min(123,w/ids.length))
   const data=rows.map((row,index)=>ids.map((id,col)=>{
    const cell=row.cells[id]
    const runs=rich(cell?.childNodes||[],{...body,size:index?size:size-3,medium:!index,color:index?'body':'secondary'})
    const length=runs.reduce((total,r)=>total+width(r.text.slice(0,45),r.style),0)
    weights[col]=Math.max(weights[col],Math.min(length,410))
    return {runs,align:cell?.style.textAlign}
   }))
   const spare=w-ids.length*108,sum=weights.reduce((a,b)=>a+b)
   const widths=weights.map(v=>108+spare*v/sum)
   const layout=data.map(row=>row.map(({runs,align},col)=>({align,lines:wrap(runs,widths[col]-32)})))
   const height=row=>row.reduce((count,c)=>Math.max(count,c.lines.length),1)
   function draw(row,header,offset,count){
    const rh=count*h+26
    if(header)rect(x,y,w,rh,'head',15)
    let left=x
    for(const [col,cell] of row.entries()){
     const cw=widths[col]
     for(const [k,line] of cell.lines.slice(offset,offset+count).entries()){
      const dx=cell.align==='right'?cw-line.width-16:cell.align==='center'?(cw-line.width)/2:16
      paint(line,left+dx,y+13+h*(k+.5))
     }
     left+=cw
    }
    if(!header)rect(x+12,y+rh-1,w-24,1.5,'rule')
    advance(rh)
   }
   const header=layout[0],headHeight=height(header)*h+26
   room(Math.min(11000,headHeight+(layout[1]?height(layout[1])*h+26:0)))
   for(const [idx,row] of layout.entries()){
    const total=height(row)
    let offset=0
    while(offset<total){
     const rh=(total-offset)*h+26
     if(y+26+h>bottom||(y+rh>bottom&&rh+headHeight<=bottom-160)){
      nextPage()
      if(idx&&headHeight<4000)draw(header,true,0,height(header))
     }
     const count=Math.min(total-offset,Math.floor((bottom-y-26)/h))
     draw(row,!idx,offset,count)
     offset+=count
    }
   }
   y+=30
  }
 }
 function blocks(parent,x,w,style=body,marker=null){
  let inline=[]
  function flush(){
   if(!inline.length&&!marker)return
   paragraph(inline,x,w,style,marker)
   marker=null
   inline=[]
  }
  for(const n of parent.childNodes){
   if(n.nodeType===3&&!n.data.trim()&&!inline.length)continue
   if(n.nodeType!==1||!n.matches('p,h1,h2,h3,h4,h5,h6,ol,ul,blockquote,.gridbox,table,.snippet,pre,hr')){
    inline.push(n)
    continue
   }
   if(inline.length)flush()
   if(n.matches('ol,ul')){
    const items=Array.from(n.children)
    const labels=items.map((_,i)=>n.matches('ol')?((n.start||1)+i)+'.':'•')
    const indent=Math.min(Math.max(0,w-180),Math.max(43,width(labels.at(-1)||'',style)+16))
    items.forEach((li,i)=>blocks(li,x+indent,w-indent,style,{line:wrap([{text:labels[i],style:{...style,medium:true,color:'secondary'}}],indent)[0],x}))
    y+=22
   }else if(n.matches('blockquote')){
    blocks(n,x+(w>300?32:0),w>300?w-32:w,{...style,quote:true,color:'secondary'},marker)
   }else if(n.matches('.gridbox,table')){
    table(n.querySelector('table')||n,x,w)
   }else if(n.matches('.snippet,pre'))snippet(n,x,w)
   else if(n.matches('hr')){room(32);rect(x,y+7,w,2,'rule');advance(32)}
   else{
    const level=Number(n.tagName[1])
    paragraph(n.childNodes,x,w,level?{...style,size:[0,56,50,44,40,38,36][level],color:'ink',heading:true,bold:true}:style,marker)
   }
   marker=null
  }
  flush()
 }
 blocks(root,70,820)
 return pages.filter(p=>p.ops.length)
}
let imagePages=[],cardIndex=0
function renderCard(i){
 const canvas=$('replyCard'),page=imagePages[i]
 if(!canvas||!page)return
 cardIndex=i
 canvas.width=960
 canvas.height=Math.ceil(page.bottom+156)
 const ctx=canvas.getContext('2d'),dark=document.documentElement.dataset.theme==='dark'
 const ink=dark?'#f3f4f6':'#161719',muted=dark?'#9a9da6':'#747881'
 const palette={ink,muted,body:dark?'#dcdee3':'#303238',secondary:dark?'#b3b7c0':'#606570',
  rule:dark?'#34363d':'#e4e6ea',quote:dark?'#525762':'#cbd0d9',head:dark?'#25272c':'#f4f5f7',
  panel:dark?'#22252b':'#f6f7f9',code:dark?'#e0e4ed':'#343c4a',chip:dark?'#2c3037':'#eef0f4',
  blue:dark?'#97bbff':'#2761ad',keyword:dark?'#d5b5f7':'#8052a0',
  string:dark?'#8dd6bd':'#16765c',number:dark?'#ffbf95':'#b2542a'}
 ctx.fillStyle=dark?'#151619':'#ffffff'
 ctx.fillRect(0,0,960,canvas.height)
 ctx.textBaseline='middle'
 ctx.save();ctx.translate(65,53);ctx.scale(.55,.55);ctx.fillStyle='#d84729'
 ctx.fill(new Path2D(monogram.match(/ d="([^"]+)/)[1]))
 ctx.restore()
 ctx.fillStyle=ink;ctx.font='bold 35px '+cardSans;ctx.fillText('Loopline',132,81)
 ctx.fillStyle=muted;ctx.font='25px '+cardSans;ctx.textAlign='right'
 ctx.fillText(new Date().toLocaleDateString(language,{year:'numeric',month:'2-digit',day:'2-digit'}).replaceAll('/','.'),890,81);ctx.textAlign='left'
 for(const op of page.ops){
  ctx.fillStyle=palette[op.color]
  if(op.text!==undefined){
   ctx.font=op.font
   ctx.fillText(op.text,op.x,op.y)
  }else if(op.r&&ctx.roundRect){
   ctx.beginPath()
   ctx.roundRect(op.x,op.y,op.w,op.h,op.r)
   ctx.fill()
  }else ctx.fillRect(op.x,op.y,op.w,op.h)
 }
 ctx.fillStyle=palette.rule;ctx.fillRect(70,canvas.height-105,820,1.5)
 ctx.fillStyle=muted;ctx.font='24px '+cardSans
 ctx.fillText(tr('内容由 AI 生成'),70,canvas.height-55)
 if(imagePages.length>1){
  ctx.textAlign='center'
  ctx.fillText((i+1)+' / '+imagePages.length,480,canvas.height-55)
 }
 ctx.textAlign='right';ctx.fillText('loopline.thelinai.com',890,canvas.height-55)
 $('cardPaging').hidden=imagePages.length===1
 $('cardNumber').textContent=(i+1)+' / '+imagePages.length
 $('prevCard').disabled=!i;$('nextCard').disabled=i===imagePages.length-1
 sheet.querySelector('.sheetBody').scrollTop=0
}
async function shareReply(m,id){
 if(!m?.text?.trim())return notify(tr('暂无可分享的内容'))
 try{
  if(!window.hljs&&/(?:```|~~~)\s*\w/.test(m.text)){
   const before=active
   loadReader('highlight')
   const script=document.querySelector('script[src="highlight.js"]')
   if(script&&!window.hljs)await new Promise(resolve=>{
    script.addEventListener('load',resolve,{once:true})
    script.addEventListener('error',resolve,{once:true})
    setTimeout(resolve,1200)
   })
   if(before!==active||$('replyCard')||!overlay.hidden)return
  }
  imagePages=cardLayout(m)
  if(!imagePages.length)return notify(tr('暂无可分享的内容'))
  push('replyImage',id)
  renderCard(0)
 }catch{if($('replyCard'))closeAll();notify(tr('无法生成图片'))}
}
window.shareIcons=icons=>{
 for(const target of ['wechat','moments','rednote']){
  const slot=sheet.querySelector('.shareMark.'+target)
  if(!slot||!icons[target])continue
  const icon=new Image()
  icon.alt=''
  icon.onload=()=>slot.replaceChildren(icon)
  icon.src='data:image/png;base64,'+icons[target]
 }
}
function shareTargets(){
 Mori.loadShareIcons?.()
 return '<p>'+tr('分享至')+'</p><div class="shareTargets">'+[
  ['save','保存图片','download'],['wechat','微信','share'],['moments','朋友圈','share'],
  ['rednote','小红书','share'],['more','更多','ellipsis']
 ].map(([id,label,mark])=>'<button data-do="exportCard:'+id+'"><span class="shareMark '+id+'">'+svg(mark,22)+'</span>'+tr(label)+'</button>').join('')+'</div>'
}
function exportImage(target){
 const canvas=$('replyCard')
 if(!canvas)return
 try{
  const data=canvas.toDataURL('image/png').split(',')[1]
  if(!data)throw Error()
  Mori.exportCard(data,target)
 }catch{notify(tr('无法生成图片'))}
}
