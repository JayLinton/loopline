function bindGallery(start){
 const viewer=$('viewer'), label=viewer.querySelector('output')
 const photos=active.messages.filter(m=>m.pic)
 let i=photos.indexOf(active.messages[start]),scale=1,x=0,y=0,base,lastTap=0,axis='',multi=false
 const points=new Map()
 function clamp(v,r){return Math.max(-r,Math.min(r,v))}
 function paint(smooth=false){
  const w=viewer.clientWidth
  for(const img of viewer.querySelectorAll('img')){
   const d=+img.dataset.index-i
   img.style.transition=smooth?'transform .22s cubic-bezier(.15,.8,.2,1)':'none'
   img.style.visibility=d&&scale>1?"hidden":"visible"
   if(!d&&scale>1){
    x=clamp(x,Math.max(0,(img.offsetWidth*scale-w)/2))
    y=clamp(y,Math.max(0,(img.offsetHeight*scale-viewer.clientHeight)/2))
   }
   img.style.transform='translate3d('+(d*(w+12)+(d&&scale>1?0:x))+'px,'+(d?0:y)+'px,0) scale('+(d?1:scale)+')'
  }
  sheet.style.backgroundColor='rgba(10,10,12,'+(scale>1?1:1-Math.min(.8,Math.abs(y)/viewer.clientHeight))+')'
 }
 function load(){
  for(const img of viewer.querySelectorAll('img'))if(Math.abs(+img.dataset.index-i)>1)img.remove()
  for(let n=Math.max(0,i-1);n<=Math.min(i+1,photos.length-1);n++){
   if(viewer.querySelector('[data-index="'+n+'"]'))continue
   const img=new Image()
   img.src=photos[n].pic;img.dataset.index=n;img.draggable=false;img.alt=tr('照片预览')
   viewer.append(img)
  }
  label.textContent=photos.length>1?(i+1)+' / '+photos.length:''
  stack.at(-1).id=String(active.messages.indexOf(photos[i]))
 }
 function position(){
  const [a,b=a]=points.values()
  return {x:(a.clientX+b.clientX-viewer.clientWidth)/2,y:(a.clientY+b.clientY-viewer.clientHeight)/2,d:Math.max(1,Math.hypot(b.clientX-a.clientX,b.clientY-a.clientY))}
 }
 function reset(){base={p:position(),x,y,scale};axis=''}
 viewer.onpointerdown=e=>{
  e.stopPropagation();viewer.setPointerCapture(e.pointerId);points.set(e.pointerId,e)
  if(points.size===1)multi=false
  else multi=true
  reset()
 }
 viewer.onpointermove=e=>{
  if(!points.has(e.pointerId))return
  points.set(e.pointerId,e)
  const p=position(),dx=p.x-base.p.x,dy=p.y-base.p.y
  if(points.size>1){
   scale=Math.min(6,Math.max(1,base.scale*p.d/base.p.d))
   x=p.x-(base.p.x-base.x)*scale/base.scale
   y=p.y-(base.p.y-base.y)*scale/base.scale
  }else if(scale>1){x=base.x+dx;y=base.y+dy}
  else{
   if(!axis&&Math.hypot(dx,dy)>6)axis=Math.abs(dx)>Math.abs(dy)?'x':'y'
   if(axis==='x')x=dx*((!i&&dx>0||i===photos.length-1&&dx<0)?.25:1)
   if(axis==='y')y=Math.max(0,dy)
  }
  paint()
 }
 viewer.onpointercancel=viewer.onpointerup=e=>{
  if(!points.delete(e.pointerId))return
  if(points.size)return reset()
  if(!multi&&e.type==='pointerup'){
   if(scale===1&&y>80)return back()
   if(scale===1&&Math.abs(x)>Math.min(72,viewer.clientWidth*.18)){
    const next=i-Math.sign(x)
    if(photos[next]){i=next;load()}
   }else if(!axis&&Math.hypot(x-base.x,y-base.y)<6){
    if(e.timeStamp-lastTap<305&&lastTap){
     scale=scale>1?1:2.5;x=-base.p.x*(scale-1);y=-base.p.y*(scale-1);lastTap=0
    }else lastTap=e.timeStamp
   }
  }
  if(scale===1)x=y=0
  paint(true)
 }
 load();paint()
 let closing=false
 function travel(reverse){
  const thumb=document.querySelector('[data-do="zoom:'+active.messages.indexOf(photos[i])+'"] img')
  const img=viewer.querySelector('[data-index="'+i+'"]')
  if(!thumb||!img||!motionAllowed())return false
  const src=thumb.getBoundingClientRect(),dst=img.getBoundingClientRect()
  if(!src.width||!dst.width||!dst.height)return false
  const outside=src.bottom<0||src.top>innerHeight
  const tx=src.left+src.width/2-dst.left-dst.width/2,ty=src.top+src.height/2-dst.top-dst.height/2
  const frames=[outside?{opacity:0}:{transform:'translate('+tx+'px,'+ty+'px) scale('+src.width/dst.width+','+src.height/dst.height+') '+img.style.transform,borderRadius:'16px'}, {transform:img.style.transform,borderRadius:'0px',opacity:1}]
  const options={duration:reverse?210:275,easing:'cubic-bezier(.18,.77,.19,1)'}
  const animation=img.animate(reverse?frames.reverse():frames,options)
  const bg=[{backgroundColor:'transparent'},{backgroundColor:sheet.style.backgroundColor}]
  sheet.animate(reverse?bg.reverse():bg,options)
  if(reverse){
   closing=true
   animation.finished.catch(()=>{}).finally(()=>{if(viewer.isConnected)leaveSheet()})
  }
  return true
 }
 viewer.returnToThumb=()=>closing||travel(true)
 const first=viewer.querySelector('[data-index="'+i+'"]')
 const reveal=()=>{if(viewer.isConnected&&!closing&&!points.size)travel(false)}
 if(first.complete)reveal()
 else first.onload=reveal
}
let railItems=[],railFrame=0,railTimeout
// Compress long threads visually while keeping every question selectable.
function railPosition(index){
 const last=railItems.length-1,steps=Math.min(23,last)
 return Math.round(index*steps/last)*100/steps+'%'
}
function buildRail(){
 const rail=$('rail')
 railItems=Array.from($('thread').querySelectorAll('article.me'))
 rail.classList.remove('hold','moving')
 rail.hidden=railItems.length<3
 $('thread').classList.toggle('hasRail',!rail.hidden)
 if(rail.hidden)return
 rail.innerHTML='<div class="marks"></div><output hidden></output>'
 const ticks=rail.querySelector('.marks'),preview=rail.querySelector('output')
 const n=Math.min(24,railItems.length)
 if(followingLatest)ticks.style.setProperty('--pos','100%')
 rail.style.setProperty('--length',Math.min(184,Math.max(48,(n-1)*13))+'px')
 ticks.innerHTML=Array.from({length:n},(_,i)=>'<i style="top:'+i*100/(n-1)+'%"></i>').join('')
 rail.setAttribute('role','slider');rail.setAttribute('aria-label',tr('对话导航'));rail.tabIndex=0
 rail.setAttribute('aria-valuemin','1');rail.setAttribute('aria-valuemax',railItems.length)
 let chosen=0
 function jumpTo(k){
  railItems[k]?.scrollIntoView({block:'start',behavior:'instant'})
  followingLatest=bottomGap()<4
  refreshRail()
 }
 function locate(e){
  const r=ticks.getBoundingClientRect()
  const t=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))
  chosen=Math.round(t*(railItems.length-1))
  const m=active.messages[+railItems[chosen].dataset.msg]
  preview.textContent=(chosen+1)+'  '+(m.text||m.file?.name||tr('图片')).slice(0,80)
  const pos=railPosition(chosen)
  preview.style.top=pos;preview.hidden=false
  ticks.style.setProperty('--pos',pos)
  rail.setAttribute('aria-valuenow',chosen+1)
 }
 rail.onpointerdown=e=>{e.stopPropagation();rail.setPointerCapture(e.pointerId);rail.classList.add('hold');locate(e)}
 rail.onpointermove=e=>{if(rail.hasPointerCapture(e.pointerId))locate(e)}
 rail.onpointercancel=rail.onpointerup=e=>{
  if(!rail.hasPointerCapture(e.pointerId))return
  preview.hidden=true;rail.classList.remove('hold')
  if(e.type==='pointerup')jumpTo(chosen)
  refreshRail()
 }
 rail.onkeydown=e=>{if(/^Arrow(Down|Up)$/.test(e.key)){e.preventDefault();jumpTo(+rail.getAttribute('aria-valuenow')-(e.key==='ArrowUp'?2:0))}}
}
function refreshRail(){
 const rail=$('rail')
 if(!rail||rail.hidden||railFrame||rail.classList.contains('hold'))return
 railFrame=requestAnimationFrame(()=>{
  railFrame=0
  if(rail.hidden||rail.classList.contains('hold'))return
  let l=0,r=railItems.length
  const line=safeTop+65+Math.max(0,visibleHeight()-safeTop-65-document.querySelector('footer').offsetHeight)*.24
  while(l<r){const k=(l+r)>>1;if(railItems[k].getBoundingClientRect().top<line)l=k+1;else r=k}
  const at=bottomGap()<=5?railItems.length-1:Math.max(0,l-1)
  rail.firstChild.style.setProperty('--pos',railPosition(at))
  rail.setAttribute('aria-valuenow',at+1);rail.classList.add('moving')
  clearTimeout(railTimeout);railTimeout=setTimeout(()=>rail.classList.remove('moving'),1050)
 })
}
function reportedSearch(entry){
 const c=entry.capabilities
 for(const v of [entry.supports_web_search,entry.web_search,entry.webSearch,c?.web_search,c?.webSearch,c?.google_search,c?.web_search?.supported]){
  if(typeof v==='boolean')return v
 }
 for(const list of [entry.tools,c?.tools,c,entry.supported_parameters]){
  if(Array.isArray(list)&&list.some(v=>/^(web_search|web_search_preview|google_search|googleSearch|web_search_options)$/.test(v?.type??v)))return true
 }
}
function canSearch(id){
 if(!id)return false
 const p=modelProvider(id),k=id.split('.')[1]
 if(!p)return false
 const manual=p.customSearch?.[k], reported=p.search?.[k]
 if(typeof manual==='boolean')return manual
 if(typeof reported==='boolean')return reported
 const model=p.models[k].toLowerCase().split('/').pop()
 if(/embed|audio|image|tts|realtime|transcri|rerank|moderation|codex-mini/.test(model))return false
 if(p.protocol==='gemini')return /^gemini-(2|3|4)/.test(model)
 if(p.protocol==='anthropic')return /^claude-(3-5|3-7|[456]|(sonnet|haiku|opus)-[456])/.test(model)
 return !!p.responses&&/^(gpt-(4o|4\.1|[56])|o[34])/.test(model)
}
function searchToggle(){
 const available=canSearch(active.model)
 const row=toggle('web','globe',tr('联网搜索'),available&&active.web)
 return available?row:row.replace('<button ','<button disabled aria-disabled="true" ')
}
