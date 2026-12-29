let releaseId=0,checking=false,latest=null,checkedAt=0
function newerVersion(tag){
 const parts=tag.replace(/^v/i,'').split('.').map(Number)
 const current=appVersion.split('.').map(Number)
 return (parts.map((v,i)=>v-current[i]).find(Boolean)||0)>0
}
function updateRow(){
 const newer=latest?.version&&newerVersion(latest.version)
 const status=checking?tr('正在检查…'):!latest?'':latest.offline?
  (latest.version?tr('上次结果')+' · '+latest.version:tr('检查失败，点按重试')):
  newer?tr('发现新版本')+' '+latest.version:tr('已是最新版本')
 return line(newer&&!checking&&!latest.offline?'openRelease':'checkUpdate','rotate-cw',tr('检查更新'),status,newer&&!checking?next():'','updateRow'+(newer?' found':''))
}
function refreshRelease(){
 const row=sheet.querySelector('.updateRow')
 if(row)row.outerHTML=updateRow()
 if($('notesList'))$('notesList').innerHTML=releaseNotes()
}
function checkUpdate(){
 if(checking)return
 checking=true
 refreshRelease()
 Mori.checkRelease(++releaseId)
}
window.releaseResult=(id,raw)=>{
 if(id!==releaseId)return
 checking=false
 try{latest=JSON.parse(raw)}catch{latest=null}
 if(!/^\d{1,9}(\.\d{1,9}){2}$/.test(latest?.version))latest={offline:true}
 checkedAt=Date.now()
 refreshRelease()
}
function releaseNotes(){
 const data=latest?.version&&newerVersion(latest.version)?latest:bundledNotes
 const lines=data[language==='en'?'en':'zh']||data.body?.split(/\r?\n/).map(s=>s.replace(/^[-*]\s+/,'').trim()).filter(Boolean)
 const status=checking?tr('正在检查…'):latest?.offline?(data===bundledNotes?tr('离线 · 当前版本'):tr('上次结果')):''
 const date=data.date?.slice?.(0,10)
 const published=/^\d{4}-\d\d-\d\d$/.test(date)?new Date(date+'T12:00:00').toLocaleDateString(language,{year:'numeric',month:'short',day:'numeric'}):''
 return '<div class="notesVersion">Loopline '+safe(data.version)+'<small>'+status+'</small></div>'+
 (published?'<time datetime="'+date+'">'+tr('发布日期')+' · '+published+'</time>':'')+
 (Array.isArray(lines)&&lines.length?'<ul>'+lines.map(s=>'<li>'+safe(s)+'</li>').join('')+'</ul>':'<p>'+tr('暂无版本说明')+'</p>')
}
function showNotes(){
 if($('notesDrawer'))return
 sheet.inert=true
 overlay.insertAdjacentHTML('beforeend','<div id="notesDrawer"><div class="notesShade" data-do="hideNotes"></div>'+
  '<section id="notesPanel" role="dialog" aria-modal="true" aria-label="'+tr('更新日志')+'" tabindex="-1">'+
  '<div class="notesHandle"><i></i><h2>'+tr('更新日志')+'</h2>'+button('hideNotes','x',language==='en'?'Close':'关闭',18)+'</div>'+
  '<div id="notesList">'+releaseNotes()+'</div><button data-do="allNotes">'+svg('github')+tr('在 GitHub 查看全部更新日志')+'</button></section></div>')
 $('notesPanel').focus({preventScroll:true})
 if(!latest||latest.offline||Date.now()-checkedAt>60000)checkUpdate()
}
function hideNotes(){
 if(!$('notesDrawer'))return
 $('notesDrawer').remove()
 sheet.inert=false
 sheet.querySelector('[data-do="changes"]')?.focus({preventScroll:true})
}
