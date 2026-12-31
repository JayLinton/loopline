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
function presetList(){
 return group(presets.map(([name,key],i)=>`<button class="row" data-do="preset:${i}"><span class="logo" style="font-size:22px">${brands[key]}</span><span class="name">${name}</span>${svg('plus',18)}</button>`).join(''),tr('官方服务商'))
}
function presetDraft(i){
 const [label,,endpoint,protocol='openai']=presets[i]
 return {...newDraft('add'),label,endpoint,protocol}
}
function automaticName(p,k){
 const id=p.models[k]
 const short=id.split('/').pop()||id
 if(p.names?.[k]&&p.names[k].toLowerCase()!==short.toLowerCase())return p.names[k]
 const known=directoryNames.get(id.trim().toLowerCase())||directoryNames.get(short.toLowerCase())
 if(known)return known
 if(!modelBrands.some(([,pattern])=>pattern.test(short.toLowerCase())))return id
 return short.replace(/^gpt-/i,'GPT-').replace(/^(GPT-\d+(?:\.\d+)?)-sol\b/i,'$1 Sol').replace(/^qwen/i,'Qwen').replace(/^deepseek/i,'DeepSeek')
  .replace(/^gemini-/i,'Gemini ').replace(/^claude-/i,'Claude ').replace(/^kimi-/i,'Kimi ')
  .replace(/^(Claude )(opus|sonnet|haiku)-(\d+)-(\d+)\b/i,'$1$2 $3.$4')
  .replace(/[- ](pro|flash|lite|preview|sonnet|haiku|opus|max|plus|mini|nano|turbo|instruct|chat|reasoner)\b/gi,(_,word)=>' '+word[0].toUpperCase()+word.slice(1))
}
const displayName=(p,k)=>p.aliases?.[k]||automaticName(p,k)
const searchable=(p,k)=>[p.models[k],displayName(p,k),automaticName(p,k)].join(' ')
const mediaNames={text:'文本',image:'图像',audio:'音频',video:'视频',document:'文档','3d':'3D',embedding:'向量',score:'评分'}
function reportedMedia(m){
 const result={}
 for(const kind of ['input','output']){
  const key=kind+'_modalities'
  const values=m.modalities?.[kind]??m[key]??m.architecture?.[key]??m.capabilities?.[key]??m.capabilities?.modalities?.[kind]
  if(!Array.isArray(values))continue
  const modes=values.map(x=>String(x).toLowerCase()).map(x=>x==='pdf'?'document':x)
  const supported=Object.keys(mediaNames).filter(k=>modes.includes(k))
  if(supported.length)result[kind]=supported
 }
 return result
}
function mediaInfo(frame,kind){
 const {draft:d,id:k,media}=frame
 if(media?.[kind])return [media[kind],tr('自定义')]
 if(d.media[k]?.[kind])return [d.media[k][kind],tr('服务商')]
 const id=d.models[k].trim().toLowerCase()
 const match=mediaDirectory.get(id)?.[kind]??mediaDirectory.get(id.split('/').pop())?.[kind]
 return match?[match,tr('在线目录')]:[[],tr(directoryPending?'查询中…':'未知')]
}
const modelFields={input:'输入',output:'输出',reasoning:'思考强度'}
function fieldValues(frame,key){
 return key==='reasoning'?effortInfo(frame.draft,frame.id,frame.custom).steps:mediaInfo(frame,key)[0]
}
function fieldOptions(key){
 return key==='reasoning'?effortOrder:Object.keys(mediaNames).filter(k=>key==='output'||!['score','embedding'].includes(k))
}
function optionLabel(key,value){
 return key==='reasoning'?levels[value].name:tr(mediaNames[value])
}
function fieldSummary(frame,key){
 const selected=fieldValues(frame,key)
 return selected.map(v=>optionLabel(key,v)).join(' · ')||
  tr(key==='reasoning'?'不发送思考参数':frame.media?.[key]?'未选择':directoryPending?'查询中…':'未知')
}
function modelFieldsEditor(frame){
 const rows=Object.entries(modelFields).map(([key,label])=>
  `<button class="row modelField" id="field-${key}" data-do="field:${key}" aria-haspopup="listbox" aria-expanded="false">
   <span>${tr(label)}</span><span class="summary">${fieldSummary(frame,key)}</span>${svg('chevron-down',16)}</button>`).join('')
 return `<div class="fieldHeading"><h3>${tr('模型能力')}</h3><button class="link" data-do="resetFields">${svg('undo-2',15)}${tr('重置')}</button></div>`+group(rows)
}
function refreshFields(frame){
 for(const key in modelFields)$('field-'+key).querySelector('.summary').textContent=fieldSummary(frame,key)
 if(!frame.filter)return
 const key=frame.filter.slice(6),selected=fieldValues(frame,key)
 for(const button of $('filterMenu').querySelectorAll('button')){
  button.setAttribute('aria-selected',String(selected.includes(button.dataset.value)))
 }
}
function openField(key){
 const frame=stack.at(-1),trigger='field-'+key
 if($('filterMenu')){
  const same=frame.filter===trigger
  closeFilter()
  if(same)return
 }
 frame.filter=trigger
 const selected=fieldValues(frame,key)
 const menu=document.createElement('div')
 menu.id='filterMenu'
 menu.setAttribute('role','listbox')
 menu.setAttribute('aria-multiselectable','true')
 menu.setAttribute('aria-label',tr(modelFields[key]))
 menu.innerHTML=fieldOptions(key).map(value=>
  `<button role="option" aria-selected="${selected.includes(value)}" data-value="${value}" data-do="fieldPick:${key}:${value}"><span>${optionLabel(key,value)}</span>${check()}</button>`).join('')
 $(trigger).setAttribute('aria-expanded','true')
 showOptions(menu,$(trigger),false)
}
function toggleField(key,value){
 const frame=stack.at(-1),current=fieldValues(frame,key)
 const selection=fieldOptions(key).filter(k=>current.includes(k)!==(k===value))
 if(key==='reasoning')frame.custom=selection
 else frame.media={...frame.media,[key]:selection}
 refreshFields(frame)
}
function modelDetails(frame){
 const {draft:d,id:k}=frame
 return `<div class="modelIdentity">${modelLogo(d.models[k],38)}<h2>${safe(displayName(d,k))}</h2></div>`+
 group(`<label class="field block"><span>${tr('显示名称')}</span><input id="alias" maxlength="128" value="${safe(displayName(d,k))}" placeholder="${safe(automaticName(d,k))}"></label>`+
 line('resetName','undo-2',tr('恢复自动名称'),'','','link'))+
 modelFieldsEditor(frame)+
 group('<div class="inset">'+segment('searchMode',[['auto',tr('跟随模型')],['yes',tr('开启')],['no',tr('关闭')]],frame.searchMode)+'</div>',tr('联网能力'),tr('仅在接口支持原生联网时开启。'))+
 group(`<button class="row" data-do="copyId"><span class="name">${tr('模型 ID')}<small>${safe(d.models[k])}</small></span>${svg('copy',17)}</button>`+
 `<div class="row"><span>${tr('服务商')}</span><span class="value">${safe(d.label)}</span></div><div class="row"><span>${tr('接口协议')}</span><span class="value">${protocols[d.protocol].name}</span></div>`)
}
const matchTerm=(s,q)=>s.toLowerCase().includes(q.trim().toLowerCase())
const ordered=selection=>Array.from(selection).sort((a,b)=>a-b)
function modelRows(q='',target=active.model){
 const current=target?Number(target.split('.')[0]):-1
 const indices=Array.from(providers.keys()).filter(i=>i!==current)
 const sections=[current,...indices].map(i=>{
  const p=providers[i]
  if(!p||p.off)return ''
  const rows=ordered(p.selected).filter(k=>matchTerm(p.label+' '+searchable(p,k),q))
  if(!rows.length)return ''
  const open=i===current||!!q.trim()
  return `<section class="family" aria-labelledby="provider-${i}"><h3><button id="provider-${i}" data-do="family:${i}" aria-expanded="${open}" aria-controls="choices-${i}"><span>${safe(p.label)}</span><small>${rows.length}</small>${svg('chevron-down',15)}</button></h3><div id="choices-${i}" ${open?'':'hidden'}>${rows.map(k=>{
   const key=i+'.'+k, selected=key===target
   return `<button class="row choice" data-do="pick:${key}" aria-pressed="${selected}" aria-label="${safe(fullModelName(key))}">${modelLogo(p.models[k],18)}<span class="name">${safe(displayName(p,k))}</span>${selected?check():''}</button>`
  }).join('')}</div></section>`
 }).join('')
 if(!providers.some(p=>!p.off))return '<p class="hint">'+tr('还没有启用的模型')+'</p>'
 return sections||'<p class="hint">'+tr('没有匹配的模型')+'</p>'
}
function providersList(){
 return group(providers.map((p,i)=>p.removed?'':`<button class="row" data-do="provider:${i}"><span class="name">${safe(p.label)}</span><span class="value">${p.missingKey?tr('需填写密钥'):p.off?tr('未启用'):p.selected.size+tr(' 个模型')}</span>${next()}</button>`).join(''))+group(line('provider:add','plus',tr('添加服务商'),'','','link'))+presetList()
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
 if(old.url!==next.url){
  d.token=''
  d.loaded=false
  d.selected.clear()
 }
 d.error=''
 drawSheet()
}
function newDraft(id){
 const p=providers[id]
 return {id,protocol:p?.protocol||'openai',responses:p?.responses===true,label:p?.label||'',endpoint:p?.endpoint||'',token:'',
  search:{...p?.search},customSearch:{...p?.customSearch},media:{...p?.media},customMedia:{...p?.customMedia},limits:{...p?.limits},customEfforts:{...p?.customEfforts},efforts:{...p?.efforts},aliases:{...p?.aliases},names:{...p?.names},models:[...(p?.models||[])],available:p?.available||[],selected:new Set(p?.selected),loaded:!!p,busy:false}
}
// Compare editable settings only. Probes, loading state and directory results are transient.
function providerSettings(d){
 return JSON.stringify([d.label.trim(),baseUrl(d.endpoint),!!d.token,d.protocol,d.protocol==='openai'&&d.responses,
  ordered(d.selected),d.customSearch,d.aliases,d.customMedia,d.customEfforts])
}
function guardProviderExit(frame,leave){
 if($('providerConfirm')?.open)return
 if(!frame||providerSettings(frame.draft)===frame.initial)return leave()
 if(frame.draft.busy){
  cancelFetch(frame.draft)
  if(frame===stack.at(-1))refreshDraft(frame.draft)
 }
 const dialog=showDeleteDialog('provider',frame.id,tr('放弃未保存的修改？'),tr('退出后，本次修改将丢失。'),
  'keepEditing','discardProvider',tr('放弃修改'),app,tr('继续编辑'))
 dialog.addEventListener('close',()=>{
  if(dialog.returnValue==='discard'&&stack.includes(frame))leave()
 },{once:true})
}
function draftSummary(d){
 const preview=ordered(d.selected).map(k=>`<button class="picked row" data-do="detail:${k}">${modelLogo(d.models[k],20)}<span class="name">${safe(displayName(d,k))}</span>${next()}</button>`).join('')
 return group(line('probe','radio',d.probing?tr('测试中…'):tr('测试连接'),d.result||'','','link probe')+line('fetchModels','rotate-cw',d.busy&&!d.probing?tr('正在获取…'):tr('获取模型'),'','','link fetch')+
 (d.loaded?line('editSelection','list-filter',tr('选择模型'),tr('已选 ')+d.selected.size+tr(' 个'))+preview:''),tr('模型'))+(d.error?'<p class="failure" role="alert">'+safe(d.error)+'</p>':'')
}
function providerForm(d){
 const p=providers[d.id]
 const protocolRow='<h3>'+tr('接口协议')+'</h3>'+segment('protocol',Object.entries(protocols).map(([k,v])=>[k,v.name]),d.protocol)
 const responses=d.protocol==='openai'?`<button class="row group responseOption" role="switch" aria-checked="${d.responses}" data-do="responses"><span class="name">Responses API</span><span class="switch"></span></button>`:''
 return (!p?`<button class="row group presetLink" data-do="presets">${svg('globe',20)}<span class="name">${tr('官方服务商')}</span>${next()}</button>`:'')+protocolRow+responses+
 group(`<label class="field block"><span>${tr('名称')}</span><input id="pname" value="${safe(d.label)}" maxlength="32" placeholder="${tr('自定义服务商')}"></label>
 <label class="field block"><span>${tr('API 地址')}</span><input id="endpoint" autocomplete="off" value="${safe(d.endpoint)}" placeholder="${protocols[d.protocol].url}" inputmode="url"></label>
 <label class="field block"><span>API Key</span><input type="password" id="token" autocomplete="off" spellcheck="false" placeholder="${p&&!p.missingKey&&p.endpoint===baseUrl(d.endpoint)?tr('已保存，留空沿用'):tr('输入密钥')}"></label>`,tr('连接信息'))+
 `<div id="draftSummary">${draftSummary(d)}</div>`+
 (p?group((!p.off?line('disable:'+d.id,'x',tr('停用服务商'),'','','red'):line('enable:'+d.id,'check',tr('启用服务商'),'','','link'))+line('remove:'+d.id,'trash-2',tr('删除服务商'),'','','red')):'')
}
function connectionReady(d,probe){
 if(!probe&&!d.label.trim())return notify(tr('请填写服务商名称'))
 if(!probe&&providers.some((p,i)=>!p.removed&&String(i)!==d.id&&p.label.toLowerCase()===d.label.trim().toLowerCase()))return notify(tr('服务商名称已存在，请换一个名称'))
 try{
  const url=new URL(d.endpoint.trim())
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error()
 }catch{return notify(tr('请填写不带密钥或参数的 API 地址'))}
 if(!d.token&&providers[d.id]?.missingKey)return notify(tr('请输入 API 密钥'))
 if(!d.token&&providers[d.id]?.endpoint!==baseUrl(d.endpoint))return notify(providers[d.id]?tr('地址已变更，请重新输入密钥'):tr('请输入 API 密钥'))
 return true
}
function refreshDraft(d){
 $('draftSummary').innerHTML=draftSummary(d)
 const fetch=$('draftSummary').querySelector('.fetch')
 $('draftSummary').querySelector('.probe').disabled=d.busy
 fetch.disabled=d.busy
 fetch.setAttribute('aria-busy',String(d.busy&&!d.probing))
 for(const row of sheet.querySelectorAll('.picked,.presetLink'))row.disabled=d.busy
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
function bindDraft(d){
 $('token').value=d.token
 $('pname').oninput=()=>{d.label=$('pname').value}
 $('endpoint').oninput=$('token').oninput=()=>{
  cancelFetch(d)
  d.endpoint=$('endpoint').value
  d.token=$('token').value.trim()
  const stored=providers[d.id]
  d.loaded=!!(stored?.missingKey&&stored.endpoint===baseUrl(d.endpoint)&&d.token&&stored.protocol===d.protocol)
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
   d.result=tr('已连接 · ')+Math.round(performance.now()-started)+' ms · '+tr('可见模型')+' '+ids.length
   refreshDraft(d)
   return
  }
  if(!ids.length)throw Error(tr('此密钥下没有可用模型'))
  // Keep indices stable for saved chats, even if a provider reorders its catalog.
  const indices=new Map(d.models.map((name,k)=>[name,k]))
  d.available=ids.map(name=>indices.has(name)?indices.get(name):d.models.push(name)-1)
  for(const k of d.available){
   const entry=catalog.get(d.models[k]),name=entry.name
   const limit=Number(entry.inputTokenLimit??entry.context_length??entry.context_window??entry.max_input_tokens)
   if(Number.isSafeInteger(limit)&&limit>=512)d.limits[k]=limit
   d.search??={}
   const web=reportedSearch(entry)
   if(web===undefined)delete d.search[k]
   else d.search[k]=web
   d.media[k]=reportedMedia(entry)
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
  d.error=diagnosis(localError(e.message))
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
 const all=[...chats,...trash]
 const old=providers[index],last=preferred,models=all.map(c=>c.model)
 if(old?.syncId)p.syncId=old.syncId
 providers[index]=p
 const first=providers.findIndex(v=>!v.off)
 const valid=id=>usable(id)&&!(reset&&id.split('.')[0]===String(index))
 if(!valid(preferred))preferred=first<0?'':first+'.'+[...providers[first].selected][0]
 for(const c of all)if(!valid(c.model))c.model=messageCount(c)?'':preferred
 if(!persist(change)){
  if(old)providers[index]=old
  else providers.pop()
  preferred=last
  all.forEach((c,i)=>c.model=models[i])
  return
 }
 renderBar();renderThread();composer()
 if(change?.remove){
  const index=stack.map(frame=>frame.name).lastIndexOf('providers')
  if(index>=0)stack.splice(index+1,stack.length-index-2)
  else stack.splice(0,stack.length-1,{name:'providers'})
 }
 leaveSheet()
 return true
}
function saveProvider(d){
 if(!connectionReady(d)||d.busy||!d.loaded||!d.selected.size)return
 const url=baseUrl(d.endpoint),i=d.id==='add'?providers.length:+d.id
 const p={label:d.label.trim(),endpoint:url,protocol:d.protocol,responses:d.protocol==='openai'&&d.responses,search:d.search,customSearch:d.customSearch,media:d.media,customMedia:d.customMedia,limits:d.limits,customEfforts:d.customEfforts,efforts:d.efforts,aliases:d.aliases,names:d.names,models:d.models,available:d.available,selected:new Set(ordered(d.selected)),off:false}
 const change=d.token?{id:String(i),url,token:d.token}:null
 if(commitProvider(i,p,change,providers[i]?.endpoint!==url||(providers[i]?.protocol||'openai')!==d.protocol))notify(tr('已保存 ')+p.selected.size+tr(' 个模型'))
}
function disableProvider(id,remove=false){
 const p={...providers[id],off:true}
 if(remove)Object.assign(p,{removed:true,endpoint:'',available:[],selected:new Set(),label:p.label+tr('（已删除）')})
 if(commitProvider(+id,p,remove?{id,remove:true}:null))notify(remove?tr('已删除服务商和密钥'):tr('已停用'))
}

function diagnosis(message) {
 const hint = /401|403/.test(message)?"检查密钥和访问权限":/402/.test(message)?"检查服务商余额":/404|405/.test(message)?"检查接口地址和协议":/429/.test(message)?"稍后重试或检查配额":/5\d\d/.test(message)?"服务暂不可用，稍后重试":/网络|超时|timeout|network/i.test(message)?"检查网络及代理设置":""
 return hint?message+" · "+tr(hint):message
}
