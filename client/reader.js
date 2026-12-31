let markdown
function renderMarkdown(text){
 if(!text)return ''
 if(!markdown){
  markdown=loadMarkdown()({html:false,breaks:true,linkify:true})
  configureMarkdown(markdown)
 }
 return markdown.render(text)
}
const loadingReaders=new Set()
function loadReader(name){
 if(loadingReaders.has(name))return
 loadingReaders.add(name)
 const script=document.createElement('script')
 script.src=name+'.js'
 script.onerror=()=>loadingReaders.delete(name)
 script.onload=()=>{
  const pinned=followingLatest&&bottomGap()<4
  for(const el of document.querySelectorAll('[data-reader="'+name+'"]')){
   const source=el.textContent
   el.removeAttribute('data-reader')
   if(name==='highlight')el.innerHTML=highlightCode(source,el.dataset.lang)
   else el.outerHTML=formulaHtml(source.slice(el.dataset.markup.length,-el.dataset.markup.length),el.dataset.markup)
  }
  if(pinned)toBottom()
 }
 document.head.append(script)
}
function highlightCode(source,lang){
 if(window.hljs?.getLanguage(lang)){
  try{return hljs.highlight(source,{language:lang,ignoreIllegals:true}).value}catch{}
 }
 return safe(source)
}
const delimiters=[['$$','$$'],['\\[','\\]'],['\\(','\\)'],['$','$']]
function configureMarkdown(md){
md.linkify.set({fuzzyLink:false,fuzzyEmail:false}).add('ftp:',null).add('mailto:',null).add('//',null)
// Models sometimes wrap a single URL in backticks. Leave commands and fenced code intact.
md.core.ruler.after('linkify','inline_url',state=>{
 for(const block of state.tokens){
  if(block.type!=='inline')continue
  let inLink=false
  for(const token of block.children){
   if(token.type==='link_open')inLink=true
   if(token.type==='link_close')inLink=false
   if(inLink||token.type!=='code_inline'||!/^https?:\/\//i.test(token.content))continue
   const match=md.linkify.matchAtStart(token.content)
   if(match?.lastIndex===token.content.length)token.type='inline_url'
  }
 }
})
md.renderer.rules.inline_url=(tokens,i)=>{
 const text=tokens[i].content
 return '<a href="'+safe(md.normalizeLink(text))+'">'+safe(text)+'</a>'
}
md.renderer.rules.table_open=()=>'<div class="gridbox"><div class="readbar"><span>'+tr('表格')+'</span>'+button('copyGrid','copy',tr('复制表格'),16)+button('csv','download',tr('导出 CSV'),17)+button('expand','maximize-2',tr('全屏查看'),16)+'</div><div class="table-scroll"><table>'
md.renderer.rules.table_close=()=>'</table></div></div>'
md.renderer.rules.image=(tokens,k)=>safe(tokens[k].content||tr('图片'))
md.renderer.rules.fence=(tokens,k)=>{
 const token=tokens[k]
 const lang=token.info.trim().split(/\s/)[0].toLowerCase()
 const color=lang&&token.content.length<80000
 const pending=color&&!window.hljs
 if(pending)loadReader('highlight')
 const code=color?highlightCode(token.content,lang):safe(token.content)
 const attrs=pending?' data-reader="highlight" data-lang="'+safe(lang)+'"':''
 return '<div class="snippet wrap"><div class="readbar"><span>'+safe(lang||tr('代码'))+'</span>'+
  button('wrap','corner-down-left',tr('自动换行'),16,'','aria-pressed="true"')+button('copyCode','copy',tr('复制代码'),16)+button('expand','maximize-2',tr('全屏查看'),16)+'</div><pre><code'+attrs+'>'+code+'</code></pre></div>'
}
// Parse math before Markdown consumes escapes or emphasis, leaving code spans alone.
md.inline.ruler.before('escape','math',(state,silent)=>{
 const {src,pos}=state
 if(!['$','\\'].includes(src[pos]))return false
 const pair=delimiters.find(([open])=>src.startsWith(open,pos))
 if(!pair)return false
 const [open,close]=pair,start=pos+open.length
 if(open==='$'&&/\s/.test(src[start]))return false
 let end=src.indexOf(close,start)
 while(end>=0&&src[end-1]==='\\')end=src.indexOf(close,end+1)
 if(end<=start||end+close.length>state.posMax)return false
 if(open==='$'&&(/\s/.test(src[end-1])||/\d/.test(src[end+1])||src.slice(start,end).includes('\n')))return false
 if(!silent){
  const token=state.push('formula','',0)
  token.markup=open
  token.content=src.slice(start,end)
 }
 state.pos=end+close.length
 return true
})
md.renderer.rules.formula=(tokens,i)=>formulaHtml(tokens[i].content,tokens[i].markup)
}
function formulaHtml(content,markup){
 const raw=safe(markup+content+delimiters.find(d=>d[0]===markup)[1])
 if(content.length<8192&&!window.katex){
  loadReader('math')
  return '<span data-reader="math" data-markup="'+safe(markup)+'">'+raw+'</span>'
 }
 try{
  if(content.length<8192)return katex.renderToString(content,{displayMode:markup==='$$'||markup==='\\[',trust:false,maxExpand:500,maxSize:12,strict:'ignore'})
 }catch{}
 return raw
}
function tableText(table,csv){
 const cell=v=>{
  const t=v.innerText.trim()
  if(!csv)return t.replace(/[\t\r\n]+/g,' ')
  const literal=/^[=+@-]/.test(t)&&!/^[-+]?\d+(\.\d+)?$/.test(t)?"'"+t:t
  return '"'+literal.replaceAll('"','""')+'"'
 }
 return Array.from(table.rows,r=>Array.from(r.cells,cell).join(csv?',':'\t')).join('\r\n')
}
function readingAction(b){
 const box=b.closest('.snippet,.gridbox')
 if(!box)return false
 switch(b.dataset.do){
 case 'copyCode':copyText(box.querySelector('code').textContent,tr('已复制代码'));break
 case 'wrap':b.setAttribute('aria-pressed',String(box.classList.toggle('wrap')));break
 case 'copyGrid':copyText(tableText(box.querySelector('table'),false));break
 case 'csv':Mori.csv(tableText(box.querySelector('table'),true));break
 case 'expand':{
  const clone=box.cloneNode(true)
  clone.querySelector('[data-do="expand"]').remove()
  push('reader',box.matches('.snippet')?tr('代码'):tr('表格'),clone)
  break
 }
 default:return false
 }
 return true
}
function linkMenu(link){
 let url
 try{url=new URL(link.getAttribute('href'))}catch{}
 if(!url||!['http:','https:'].includes(url.protocol)||url.username||url.password)return copyText(link.getAttribute('href'))
 push('link',url.href)
}
function linkOptions(url){
 return '<p class="url">'+safe(url)+'</p>'+group((url.startsWith('https:')?line('previewPage','eye',tr('预览网页')):'')+line('externalPage','globe',tr('在浏览器打开'))+line('copyPage','copy',tr('复制链接')))
}
const expanded=new WeakMap()
function splitThinking(m){
 const raw=m.text.trimStart()
 if(!raw.startsWith('<think>'))return
 const end=raw.indexOf('</think>')
 if(end<0)return
 m.reason=(m.reason||'')+raw.slice(7,end).trim()
 m.text=raw.slice(end+8).trimStart()
}
function replyBody(m,i){
 const waiting=job?.msg===m
 const part={...m}
 splitThinking(part)
 let text=part.text,reason=part.reason||''
 if(waiting&&text.trimStart().startsWith('<think>')){
  reason+=text.trimStart().slice(7).replace(/<\/?t?h?i?n?k?$/,'')
  text=''
 }
 const working=waiting&&!text
 const open=expanded.get(m)??(working||!!m.error)
 let out=''
 if(reason){
  out='<div class="trace"><button data-do="trace:'+i+'" aria-expanded="'+open+'">'+monogram+(working?tr('正在思考'):tr('思考过程'))+svg('chevron-down',14)+'</button>'+
   (open?'<div class="prose thought">'+renderMarkdown(reason)+'</div>':'')+'</div>'
 }

 if(working&&!reason)out+='<span class="typing loop" role="status" aria-label="'+tr('正在生成')+'">'+monogram+'<svg viewBox="0 0 100 100" aria-hidden="true"><path pathLength="100" d="M11 73C30 64 63 33 64 18C65 4 46 11 35 25C17 48 17 83 49 82C72 81 89 52 83 44C77 35 64 46 58 56C41 86 59 103 93 62"/></svg></span>'
 return out+'<div class="prose answer" tabindex="0">'+renderMarkdown(text)+'</div>'+(m.error?'<div role="status" class="responseIssue">'+safe(localError(m.error))+'<button data-do="'+(m.text?'continueReply':'retry')+':'+i+'">'+tr(m.text?'继续生成':'重试')+'</button></div>':'')
}
