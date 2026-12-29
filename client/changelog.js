const noteCategories=[
 ['新增','Added'],['优化','Changed'],['修复','Fixed'],
 ['移除','Removed'],['弃用','Deprecated'],['安全','Security']
]
function noteGroups(data,lang){
 lang=lang.startsWith('en')?'en':'zh'
 const labels=noteCategories.map(pair=>pair[lang==='en'?1:0])
 let lines=data[lang]
 if(!Array.isArray(lines)){
  const body=typeof data.body==='string'?data.body:''
  const sections=body.split(/^## (简体中文|English)\s*$/m)
  const index=sections.indexOf(lang==='en'?'English':'简体中文')
  const text=index<0?(sections[2]||body):sections[index+1]
  let heading=''
  lines=[]
  for(const raw of text.split(/\r?\n/)){
   const line=raw.trim()
   if(!line)continue
   if(line.startsWith('### ')&&labels.includes(line.slice(4))){heading=line.slice(4);continue}
   lines.push((heading?heading+' · ':'')+line.replace(/^[-*]\s+/,''))
  }
 }
 const groups=labels.concat('').map(label=>({label,items:[]}))
 for(const line of lines){
  if(typeof line!=='string'||!line.trim())continue
  const group=groups.find(g=>g.label&&line.startsWith(g.label+' · '))||groups.at(-1)
  group.items.push(group.label?line.slice(group.label.length+3):line)
 }
 return groups.filter(g=>g.items.length)
}
if(typeof module!=='undefined')module.exports={noteCategories,noteGroups}
