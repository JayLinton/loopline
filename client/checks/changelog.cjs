const assert=require('node:assert/strict')
const markdown=require('../release-notes.cjs')
const {noteGroups}=require('../changelog.js')
const labels={zh:['新增','优化','修复','移除','弃用','安全'],en:['Added','Changed','Fixed','Removed','Deprecated','Security']}
const all={}
for(const lang of ['zh','en'])all[lang]=labels[lang].map(s=>s+' · '+s+' test').reverse()
for(const data of [all,require('../release.json')]){
 const body=markdown(data).replaceAll('\n','\r\n')
 for(const lang of ['zh','en']){
  const groups=noteGroups(data,lang)
  assert.deepEqual(noteGroups({body},lang),groups)
  assert.deepEqual(noteGroups(data,lang==='zh'?'zh-CN':'en-US'),groups)
  if(data===all)assert.deepEqual(groups.map(g=>g.label),labels[lang])
 }
}
assert.throws(()=>markdown({zh:['其他 · a'],en:['Other · b']}))
assert.throws(()=>markdown({zh:['新增 · a'],en:['Changed · b']}))
assert.throws(()=>markdown({zh:['修复 · a','修复 · c'],en:['Fixed · b']}))
assert.deepEqual(noteGroups({body:'- Legacy note'},'zh'),[{label:'',items:['Legacy note']}])
console.log('PASS bilingual releases, six categories, ordering, legacy text and validation')
