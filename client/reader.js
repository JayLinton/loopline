const md=window.markdownit({html:false,breaks:true})
md.renderer.rules.table_open=()=>'<div class="table-scroll"><table>'
md.renderer.rules.table_close=()=>'</table></div>'
md.renderer.rules.image=(tokens,k)=>safe(tokens[k].content||tr('图片'))
md.renderer.rules.fence=(tokens,k)=>{
 const token=tokens[k]
 return '<div class="snippet"><div><span>'+safe(token.info.trim().split(/\s/)[0]||tr('代码'))+'</span>'+button('copyCode','copy',tr('复制代码'),16)+'</div><pre><code>'+safe(token.content)+'</code></pre></div>'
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
  out='<div class="trace"><button data-do="trace:'+i+'" aria-expanded="'+open+'">'+svg('brain',17)+(working?tr('正在思考'):tr('思考过程'))+svg('chevron-down',14)+'</button>'+
   (open?'<div class="prose thought">'+md.render(reason)+'</div>':'')+'</div>'
 }
 if(m.error)out+='<p class="failure">'+safe(localError(m.error))+'</p>'
 if(working&&!reason)out+='<span class="typing"><b></b><b></b><b></b></span>'
 return out+'<div class="prose answer" tabindex="0">'+md.render(text)+'</div>'
}
