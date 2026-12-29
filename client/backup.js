let transferring=false,skipKeys=false
function backupForm(){
 return group('<label class="field"><span>'+tr('备份密码')+'</span><input class="backupInput" type="password" autocomplete="off" maxlength="128" id="backupPass" placeholder="'+tr('至少 8 位')+'"></label>'+
 '<label class="field"><span>'+tr('确认密码')+'</span><input class="backupInput" type="password" autocomplete="off" maxlength="128" id="confirmPass" placeholder="'+tr('仅导出时填写')+'"></label>',tr('加密密码'),tr('忘记密码将无法恢复。'))+
 group(toggle('skipKeys','key-round',tr('不包含 API Key'),skipKeys)+line('exportBackup','download',tr('导出加密备份'))+line('importBackup','upload',tr('从文件恢复')),tr('本地备份'),tr('备份上限为 24 MiB。排除密钥后，恢复时需重新填写。'))+
 '<p class="note">'+tr('卸载会清除本机对话，请先将加密备份保存至下载目录或网盘。')+'</p><p class="note" id="backupStatus" role="status"></p>'
}
function startBackup(output){
 if(transferring)return
 if(job)return notify(tr('请等待当前回复完成'))
 const pass=$('backupPass').value
 if(pass.trim().length<8)return notify(tr('请输入至少 8 位备份密码'))
 if(output&&pass!==$('confirmPass').value)return notify(tr('两次输入的密码不一致'))
 if(!persist())return
 transferring=true
 $('backupPass').value=$('confirmPass').value=''
 sheet.querySelectorAll('input,button').forEach(b=>b.disabled=true)
 $('backupStatus').textContent=output?tr('正在导出…'):tr('正在校验备份…')
 Mori.backup(output,pass,skipKeys)
}
function validateBackup(s){
 const check=value=>{if(!value)throw Error(tr('格式错误'))}
 const text=v=>typeof v==='string'
 const pic=v=>!v||text(v)&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v)
 const list=Array.isArray
 check(list(s.providers)&&list(s.chats)&&s.chats.length&&Number.isSafeInteger(s.uid)&&s.uid<Number.MAX_SAFE_INTEGER)
 check(['auto','dark','light'].includes(s.theme)&&[15,16,18,20].includes(s.font))
 check(typeof s.showTools==='boolean'&&typeof s.enterSend==='boolean')
 check(s.language===undefined||['auto','zh-CN','en'].includes(s.language))
 check(s.startup===undefined||['welcome','last'].includes(s.startup))
 for(const p of s.providers){
  check(p.responses===undefined||typeof p.responses==='boolean')
  check(p.iconChoice===undefined||p.iconChoice==='auto'||p.iconChoice==='none'||text(p.iconChoice)&&Object.hasOwn(brands,p.iconChoice))
  check(text(p.label)&&text(p.endpoint)&&['openai','responses','anthropic','gemini'].includes(p.protocol||'openai'))
  check(list(p.models)&&p.models.every(text)&&list(p.available)&&list(p.selected))
  check([...p.available,...p.selected].every(k=>Number.isInteger(k)&&text(p.models[k])))
  for(const map of [p.media,p.customMedia])if(map!==undefined)check(map&&typeof map==='object'&&!list(map)&&Object.entries(map).every(([k,v])=>
   /^\d+$/.test(k)&&text(p.models[k])&&v&&typeof v==='object'&&!list(v)&&Object.entries(v).every(([kind,values])=>
    ['input','output'].includes(kind)&&list(values)&&values.every(x=>text(x)&&Object.hasOwn(mediaNames,x)))))
  for(const map of [p.efforts,p.customEfforts])if(map!==undefined)check(map&&typeof map==='object'&&!list(map)&&Object.entries(map).every(([k,v])=>
   /^\d+$/.test(k)&&text(p.models[k])&&list(v)&&new Set(v).size===v.length&&v.every(x=>text(x)&&Object.hasOwn(levels,x))))
  for(const names of [p.aliases,p.names])if(names!==undefined)
   check(names&&typeof names==='object'&&!list(names)&&Object.entries(names).every(([k,v])=>/^\d+$/.test(k)&&text(p.models[k])&&text(v)&&v.length<=128))
  check(p.off||p.selected.length)
 }
 const model=id=>text(id)&&/^\d+\.\d+$/.test(id)&&text(s.providers[id.split('.')[0]]?.models[id.split('.')[1]])
 check(s.preferred===''||model(s.preferred))
 check(list(s.levels)&&s.levels.every(pair=>list(pair)&&model(pair[0])&&Object.keys(levels).includes(pair[1])))
 check(s.sharing===undefined||Object.hasOwn(sharingLabels,s.sharing))
 const seen=new Set()
 check(s.retention===undefined||Number.isInteger(s.retention)&&s.retention>=1&&s.retention<=365)
 const validStats=stats=>stats&&typeof stats==='object'&&!list(stats)&&Object.entries(stats).every(([k,v])=>
  /^\d{4}-\d\d-\d\d$/.test(k)&&list(v)&&v.length===4&&v.every(n=>Number.isSafeInteger(n)&&n>=0))
 check(s.activity===undefined||validStats(s.activity))
 check(s.perModel===undefined||s.perModel&&typeof s.perModel==='object'&&!list(s.perModel)&&Object.entries(s.perModel).every(([id,stats])=>model(id)&&validStats(stats)))
 check(s.folded===undefined||list(s.folded)&&s.folded.every(k=>['pinned','today','yesterday','week','older'].includes(k)))
 check(s.showTokens===undefined||typeof s.showTokens==='boolean')
 check(s.trash===undefined||list(s.trash)&&s.trash.every(c=>Number.isSafeInteger(c.deletedAt)&&c.deletedAt>0))
 for(const c of [...s.chats,...(s.trash||[])]){
  check(Number.isSafeInteger(c.id)&&c.id>0&&c.id<=s.uid&&!seen.has(c.id)&&list(c.messages))
  seen.add(c.id)
  check(c.web===undefined||typeof c.web==='boolean')
  check(c.file===undefined||validFile(c.file))
  check(c.fileOnly===undefined||c.fileOnly===true&&c.file&&!c.messages.length)
  check(c.imageOnly===undefined||c.imageOnly===true&&c.pic&&!c.messages.length)
  check(c.start===undefined||Number.isInteger(c.start)&&c.start>=0&&c.start<=c.messages.length)
  check(c.compress===undefined||typeof c.compress==='boolean')
  check(text(c.title)&&text(c.draft)&&pic(c.pic)&&(c.model===''||model(c.model)))
  for(const m of c.messages){
   check(m.file===undefined||m.role==='me'&&validFile(m.file))
   if(m.alternatives!==undefined)check(m.role==='ai'&&list(m.alternatives)&&Number.isInteger(m.version)&&m.version>=0&&m.version<=m.alternatives.length&&m.alternatives.every(v=>v.role==='ai'&&model(v.model)&&text(v.text)&&(!v.reason||text(v.reason))&&!v.alternatives))
   for(const v of [m,...(m.alternatives||[])]){
    check(v.origin===undefined||text(v.origin))
    check(v.web===undefined||typeof v.web==='boolean')
    check(v.sources===undefined||list(v.sources)&&v.sources.length<=60&&v.sources.every(a=>a&&text(a.url)&&text(a.title)))
    check(v.outputTokens===undefined||Number.isSafeInteger(v.outputTokens)&&v.outputTokens>=0)
   }
   check((m.role==='me'||m.role==='ai'&&model(m.model))&&text(m.text)&&pic(m.pic)&&(!m.reason||text(m.reason)))
  }
 }
 check(s.chats.some(c=>c.id===s.active))
}
window.archiveResult=(status,detail)=>{
 transferring=false
 if(stack.at(-1)?.name!=='backup'){Mori.finishImport(false);return}
 sheet.querySelectorAll('input,button').forEach(b=>b.disabled=false)
 if(status==='review'){
  try{
   const s=JSON.parse(detail)
   validateBackup(s)
   $('backupStatus').textContent=''
   return push('confirmImport',s.chats.length+tr(' 个对话，')+s.providers.filter(p=>!p.removed).length+tr(' 个服务商')+(s.providers.some(p=>p.missingKey)?tr('，恢复后需要重新填写密钥') : ''))
  }catch{
   Mori.finishImport(false)
   status='error'
   detail=tr('备份数据不兼容，原数据已保留')
  }
 }
 $('backupStatus').classList.toggle('error',status==='error')
 $('backupStatus').textContent=localError(detail)
}
