// node directory.cjs build/live-models.json
// Keep one line per model so Android can skip unrelated entries without parsing them.
const fs=require('node:fs')
const {data}=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
const rows=new Map(),aliases=new Map()
const key=v=>typeof v==='string'&&v.length<=256?v.trim().toLowerCase():''
for(const m of data){
 const id=key(m.id)
 if(!id||/[\t\r\n]/.test(id))continue
 const name=typeof m.name==='string'?m.name.trim().slice(0,128):''
 const steps=m.reasoning?.efforts
 const entry={name,modalities:m.modalities,steps:steps?.length?steps:m.reasoning?.supported===false?[]:undefined}
 rows.set(id,JSON.stringify(entry))
 for(const value of m.aliases||[]){
  const alias=key(value)
  if(alias&&!/[\t\r\n]/.test(alias)&&!aliases.has(alias))aliases.set(alias,id)
 }
}
if(rows.size<1000)throw Error('Incomplete catalog')
for(const [alias,id] of aliases)if(!rows.has(alias))rows.set(alias,rows.get(id))
fs.writeFileSync('vendor/modelinfo.tsv',Array.from(rows,([id,row])=>id+'\t'+row+'\n').join(''))
console.log(rows.size,'model IDs and aliases')
