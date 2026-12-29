const {noteCategories,noteGroups}=require('./changelog.js')
function releaseMarkdown(data){
 const zh=noteGroups(data,'zh'),en=noteGroups(data,'en')
 for(const key of ['zh','en']){
  if(!Array.isArray(data[key])||!data[key].length||data[key].some(s=>typeof s!=='string'||!s.trim()||/[\r\n]/.test(s)))
   throw Error('Expected one translated change per line in '+key)
 }
 if(zh.length!==en.length||zh.some(({label,items},i)=>{
  const pair=noteCategories.find(([name])=>name===label)
  return !pair||pair[1]!==en[i].label||items.length!==en[i].items.length||
   [...items,...en[i].items].some(s=>!s.trim())
 }))throw Error('Use matching Chinese and English release categories and item counts')
 const section=(title,groups)=>['## '+title,...groups.map(({label,items})=>
  '### '+label+'\n\n'+items.map(s=>'- '+s).join('\n'))].join('\n\n')
 return section('简体中文',zh)+'\n\n'+section('English',en)
}
if(require.main===module)console.log(releaseMarkdown(require('./release.json')))
module.exports=releaseMarkdown
