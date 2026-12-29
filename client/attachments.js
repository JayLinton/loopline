const fileLimit=4*1024*1024
const fileMimes={pdf:'application/pdf',txt:'text/plain',md:'text/markdown'}
function validFile(f){
 if(!f||typeof f.name!=='string'||f.name.length>128||/[\\/\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(f.name))return false
 const ext=f.name.split('.').pop().toLowerCase()
 if(!Object.hasOwn(fileMimes,ext)||fileMimes[ext]!==f.mime||typeof f.data!=='string'||
   !Number.isInteger(f.size)||f.size<1||f.size>fileLimit||f.data.length!==4*Math.ceil(f.size/3))return false
 try{
  const raw=atob(f.data)
  if(raw.length!==f.size)return false
  if(ext==='pdf')return raw.startsWith('%PDF-')
  if(raw.includes('\0'))return false
  decodeText(raw)
  return true
 }catch{return false}
}
function decodeText(raw){
 const bytes=new Uint8Array(raw.length)
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes)
}
function fileTag(f,draft=false){
 const size=f.size<1048576?Math.ceil(f.size/1024)+' KiB':(f.size/1048576).toFixed(1)+' MiB'
 return '<div class="fileTag">'+svg('file-text',23)+'<span><b>'+safe(f.name)+'</b><small>'+safe(f.name.split('.').pop().toUpperCase())+' · '+size+'</small></span>'+
  (draft?button('clearFile','x',tr('移除文件'),15):'')+'</div>'
}
function replaceFile(c,file){
 const old=c.file
 if(old&&old!==file){
  const entry=conversation(++uid,old.name,tr('今天'),'','',c.model)
  trash.unshift({...entry,deletedAt:Date.now(),fileOnly:true,file:old})
 }
 c.file=file
 if(!persist()){
  if(old&&old!==file)trash.shift()
  c.file=old
  return
 }
 if(old&&old!==file){pruneTrash();notify(tr('已移入回收站'))}
 if(c===active)composer()
}
$('documentInput').onchange=async e=>{
 const selected=e.target.files[0],target=active
 e.target.value=''
 if(!selected)return
 if(!selected.size||selected.size>fileLimit)return notify(tr('文件需非空且不超过 4 MiB'))
 const name=selected.name.replace(/[\\/\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').slice(-128)
 const mime=fileMimes[name.split('.').pop().toLowerCase()]
 const reader=new FileReader()
 const invalid=()=>notify(tr('请选择 PDF 或 UTF-8 编码的 TXT、MD 文件'))
 reader.onerror=invalid
 reader.onload=()=>{
  const file={name,mime,size:selected.size,data:reader.result.split(',')[1]}
  if(!validFile(file))return invalid()
  if(chats.includes(target))replaceFile(target,file)
 }
 reader.readAsDataURL(selected)
}
function toggleSearch(){
 active.web=!active.web
 if(!persist())active.web=!active.web
 composer()
}
function searchLinks(msg){
 if(!msg.web&&!msg.sources?.length)return ''
 const links=(msg.sources||[]).map(source=>{
  try{
   const url=new URL(source.url)
   if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return ''
   return '<a href="'+safe(url.href)+'">'+svg('globe',14)+'<span>'+safe(source.title||url.hostname)+'</span></a>'
  }catch{return ''}
 }).join('')
 if(!links)return msg.error?'':'<p class="noSource">'+tr('服务商未返回搜索来源')+'</p>'
 return '<div class="prose webSources">'+links+'</div>'
}
