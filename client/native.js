let serial=0
const calls=new Map()
function request(args,onChunk){
 const id=++serial
 const promise=new Promise((resolve,reject)=>{
  calls.set(id,{resolve,reject,onChunk})
  Mori.request(id,JSON.stringify(args),!!args.background)
 })
 return {promise,cancel(){
  if(!calls.has(id))return
  calls.get(id).reject(Error(tr('已停止')))
  calls.delete(id)
  Mori.cancel(id)
 }}
}
window.moriReceive=(id,type,value)=>{
 const call=calls.get(id)
 if(!call)return
 if(type==='delta'||type==='reason')return call.onChunk?.(value,type)
 calls.delete(id)
 if(type==='error')call.reject(Error(value))
 else call.resolve(value)
}
function dayGroup(when){
 const now=new Date()
 now.setHours(0,0,0,0)
 const days=Math.ceil((now-when)/86400000)
 return days<=0?tr('今天'):days===1?tr('昨天'):days<7?tr('过去 7 天'):tr('更早')
}
let timer,draftTimer,background=false,startup='last',looseStars=[]
function persist(change=null){
 if(syncBusy)return false
 if(syncAutomatic)Mori.interruptIdleSync()
 clearTimeout(timer)
 clearTimeout(draftTimer)
 timer=draftTimer=null
 const state={providers:providers.map(p=>({...p,selected:[...p.selected]})),chats,uid,preferred,active:active.id,trash,retention,activity,looseStars,
  startup,compression,sharing,showTokens,folded:[...folded],perModel,haptics,levels:[...byModel],language:languageMode,theme,font,showTools,enterSend,background}
 if(Mori.save(JSON.stringify(state),change?JSON.stringify(change):''))return true
 notify(tr('本地保存失败，请检查存储空间'))
 return false
}
function scheduleSave(){
 clearTimeout(draftTimer)
 clearTimeout(timer)
 timer=setTimeout(()=>persist(),370)
}
function scheduleDraft(c){
 if(timer||job)return scheduleSave()
 clearTimeout(draftTimer)
 draftTimer=setTimeout(()=>{
  draftTimer=null
  if(!Mori.saveDraft(c.id,c.draft))persist()
 },370)
}
function prepareThread(c){
 const n=c.messages
 function normalize(){
  markOrigins(c)
  for(const m of c.messages)if(m.role==='ai'&&(m.inFlight||!m.text)&&!m.error){delete m.inFlight;m.error=tr('上次生成中断')}
 }
 if(!Number.isSafeInteger(n))return normalize()
 if(!n){c.messages=[];return}
 Object.defineProperty(c,'messages',{enumerable:true,configurable:true,get(){
  const raw=Mori.thread(c.id)
  if(!raw){notify(tr('读取对话失败'));throw Error('Thread unavailable')}
  const messages=JSON.parse(raw)
  if(messages.length!==n)throw Error('Thread length mismatch')
  delete c.toJSON
  Object.defineProperty(c,'messages',{value:messages,writable:true,configurable:true,enumerable:true})
  normalize()
  return messages
 }})
 Object.defineProperty(c,'toJSON',{configurable:true,value(){
  const header={}
  for(const key of Object.keys(c))header[key]=key==='messages'?n:c[key]
  return header
 }})
}
function messageCount(c){return c.toJSON?c.toJSON().messages:c.messages.length}
function restore(){
 const raw=Mori.load()
 if(!raw)return
 const s=JSON.parse(raw)
 providers.length=0
 byModel.clear()
 languageMode=['en','zh-CN'].includes(s.language)?s.language:'auto'
 language=resolveLanguage()
 sharing=Object.hasOwn(sharingLabels,s.sharing)?s.sharing:'always'
 showTokens=s.showTokens!==false
 folded=new Set(s.folded||[])
 perModel=s.perModel||{}
 haptics=s.haptics!==false
 background=s.background===true
 compression=['off','recent'].includes(s.compression)?s.compression:'extract'
 startup=s.startup==='welcome'?'welcome':'last'
 for(const p of s.providers){
  if(p.protocol==='responses'){p.protocol='openai';p.responses=true}
  for(const map of [p.efforts,p.customEfforts]){
   for(const [k,steps] of Object.entries(map||{})){
    if(!steps.includes('auto'))continue
    if(steps.length===1&&map===p.efforts)delete map[k]
    else map[k]=steps.filter(step=>step!=='auto')
   }
  }
  providers.push({...p,selected:new Set(p.selected)})
 }
 for(const [k,v] of s.levels)if(v!=='auto')byModel.set(k,v)
 ;({chats,uid,preferred,theme,font,showTools,enterSend}=s)
 active=chats.find(c=>c.id===s.active)||chats[0]
 trash=s.trash||[]
 looseStars=s.looseStars||[]
 for(const c of [...chats,...trash]){
  c.web??=true
  prepareThread(c)
 }
 retention=s.retention??30
 activity=s.activity||{}
 pruneTrash()
 if(launchComplete)loadSavedDirectory()

}
window.moriBack=()=>{
 if($('providerConfirm')?.open){$('providerConfirm').close();return true}
 if($('discardConfirm')?.open){$('discardConfirm').close();return true}
 if($('shareConfirm')){$('shareConfirm').close();return true}
 if(selectionRoot){clearSelection();return true}
 if(!overlay.hidden)back()
 else if(batch)endBatch()
 else if(app.classList.contains('searching'))setChatSearch(false)
 else if(isSideOpen())sidebar(false)
 else if(editing)cancelEdit()
 else return false
 return true
}
function stop(){
 if(!job)return
 const current=job
 job=null
 current.call.cancel()
 splitThinking(current.msg)
 delete current.msg.inFlight
 if(current.msg.text||!undoRetry(current))current.msg.error=tr('已停止生成')
 if(current.chat===active){renderThread();composer()}
 persist()
}
function nativeBody(protocol,model,history,effort,reported){
 const google=protocol==='gemini'
 const messages=history.map(m=>{
  const parts=[]
  if(m.file){
   const {mime,data,name}=m.file
   if(google)parts.push({inlineData:{mimeType:mime==='application/pdf'?mime:'text/plain',data}})
   else parts.push({type:'document',title:name,source:mime==='application/pdf'?
    {type:'base64',media_type:mime,data}:{type:'text',media_type:'text/plain',data:decodeText(atob(data))}})
  }
  if(m.pic){
   const data=m.pic.slice(m.pic.indexOf(',')+1)
   const mimeType=m.pic.slice(5,m.pic.indexOf(';'))
   parts.push(google?{inlineData:{mimeType,data}}:{type:'image',source:{type:'base64',media_type:mimeType,data}})
  }
  if(m.text)parts.push(google?{text:m.text}:{type:'text',text:m.text})
  if(google)return {role:m.role==='me'?'user':'model',parts}
  return {role:m.role==='me'?'user':'assistant',content:parts}
 })
 const budget={low:1024,medium:4096,high:8192}
 if(google){
  const body={contents:messages}
  if(reported?.length===0)return body
  const thinkingConfig={includeThoughts:effort!=='off'}
  if(reported&&!/^gemini-2\.5/.test(model)){
   if(effort!=='auto')thinkingConfig.thinkingLevel=effort==='off'?'MINIMAL':effort.toUpperCase()
  }else if(/^gemini-(?:3|4|helium)/.test(model)){
   if(effort!=='auto'){
    const minimal=/^gemini-(?:3(?:\.[156])?-flash|helium)/.test(model)
    thinkingConfig.thinkingLevel=effort==='off'?(minimal?'MINIMAL':'LOW'):
     effort==='medium'&&model.startsWith('gemini-3-pro')?'HIGH':effort.toUpperCase()
   }
  }else if(/^gemini-2\.5/.test(model)){
   if(effort!=='auto')thinkingConfig.thinkingBudget=budget[effort]??(model.includes('pro')?128:0)
  }else return body
  body.generationConfig={thinkingConfig}
  return body
 }
 const body={model,messages,stream:true,max_tokens:8192}
 const alwaysThinks=/^claude-(?:(?:fable|mythos)-|(?:opus|sonnet)-5-[56])/.test(model)
 if(reported?.length===0)return body
 if(reported&&effort==='off')body.thinking={type:'disabled'}
 else if(reported&&effort==='auto')body.thinking={type:'adaptive',display:'summarized'}
 else if(reported){
  body.thinking={type:'adaptive',display:'summarized'}
  body.output_config={effort}
 }else if(effort==='off'&&alwaysThinks){
  body.thinking={type:'adaptive',display:'omitted'}
  body.output_config={effort:'low'}
 }else if(effort==='off')body.thinking={type:'disabled'}
 else if(alwaysThinks||/^claude-(opus|sonnet|haiku)-(4-[6-9]|[5-9])/.test(model)){
  body.thinking={type:'adaptive',display:'summarized'}
  if(effort!=='auto')body.output_config={effort}
 }else if(budget[effort]){
  body.thinking={type:'enabled',budget_tokens:budget[effort]}
  body.max_tokens+=budget[effort]
 }
 return body
}
function fileData(f){return 'data:'+f.mime+';base64,'+f.data}
function explicitWebQuery(text){
 const q=text.trim()
 if(/(?:不(?:要|必|用|需(?:要)?)?|别|禁止|无需|不要再|请勿)\s*(?:使用)?(?:联网|上网|在线|搜索|查网)|\b(?:do not|don't|never|without|no)\b.{0,25}\b(?:search|browse|web|online)/i.test(q))return false
 const start=q.slice(0,120).replace(/\s/g,'').replace(/^(?:麻烦|请你?|帮我|给我|能不能|能否|可以|现在|试试|用一下|使用|开启)+/,'')
 return /^(?:联网|上网|在线|网上|网络|网页|在网上)(?:帮我|一下|进行|去|帮忙|为我|给我|并)*(?:搜|查|检索|核实|确认|找|看|访问|浏览)/.test(start)||
  /^(?:(?:please|can you|could you)\s+)*(?:(?:search|browse|check)\s+(?:the\s+)?(?:web|internet|net)\b|(?:search|look up|check)\b.{0,100}\bonline\b)/i.test(q)
}
function responsesBody(model,history,effort,web){
 const input=history.map(m=>{
  if(m.role==='ai')return {role:'assistant',content:m.text}
  const content=[]
  if(m.file)content.push({type:'input_file',filename:m.file.name,file_data:fileData(m.file)})
  if(m.pic)content.push({type:'input_image',image_url:m.pic})
  if(m.text)content.push({type:'input_text',text:m.text})
  return {role:'user',content}
 })
 const body={model,input,stream:true,store:false}
 if(web){
  body.tools=[{type:'web_search'}]
  const last=history.at(-1)
  if(last?.role==='me'&&explicitWebQuery(last.text||''))body.tool_choice='required'
 }
 if(effort!=='auto')body.reasoning=effort==='off'?{effort:'none'}:{effort,summary:'auto'}
 return body
}
function chatBody(protocol,model,history,effort,reported){
 if(protocol!=='openai')return nativeBody(protocol,model,history,effort,reported)
 const messages=history.map(m=>({
  role:m.role==='me'?'user':'assistant',
  content:m.pic||m.file?[...(m.file?[{type:'file',file:{filename:m.file.name,file_data:fileData(m.file)}}]:[]),...(m.text?[{type:'text',text:m.text}]:[]),...(m.pic?[{type:'image_url',image_url:{url:m.pic}}]:[])]:m.text
 }))
 const body={model,messages,stream:true}
 if(effort!=='auto')body.reasoning_effort=effort==='off'?'none':effort
 return body
}
async function stream(index=-1,prompt=null,decision='',continuing=false){
 if(syncBusy)return
 if(syncAutomatic)yieldIdleSync()
 if(!usable(active.model))return push('models')
 if(job)return notify(tr('请先停止正在生成的回复'))
 let chat=active
 const id=chat.model, effort=currentLevel(),p=modelProvider(id)
 const edit=prompt&&editing?.chat===chat?editing:null
 const end=edit?edit.index:chat.messages.length
 const at=index<0?end+1:index
 const protocol=p.protocol||'openai',model=modelId(id)
 const k=id.split('.')[1]
 const explicit=p.customEfforts?.[k]??p.efforts?.[k]??(modelSteps().length?undefined:[])
 if(index>=0&&at<=(chat.start||0))return notify(tr('请先恢复全部上下文'))
 const origin=originFor(id),isolate=decision==='isolate'||sharing==='isolate'
 const reusedOrigin=edit?chat.messages[edit.index]?.origin:origin
 const view=prompt?{...chat,start:Math.min(chat.start||0,end),messages:[...chat.messages.slice(0,end),prompt]}:chat
 const retryForeign=!prompt&&view.messages[at-1]?.origin!==origin
 if(isolate&&(retryForeign||reusedOrigin!==origin))return notify(tr('跨服务商隔离中，请重新输入问题'))
 const partial=continuing?view.messages[at]:null
 if(partial&&partial.origin!==origin&&isolate)return notify(tr('跨服务商隔离中，请重新输入问题'))
 const history=outbound(view,at,isolate).slice()
 if(!history.length)return notify(tr('请先恢复全部上下文'))
 if(partial)history.push({role:'ai',origin:partial.origin,text:partial.text},{role:'me',origin,text:tr('从上次中断处继续回答，不要重复已有内容。')})
 if(sharing==='ask'&&!decision&&(reusedOrigin!==origin||history.some(m=>m.foreign||m.origin!==origin))){
  const resume=value=>{if(chat===active&&id===chat.model&&origin===originFor(id)&&(!prompt||edit===editing))stream(index,prompt,value,continuing)}
  return confirmHistory(p,()=>resume('always'),retryForeign||reusedOrigin!==origin?null:()=>resume('isolate'))
 }
 const web=!!chat.web&&canSearch(id),files=history.filter(m=>m.file)
 const manual=p.customMedia?.[k]?.input
 if(files.length&&manual&&!manual.includes('document'))return notify(tr('模型详情中已关闭文档输入'))
 if(files.reduce((total,m)=>total+m.file.size,0)>32*1024**2)return notify(tr('上下文文件超过 33.55 MB，请缩短上下文'))
 const official=/^https:\/\/api\.openai\.com(?:\/|$)/i.test(p.endpoint)
 const responses=protocol==='openai'&&(p.responses===true||web||official&&files.length>0)
 const body=responses?responsesBody(model,history,effort,web):chatBody(protocol,model,history,effort,explicit)
 if(web&&protocol==='gemini')body.tools=[{google_search:{}}]
 if(web&&protocol==='anthropic')body.tools=[{type:'web_search_20250305',name:'web_search',max_uses:5}]
 if(!responses&&protocol==='openai'&&/^https:\/\/(api\.openai\.com|api\.deepseek\.com|openrouter\.ai)\//i.test(p.endpoint+'/'))body.stream_options={include_usage:true}
 if(edit){
  chat=active=forkChat(end)
  editing=null
  renderBar()
 }
 if(prompt)appendInput(prompt)
 const msg={role:'ai',model:id,origin,web,inFlight:true,text:partial?.text||'',reason:'',effort,saved:!!chat.messages[at]?.saved}
 const previous=chat.messages[at]
 if(previous){
  msg.alternatives=versionsOf(previous)
  msg.version=msg.alternatives.length
 }
 chat.messages[at]=msg
 const current=job={msg,chat,previous,index:at}
 composer();renderThread(index<0);persist()
 let pending=false,lastPaint=0,lastWrite=performance.now()
 const call=current.call=request({background,url:p.endpoint,id:id.split('.')[0],protocol,model,responses,files:!!files.length,body},(delta,type)=>{
  if(type==='reason')msg.reason+=delta
  else msg.text+=delta
  if(performance.now()-lastWrite>4000){lastWrite=performance.now();persist()}
  if(pending||active!==chat)return
  pending=true
  const paint=()=>{
   lastPaint=performance.now()
   pending=false
   if(job!==current||active!==chat)return
   const follow=followingLatest&&bottomGap()<4
   const el=$('thread').querySelector('[data-msg="'+at+'"] .reply')
   if(el){
    const body=el.querySelector('.answer')
    if(body&&body.dataset.streaming&&msg.text.startsWith(body._raw)&&!msg.reason&&!msg.text.includes('<think>')){
     body.append(document.createTextNode(msg.text.slice(body._raw.length)))
     body._raw=msg.text
    }else{
     el.innerHTML=replyBody(msg,at)
     if(msg.text.length>2800&&!msg.reason&&!msg.text.includes('<think>')){
      const node=el.querySelector('.answer')
      node._raw=msg.text;node.dataset.streaming='1'
     }
    }
   }
   if(follow)toBottom()
  }
  const wait=Math.min(140,32+msg.text.length/180)-(performance.now()-lastPaint)
  if(wait>0)setTimeout(()=>requestAnimationFrame(paint),wait)
  else requestAnimationFrame(paint)
 })
 try{
  const counts=await call.promise
  const meta=JSON.parse(counts||'{}')
  if(meta.sources?.length)msg.sources=meta.sources
  splitThinking(msg)
  if(msg.text)recordUsage(protocol,counts,history,msg)
  if((!msg.text||partial&&msg.text===partial.text)&&!msg.error)msg.error=tr('没有收到文本回复')
 }catch(e){if(job===current){splitThinking(msg);msg.error=e.message}}
 if(job!==current)return
 delete msg.inFlight
 if(msg.error&&!msg.text&&undoRetry(current))notify(localError(msg.error))
 const follow=followingLatest&&bottomGap()<4
 job=null
 if(active===chat){renderThread(follow);composer()}
 renderList();persist();queueSync()
 if(stack.at(-1)?.name==='stats')drawSheet()
}
