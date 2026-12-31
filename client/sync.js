let syncBusy=false,syncConfig={},syncToken=''
const syncKinds=[['chats','message-square','对话与附件'],['favorites','bookmark','收藏'],['providers','layers-2','服务商配置'],['apiKeys','key-round','同步 API Key'],['settings','sliders-horizontal','通用与阅读偏好']]
function setSyncToggle(k,on){
 sheet.querySelector('[data-do="toggle:dav'+k+'"]').setAttribute('aria-checked',String(on))
}
Object.assign(english,{
 '同步 API Key':'Sync API keys','密钥会加密同步，关闭后远端已有密钥仍会保留。':'Keys sync encrypted. Turning this off keeps existing keys on the server.',
 '请在坚果云创建 Loopline 文件夹后重试':'Create a Loopline folder in Nutstore and retry.',
 '目录写入失败，请检查路径和权限':'Check the WebDAV folder path and write permissions.',
 '远端同步记录缺失，请检查同步库或从备份恢复':'A remote record is missing. Check the library or restore a backup.',
 '跨设备同步':'Device sync','对话与附件':'Chats and attachments','服务商配置':'Provider configurations','通用与阅读偏好':'General and reading preferences',
 'WebDAV 目录':'WebDAV folder','用户名':'Username','应用密码':'App password','同步密码':'Sync password','WebDAV 账户':'WebDAV account',
 'WebDAV 登录密码':'WebDAV password','已保存，留空沿用':'Saved · leave blank to keep','独立密码，至少 8 位':'Separate password, 8+ characters',
 '同步内容':'Sync data','立即同步':'Sync now','断开连接':'Disconnect','正在同步…':'Syncing…','上次同步':'Last sync',
 '端到端加密。同步密码丢失后无法恢复远端数据。':'End-to-end encrypted. Losing the sync password makes the remote data unrecoverable.',
 'API Key 仅保存在本机。':'API keys stay on this device.','请填写 HTTPS WebDAV 目录地址':'Enter an HTTPS WebDAV folder URL.',
 '同步密码至少 8 位，且须与应用密码不同':'Use a separate sync password with at least 8 characters.',
 '请至少选择一项同步内容':'Select at least one category.','WebDAV 认证失败或没有读写权限':'Check WebDAV credentials and permissions.',
 '同步期间数据已变化，请重试':'Data changed during sync. Please retry.','同步密码不正确或远端数据损坏':'Wrong sync password or damaged remote data.',
 '同步库已更换或丢失，已停止同步':'Remote library changed or missing. Sync stopped.',
 '云端索引缺少版本标记，已暂停上传':'Missing index ETag. Upload paused.',
 '云端索引仅提供弱 ETag，已暂停上传':'Weak index ETag. Upload paused.',
 '云端索引的版本标记格式不受支持，已暂停上传':'Unsupported index ETag. Upload paused.',
 '云端拒绝写入，请重新同步（HTTP 412）':'Conditional write rejected. Sync again (HTTP 412).',
 '云端文件已锁定，请稍后重试（HTTP 423）':'File locked. Retry later (HTTP 423).',
 'WebDAV 目录或同步文件不存在':'WebDAV folder or file missing.','WebDAV 连接失败，请检查网络与地址':'Check your network and WebDAV address.',
 '同步数据格式无效':'Invalid sync data.','单条同步记录超过 32 MiB':'A record exceeds 32 MiB.',
 '附件格式或大小不兼容':'Unsupported attachment type or size.','存在重复的同步标识':'Duplicate sync IDs.',
 '对话中存在未完成的消息':'An incomplete message was found.','保留本机版本':'Keep local','保留远端版本':'Keep remote',
 '发现冲突':'Conflicting changes','同步完成':'Sync complete','上传':'Uploaded','下载':'Downloaded'
})
const syncErrors={url:'请填写 HTTPS WebDAV 目录地址',secret:'同步密码至少 8 位，且须与应用密码不同',selection:'请至少选择一项同步内容',
 auth:'WebDAV 认证失败或没有读写权限',changed:'同步期间数据已变化，请重试',decrypt:'同步密码不正确或远端数据损坏',replaced:'同步库已更换或丢失，已停止同步',
 noTag:'云端索引缺少版本标记，已暂停上传',weakTag:'云端索引仅提供弱 ETag，已暂停上传',etag:'云端索引的版本标记格式不受支持，已暂停上传',
 precondition:'云端拒绝写入，请重新同步（HTTP 412）',locked:'云端文件已锁定，请稍后重试（HTTP 423）',
 missing:'远端同步记录缺失，请检查同步库或从备份恢复',network:'WebDAV 连接失败，请检查网络与地址',
 create:'请在坚果云创建 Loopline 文件夹后重试',folder:'目录写入失败，请检查路径和权限',
 format:'同步数据格式无效',size:'单条同步记录超过 32 MiB',media:'附件格式或大小不兼容',duplicate:'存在重复的同步标识',incomplete:'对话中存在未完成的消息'}
function syncForm(){
 syncToken=''
 syncConfig=JSON.parse(Mori.syncInfo(false)||'{}')
 const d=syncConfig
 const field=(k,label,type,hint)=>'<label class="field block"><span>'+tr(label)+'</span><input id="dav'+k+'" type="'+type+'" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="'+tr(hint)+'" value="'+safe(d[k]||'')+'"></label>'
 return group(field('url','WebDAV 目录','url','https://example.com/dav/')+field('user','用户名','text','WebDAV 账户')+
  field('password','应用密码','password','WebDAV 登录密码')+field('secret','同步密码','password','独立密码，至少 8 位'),'WebDAV',tr('端到端加密。同步密码丢失后无法恢复远端数据。'))+
  group(syncKinds.map(([k,icon,label],i)=>toggle('dav'+k,icon,tr(label),d[k]??(i<2))).join(''),tr('同步内容'))+'<p class="note" id="davKeyHint"></p>'+
  '<section id="davActions"><p id="davStatus" role="status" class="note"></p><div id="davChoice" hidden>'+group(line('syncRun:local','smartphone',tr('保留本机版本'),'','','link')+line('syncRun:remote','download',tr('保留远端版本'),'','','link'))+'</div>'+
  '<button id="davStart" data-do="syncRun">'+svg('rotate-cw',17)+'<span>'+tr('立即同步')+'</span></button>'+
  (d.last?'<button class="davForget" data-do="syncForget">'+tr('断开连接')+'</button>':'')+'</section>'
}
function syncOptions(){
 const c=Object.fromEntries(['url','user','password','secret'].map(k=>[k,$('dav'+k).value]))
 c.url=c.url.trim()
 for(const [k] of syncKinds)c[k]=sheet.querySelector('[data-do="toggle:dav'+k+'"]').getAttribute('aria-checked')==='true'
 return c
}
function syncChanged(){
 syncToken=''
 $('davChoice').hidden=true
 const c=syncOptions()
 const same=syncConfig.last&&c.url.replace(/\/?$/,'/')===syncConfig.url&&c.user===syncConfig.user
 $('davKeyHint').textContent=tr(c.apiKeys?'密钥会加密同步，关闭后远端已有密钥仍会保留。':'API Key 仅保存在本机。')
 $('davsecret').placeholder=tr(same?'已保存，留空沿用':'独立密码，至少 8 位')
 $('davpassword').placeholder=tr(same?'已保存，留空沿用':'WebDAV 登录密码')
 const issue=!c.url?syncErrors.url:((!same||c.secret)&&([...c.secret].length<8||c.secret===c.password))?syncErrors.secret:
  !syncKinds.some(([k])=>c[k])?syncErrors.selection:''
 $('davStart').disabled=!!issue
 $('davStatus').classList.remove('error')
 $('davStatus').textContent=issue?tr(issue):same?tr('上次同步')+' · '+new Date(syncConfig.last).toLocaleString(language):''
}
function bindSync(){
 for(const el of sheet.querySelectorAll('input'))el.oninput=()=>{
  if(el.id==='davurl'||el.id==='davuser')setSyncToggle('apiKeys',false)
  syncChanged()
 }
 syncChanged()
}
function startSync(choice){
 if(syncBusy)return
 if(job)return notify(tr('请先停止正在生成的回复'))
 const ids=new Set()
 for(const record of [...providers,...chats,...trash]){
  if(!record.syncId||ids.has(record.syncId))record.syncId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
  ids.add(record.syncId)
 }
 if(!persist())return
 if(!Mori.syncNow(JSON.stringify(syncOptions()),choice?choice+':'+syncToken:''))return notify(tr('请等待当前回复完成'))
 syncBusy=true
 sheet.querySelectorAll('input,button').forEach(el=>el.disabled=true)
 $('davActions').classList.add('running')
 $('davStatus').classList.remove('error')
 $('davStatus').textContent=tr('正在同步…')
}
window.syncDone=r=>{
 syncBusy=false
 if(!r.error&&!r.conflicts){
  const top=sheet.querySelector('.sheetBody')?.scrollTop||0
  if(r.pulled){
   restore();applyLanguage();applyLook();renderSide()
   if(editing)cancelEdit()
   input.value=active.draft
   renderBar();renderThread();composer()
  }
  if(stack.at(-1)?.name!=='dav')return notify(tr('同步完成'))
  drawSheet()
  sheet.querySelector('.sheetBody').scrollTop=top
  $('davStatus').textContent=tr('同步完成')+' · '+tr('上传')+' '+r.pushed+' · '+tr('下载')+' '+r.pulled
  return
 }
 if(!$('davStatus'))return
 sheet.querySelectorAll('input,button').forEach(el=>el.disabled=false)
 $('davActions').classList.remove('running')
 $('davStatus').classList.toggle('error',!!r.error)
 $('davChoice').hidden=!r.conflicts
 syncToken=r.token||''
 $('davStatus').textContent=r.conflicts?tr('发现冲突')+' · '+r.conflicts:
  /^http\d+$/.test(r.error)?'WebDAV · HTTP '+r.error.slice(4):tr(syncErrors[r.error]||syncErrors.format)
 $('davActions').scrollIntoView({block:'nearest'})
}
