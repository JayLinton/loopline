// Match the model before its namespace so gateways and fine-tunes keep the right badge.
const modelBrands=[
 ['openai',/^(?:chatgpt|gpt|o[134](?:\b|_)|codex|dall-e|whisper|text-embedding-|sora|openai)/],
 ['claude',/^(?:claude|anthropic)/],['gemini',/^gemini/],['gemma',/^gemma/],
 ['deepseek',/^deepseek/],['qwen',/^(?:qwen|qwq|qvq|通义千问)/],
 ['kimi',/^kimi/],['moonshot',/^moonshot/],['grok',/^(?:grok|x-ai)/],
 ['zhipu',/^(?:chatglm|glm|zhipu|z-ai|智谱)/],['minimax',/^(?:minimax|abab)/],
 ['meta',/^(?:meta-)?llama/],['mistral',/^(?:mistral|mixtral|codestral|pixtral|devstral|ministral|magistral)/],
 ['doubao',/^(?:doubao|bytedance|豆包)/],['hunyuan',/^(?:hunyuan|混元)/],
 ['cohere',/^(?:command-r|command-a|cohere)/],['stepfun',/^step(?:fun|[-.\d])/],
 ['perplexity',/^(?:sonar|perplexity)/],['baichuan',/^baichuan/],['yi',/^yi-/],
 ['nvidia',/^(?:nvidia|nemotron)/],['xiaomimimo',/^(?:xiaomi-)?mimo/]
]
function modelLogo(id,size){
 const parts=id.trim().toLowerCase().split('/').reverse()
 for(const part of parts){
  const key=modelBrands.find(([,pattern])=>pattern.test(part.replace(/^ft:/,'')))?.[0]
  if(key)return `<span class="logo" aria-hidden="true" data-brand="${key}" style="font-size:${size}px">${brands[key]}</span>`
 }
 return `<span class="logo" aria-hidden="true" data-brand="generic" style="font-size:${size}px">${svg('box',size)}</span>`
}
const fullModelName=id=>id?modelProvider(id).label+' · '+modelName(id):tr('未选择')
const usable=id=>!!id&&!modelProvider(id).off&&modelProvider(id).selected.has(+id.split('.')[1])
const baseUrl=s=>s.trim().replace(/\/+$/,'')
const presets=[
 ['DeepSeek','deepseek','https://api.deepseek.com/v1'],
 ['OpenAI','openai','https://api.openai.com/v1'],
 ['Anthropic','claude','https://api.anthropic.com/v1','anthropic'],
 ['Google Gemini','gemini','https://generativelanguage.googleapis.com/v1beta','gemini'],
 ['Qwen','qwen','https://dashscope.aliyuncs.com/compatible-mode/v1'],
 ['Kimi','kimi','https://api.moonshot.cn/v1'],
 ['OpenRouter','openrouter','https://openrouter.ai/api/v1'],
 ['智谱 AI','zhipu','https://open.bigmodel.cn/api/paas/v4'],
 ['阶跃星辰','stepfun','https://api.stepfun.com/v1'],
 ['火山方舟','doubao','https://ark.cn-beijing.volces.com/api/v3'],
 ['xAI','grok','https://api.x.ai/v1'],
 ['Mistral AI','mistral','https://api.mistral.ai/v1'],
 ['MiniMax','minimax','https://api.minimax.cn/v1'],
 ['Xiaomi MiMo','xiaomimimo','https://api.xiaomimimo.com/v1'],
 ['NVIDIA','nvidia','https://integrate.api.nvidia.com/v1'],
 ['Z.ai','zhipu','https://api.z.ai/api/paas/v4'],
 ['Qwen International','qwen','https://dashscope-intl.aliyuncs.com/compatible-mode/v1'],
 ['Moonshot AI','moonshot','https://api.moonshot.ai/v1']
]
const presetPinyin={'火山方舟':'Huoshan Fangzhou','阶跃星辰':'Jieyue Xingchen','智谱 AI':'Zhipu AI'}
const presetKey=([name])=>presetPinyin[name]||name
presets.sort((a,b)=>presetKey(a).localeCompare(presetKey(b),'en',{sensitivity:'base'}))
function providerLogo(url){
 try{
  const host=new URL(url).hostname
  return presets.find(p=>new URL(p[2]).hostname===host)?.[1]||'custom'
 }catch{return 'custom'}
}
function providerBadge(d,size=22){
 const key=!d.iconChoice||d.iconChoice==='auto'?providerLogo(d.endpoint):d.iconChoice
 return Object.hasOwn(brands,key)?`<span class="logo" data-brand="${key}" aria-hidden="true" style="font-size:${size}px">${brands[key]}</span>`:''
}
function providerIconPicker(d){
 const choice=d.iconChoice||'auto'
 const options=[['auto',tr('自动识别')],['none',tr('不显示')]]
 const labels={openai:'OpenAI',qwen:'Qwen',gemini:'Gemini',deepseek:'DeepSeek',kimi:'Kimi',grok:'Grok',claude:'Claude',openrouter:'OpenRouter',zhipu:'GLM',nvidia:'NVIDIA',minimax:'MiniMax',xiaomimimo:'MiMo',stepfun:'StepFun',perplexity:'Perplexity'}
 return group(options.map(([id,label])=>line('chooseIcon:'+id,'',label,'',choice===id?check():'')).join(''))+
  '<div class="brandGrid">'+Object.keys(brands).map(key=>{
   const name=labels[key]||key[0].toUpperCase()+key.slice(1)
   return `<button data-do="chooseIcon:${key}" aria-pressed="${choice===key}">${providerBadge({iconChoice:key},27)}<span>${name}</span></button>`
  }).join('')+'</div>'
}
function presetList(){
 return group(presets.map(([name,key],i)=>`<button class="row" data-do="preset:${i}"><span class="logo" style="font-size:22px">${brands[key]}</span><span class="name">${name}</span>${svg('plus',18)}</button>`).join(''),tr('官方服务商'))
}
function presetDraft(i){
 const [label,,endpoint,protocol='openai']=presets[i]
 return {...newDraft('add'),label,endpoint,protocol}
}
function automaticName(p,k){
 const id=p.models[k]
 if(p.names?.[k])return p.names[k]
 const short=id.split('/').pop()||id
 if(!modelBrands.some(([,pattern])=>pattern.test(short.toLowerCase())))return id
 return short.replace(/^gpt-/i,'GPT-').replace(/^qwen/i,'Qwen').replace(/^deepseek/i,'DeepSeek')
  .replace(/^gemini-/i,'Gemini ').replace(/^claude-/i,'Claude ').replace(/^kimi-/i,'Kimi ')
  .replace(/^(Claude )(opus|sonnet|haiku)-(\d+)-(\d+)\b/i,'$1$2 $3.$4')
  .replace(/[- ](pro|flash|lite|preview|sonnet|haiku|opus|max|plus|mini|nano|turbo|instruct|chat|reasoner)\b/gi,(_,word)=>' '+word[0].toUpperCase()+word.slice(1))
}
const displayName=(p,k)=>p.aliases?.[k]||automaticName(p,k)
const searchable=(p,k)=>[p.models[k],displayName(p,k),automaticName(p,k)].join(' ')
function levelEditor(frame){
 const {draft:d,id:k,custom}=frame
 const {steps,source}=effortInfo(d,k,custom)
 const mode=custom?'manual':'detected'
 const choices=custom?effortOrder:steps
 const items=choices.map(key=>custom?
  `<button data-do="levelChoice:${key}" aria-pressed="${steps.includes(key)}">${levels[key].name}</button>`:
  `<span>${levels[key].name}</span>`).join('')
 return group(`<div class="levelEditor">${segment('levelMode',[['detected',tr('自动识别')],['manual',tr('自定义')]],mode)}
 <div class="levelChoices">${items||tr('不发送思考参数')}</div>
 <div class="levelSource" role="status"><span>${custom?tr('已选档位'):tr('档位来源')}</span><span>${custom?(steps.length||tr('不发送思考参数')):source}</span></div></div>`,tr('思考强度'))
}
function refreshLevels(frame){
 $('levelPanel').innerHTML=levelEditor(frame)
}
function modelDetails(frame){
 const {draft:d,id:k}=frame
 return `<div class="modelIdentity">${modelLogo(d.models[k],38)}<h2>${safe(displayName(d,k))}</h2></div>`+
 group(`<label class="field block"><span>${tr('显示名称')}</span><input id="alias" maxlength="128" value="${safe(displayName(d,k))}" placeholder="${safe(automaticName(d,k))}"></label>`+
 line('resetName','undo-2',tr('恢复自动名称'),'','','link'))+
 '<div id="levelPanel">'+levelEditor(frame)+'</div>'+
 group(`<button class="row" data-do="copyId"><span class="name">${tr('模型 ID')}<small>${safe(d.models[k])}</small></span>${svg('copy',17)}</button>`+
 `<div class="row"><span>${tr('服务商')}</span><span class="value">${safe(d.label)}</span></div><div class="row"><span>${tr('接口协议')}</span><span class="value">${protocols[d.protocol].name}</span></div>`)
}
const matchTerm=(s,q)=>s.toLowerCase().includes(q.trim().toLowerCase())
const ordered=selection=>Array.from(selection).sort((a,b)=>a-b)
function modelRows(q=''){
 const current=active.model?Number(active.model.split('.')[0]):-1
 const indices=Array.from(providers.keys()).filter(i=>i!==current)
 const sections=[current,...indices].map(i=>{
  const p=providers[i]
  if(!p||p.off)return ''
  const rows=ordered(p.selected).filter(k=>matchTerm(p.label+' '+searchable(p,k),q))
  if(!rows.length)return ''
  const open=i===current||!!q.trim()
  return `<section class="family" aria-labelledby="provider-${i}"><h3><button id="provider-${i}" data-do="family:${i}" aria-expanded="${open}" aria-controls="choices-${i}">${logo(i,19)}<span>${safe(p.label)}</span><small>${rows.length}</small>${svg('chevron-down',15)}</button></h3><div id="choices-${i}" ${open?'':'hidden'}>${rows.map(k=>{
   const key=i+'.'+k, selected=key===active.model
   return `<button class="row choice" data-do="pick:${key}" aria-pressed="${selected}" aria-label="${safe(fullModelName(key))}">${modelLogo(p.models[k],18)}<span class="name">${safe(displayName(p,k))}</span>${selected?check():''}</button>`
  }).join('')}</div></section>`
 }).join('')
 if(!providers.some(p=>!p.off))return '<p class="hint">'+tr('还没有启用的模型')+'</p>'
 return sections||'<p class="hint">'+tr('没有匹配的模型')+'</p>'
}
function providersList(){
 return group(providers.map((p,i)=>p.removed?'':`<button class="row" data-do="provider:${i}">${logo(i,23)}<span class="name">${safe(p.label)}</span><span class="value">${p.off?tr('未启用'):p.selected.size+tr(' 个模型')}</span>${next()}</button>`).join(''))+group(line('provider:add','plus',tr('添加服务商'),'','','link'))+presetList()
}
const protocols={
 openai:{name:'OpenAI',url:'https://api.openai.com/v1'},
 anthropic:{name:'Anthropic',url:'https://api.anthropic.com/v1'},
 gemini:{name:'Gemini',url:'https://generativelanguage.googleapis.com/v1beta'}
}
function chooseProtocol(key){
 const d=stack.at(-1).draft
 if(d.protocol===key)return
 cancelFetch(d)
 const old=protocols[d.protocol],next=protocols[key]
 if(!d.label.trim()||d.label===old.name)d.label=next.name
 if(!d.endpoint.trim()||baseUrl(d.endpoint)===old.url)d.endpoint=next.url
 d.protocol=key
 d.token=''
 d.loaded=false
 d.error=''
 d.selected.clear()
 drawSheet()
}
function newDraft(id){
 const p=providers[id]
 return {id,iconChoice:p?.iconChoice||'auto',protocol:p?.protocol||'openai',label:p?.label||'',endpoint:p?.endpoint||'',token:'',
  customEfforts:{...p?.customEfforts},efforts:{...p?.efforts},aliases:{...p?.aliases},names:{...p?.names},models:[...(p?.models||[])],available:p?.available||[],selected:new Set(p?.selected),loaded:!!p,busy:false}
}
function draftSummary(d){
 const preview=ordered(d.selected).map(k=>`<button class="picked row" data-do="detail:${k}">${modelLogo(d.models[k],20)}<span class="name">${safe(displayName(d,k))}</span>${next()}</button>`).join('')
 return group(line('probe','radio',d.probing?tr('测试中…'):tr('测试连接'),d.result||'','','link probe')+line('fetchModels','rotate-cw',d.busy&&!d.probing?tr('正在获取…'):tr('获取模型'),'','','link fetch')+
 (d.loaded?line('editSelection','list-filter',tr('选择模型'),tr('已选 ')+d.selected.size+tr(' 个'))+preview:''),tr('模型'))+(d.error?'<p class="failure" role="alert">'+safe(d.error)+'</p>':'')
}
function providerForm(d){
 const p=providers[d.id]
 return (!p?`<button class="row group presetLink" data-do="presets">${svg('globe',20)}<span class="name">${tr('官方服务商')}</span>${next()}</button>`:'')+'<h3>'+tr('接口协议')+'</h3>'+segment('protocol',Object.entries(protocols).map(([k,v])=>[k,v.name]),d.protocol)+
 group(`<button class="row iconLink" data-do="icons"><span class="name">${tr('服务商图标')}</span><span class="value" id="providerMark">${iconPreview(d)}</span>${next()}</button><label class="field block"><span>${tr('名称')}</span><input id="pname" value="${safe(d.label)}" maxlength="32" placeholder="${tr('自定义服务商')}"></label>
 <label class="field block"><span>${tr('API 地址')}</span><input id="endpoint" autocomplete="off" value="${safe(d.endpoint)}" placeholder="${protocols[d.protocol].url}" inputmode="url"></label>
 <label class="field block"><span>API Key</span><input type="password" id="token" autocomplete="off" spellcheck="false" placeholder="${p&&p.endpoint===baseUrl(d.endpoint)?tr('已保存，留空沿用'):tr('输入密钥')}"></label>`,tr('连接信息'))+
 `<div id="draftSummary">${draftSummary(d)}</div>`+
 (p?group((!p.off?line('disable:'+d.id,'x',tr('停用服务商'),'','','red'):'')+line('remove:'+d.id,'trash-2',tr('删除服务商'),'','','red')):'')
}
function connectionReady(d,probe){
 if(!probe&&!d.label.trim())return notify(tr('请填写服务商名称'))
 if(!probe&&providers.some((p,i)=>!p.removed&&String(i)!==d.id&&p.label.toLowerCase()===d.label.trim().toLowerCase()))return notify(tr('服务商名称已存在，请换一个名称'))
 try{
  const url=new URL(d.endpoint.trim())
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error()
 }catch{return notify(tr('请填写不带密钥或参数的 API 地址'))}
 if(!d.token&&providers[d.id]?.endpoint!==baseUrl(d.endpoint))return notify(providers[d.id]?tr('地址已变更，请重新输入密钥'):tr('请输入 API 密钥'))
 return true
}
function refreshDraft(d){
 $('draftSummary').innerHTML=draftSummary(d)
 const fetch=$('draftSummary').querySelector('.fetch')
 $('draftSummary').querySelector('.probe').disabled=d.busy
 fetch.disabled=d.busy
 fetch.setAttribute('aria-busy',String(d.busy&&!d.probing))
 for(const row of sheet.querySelectorAll('.picked,.presetLink,.iconLink'))row.disabled=d.busy
 sheet.querySelector('[data-do^="saveProvider"]').disabled=d.busy||!d.loaded||!d.selected.size
 const edit=sheet.querySelector('[data-do="editSelection"]')
 if(edit)edit.disabled=d.busy
}
function cancelFetch(d){
 d.result=''
 d.probing=false
 d.call?.cancel()
 d.call=null
 d.busy=false
}
function iconPreview(d){
 return providerBadge(d)||tr(d.iconChoice==='none'?'不显示':'自动识别')
}
function bindDraft(d){
 $('token').value=d.token
 $('pname').oninput=()=>{d.label=$('pname').value}
 $('endpoint').oninput=$('token').oninput=()=>{
  cancelFetch(d)
  d.endpoint=$('endpoint').value
  $('providerMark').innerHTML=iconPreview(d)
  d.token=$('token').value.trim()
  d.loaded=false
  d.error=''
  refreshDraft(d)
 }
 refreshDraft(d)
}
async function fetchModels(d,probe=false){
 if(d.busy||!connectionReady(d,probe))return
 const started=performance.now()
 d.probing=probe
 d.result=''
 document.activeElement.blur()
 d.busy=true
 d.error=''
 refreshDraft(d)
 const call=d.call=request({probe,id:d.id,url:baseUrl(d.endpoint),token:d.token,protocol:d.protocol})
 try{
  const catalog=new Map(JSON.parse(await call.promise).map(m=>[m.id,m]))
  const ids=[...catalog.keys()]
  if(d.call!==call)return
  if(probe){
   d.probing=d.busy=false
   d.call=null
   d.result=tr('已连接 · ')+Math.round(performance.now()-started)+' ms'
   refreshDraft(d)
   return
  }
  if(!ids.length)throw Error(tr('此密钥下没有可用模型'))
  // Keep indices stable for saved chats, even if a provider reorders its catalog.
  const indices=new Map(d.models.map((name,k)=>[name,k]))
  d.available=ids.map(name=>indices.has(name)?indices.get(name):d.models.push(name)-1)
  for(const k of d.available){
   const entry=catalog.get(d.models[k]),name=entry.name
   const steps=reportedEfforts(entry)
   if(steps)d.efforts[k]=steps
   else delete d.efforts[k]
   if(name&&name!==d.models[k])d.names[k]=name.slice(0,128)
   else delete d.names[k]
  }
  d.selected=new Set(d.available.filter(k=>d.selected.has(k)))
  ensureDirectory(d)
  d.busy=false
  d.loaded=true
  d.call=null
  push('selection')
 }catch(e){
  if(d.call!==call)return
  d.busy=false
  d.probing=false
  d.error=localError(e.message)
  refreshDraft(d)
 }
}
function catalogForm(state){
 const d=state.draft
 return `<div class="catalog-tools"><label class="search">${svg('search',17)}<input type="search" id="findModels" aria-label="${tr('搜索可用模型')}" placeholder="${tr('搜索模型')}"></label>
 <div class="selection-count"><span>${safe(d.label.trim()||tr('自定义服务商'))}</span><span aria-live="polite" id="count"></span><button data-do="toggleAll" class="link" id="all"></button></div></div>
 <div id="available" class="group"></div>`
}
function catalogRows(state){
 const {draft:d,checked}=state
 const query=$('findModels').value
 const shown=d.available.filter(k=>matchTerm(searchable(d,k),query))
 state.shown=shown
 $('available').innerHTML=shown.length?shown.map(k=>{
  const on=checked.has(k)
  const name=displayName(d,k)
  return `<div class="available row"><button class="modelInfo" data-do="detail:${k}">${modelLogo(d.models[k],22)}<span class="name">${safe(name)}${name!==d.models[k]?'<small>'+safe(d.models[k])+'</small>':''}</span>${next()}</button><button class="pickToggle" data-do="checkModel:${k}" role="checkbox" aria-label="${safe(name)}" aria-checked="${on}"><span class="circle">${on?svg('check',15):''}</span></button></div>`
 }).join(''):'<p class="hint">'+tr('没有匹配的模型')+'</p>'
 selectionSummary(state)
}
function selectionSummary({shown,checked,draft:d}){
 const all=shown.every(k=>checked.has(k))
 $('count').textContent=tr('已选 ')+checked.size+' / '+d.available.length
 $('all').disabled=!shown.length
 $('all').textContent=all&&shown.length?tr('取消全选'):tr('全选')
 $('all').setAttribute('aria-label',$('findModels').value?tr('对搜索结果')+$('all').textContent:$('all').textContent)
 $('confirmSelection').textContent=tr('确认选择（')+checked.size+tr('）')
 $('confirmSelection').disabled=!checked.size
}
function updateSelection(state,k){
 const {checked,shown}=state
 const targets=k===undefined?shown:[Number(k)]
 const remove=targets.every(v=>checked.has(v))
 for(const key of targets)remove?checked.delete(key):checked.add(key)
 if(k===undefined)return catalogRows(state)
 const row=$('available').querySelector('[data-do="checkModel:'+k+'"]')
 row.setAttribute('aria-checked',String(!remove))
 row.querySelector('.circle').innerHTML=remove?'':svg('check',15)
 selectionSummary(state)
}
function commitProvider(index,p,change,reset=false){
 if(job)return notify(tr('请先停止正在生成的回复'))
 const old=providers[index],last=preferred,models=chats.map(c=>c.model)
 providers[index]=p
 const first=providers.findIndex(v=>!v.off)
 const valid=id=>usable(id)&&!(reset&&id.split('.')[0]===String(index))
 if(!valid(preferred))preferred=first<0?'':first+'.'+[...providers[first].selected][0]
 for(const c of chats)if(!valid(c.model))c.model=c.messages.length?'':preferred
 if(!persist(change)){
  if(old)providers[index]=old
  else providers.pop()
  preferred=last
  chats.forEach((c,i)=>c.model=models[i])
  return
 }
 renderBar();renderThread();composer()
 if(stack.length===1 || stack.at(-1).name==='remove')closeAll()
 else back()
 return true
}
function saveProvider(d){
 if(!connectionReady(d)||d.busy||!d.loaded||!d.selected.size)return
 const url=baseUrl(d.endpoint),i=d.id==='add'?providers.length:+d.id
 const p={label:d.label.trim(),endpoint:url,protocol:d.protocol,iconChoice:d.iconChoice,customEfforts:d.customEfforts,efforts:d.efforts,aliases:d.aliases,names:d.names,models:d.models,available:d.available,selected:new Set(ordered(d.selected)),off:false}
 const change=d.token?{id:String(i),url,token:d.token}:null
 if(commitProvider(i,p,change,providers[i]?.endpoint!==url||(providers[i]?.protocol||'openai')!==d.protocol))notify(tr('已保存 ')+p.selected.size+tr(' 个模型'))
}
function disableProvider(id,remove=false){
 const p={...providers[id],off:true}
 if(remove)Object.assign(p,{removed:true,endpoint:'',available:[],selected:new Set(),label:p.label+tr('（已删除）')})
 if(commitProvider(+id,p,remove?{id,remove:true}:null))notify(remove?tr('已删除服务商和密钥'):tr('已停用'))
}
