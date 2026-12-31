"""Run on a disposable emulator after responses.py."""
from emulator import *
launch()
assert js('''(()=>{
 const p=providers[0]
 if(!p)return false
 p.responses=false
 if(canSearch("0.0"))throw Error("unexpected web")
 p.search={0:true}
 if(!canSearch("0.0"))throw Error("web metadata")
 p.search={0:false};p.responses=true
 if(canSearch("0.0"))throw Error("negative metadata")
 const pic="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
 for(let j=0;j<30;j++){
  const c=conversation(++uid,"Fixture "+j,"今天","","","0.0")
  for(let i=0;i<8;i++)c.messages.push({role:"me",text:"Question "+j+"-"+i,pic},{role:"ai",text:"Result "+i,model:"0.0"})
  chats.unshift(c)
 }
 choose(chats[0]);compression="recent";return persist()
})()''')
launch()
assert js('compression==="recent"&&messageCount(chats[3])===16&&!!chats[3].toJSON&&active.messages.length===16')
assert js('persist()')
launch()
assert js('chats[3].messages[0].text==="Question 26-0"&&chats[3].messages[0].pic.startsWith("data:image/")')
wait('$("rail").getBoundingClientRect().height>0')
time.sleep(.6)
js('''(()=>{const r=$('rail'),b=r.getBoundingClientRect();r.setPointerCapture=()=>{};r.hasPointerCapture=()=>true;const e={type:'pointerup',pointerId:1,clientY:b.top,stopPropagation(){}};r.onpointerdown(e);r.onpointerup(e)})()''')
wait('scrollArea.scrollTop<100')
click('zoom:0')
assert js('!!$("viewer")')
js('''(()=>{const v=$("viewer");v.setPointerCapture=()=>{};function event(id,x,y){return {type:'pointerup',pointerId:id,clientX:x,clientY:y,stopPropagation(){}}}
 v.onpointerdown(event(1,320,260));v.onpointermove(event(1,20,260));v.onpointerup(event(1,20,260))
 if(!v.querySelector("output").textContent.startsWith("2 /"))throw Error("swipe")
 v.onpointerdown(event(1,180,220));v.onpointerdown(event(2,220,220));v.onpointermove(event(2,280,220))
 if(!v.querySelector('[data-index="1"]').style.transform.includes('scale(2.5)'))throw Error("pinch")
 v.onpointermove(event(2,220,220));v.onpointerup(event(2,220,220));v.onpointerup(event(1,180,220))
 v.onpointerdown(event(1,120,250));v.onpointermove(event(1,120,480));v.onpointerup(event(1,120,480))
})()''')
wait('overlay.hidden && !$("viewer")')
js('push("settings")')
wait('!pageTransition')
js('push("backup")')
wait('!!$("backupSize")')
assert js('skipKeys&&Mori.backupBytes(true,true)<Mori.backupBytes(false,true)')
print('PASS lazy history, unchanged threads, photos, navigation, capability flags, strategy and backup options')
assert js("""(()=>{
 const p=providers[0],saved=p.limits
 p.limits={0:2048}
 const sample={model:'0.0',messages:Array.from({length:30},(_,i)=>({role:i%2?'ai':'me',text:"answer"+i+"a".repeat(290),origin:originFor('0.0')}))}
 sample.messages.push({role:'me',text:'latest',origin:originFor('0.0')})
 const test=key=>{compression=key;return outbound(sample,sample.messages.length)}
 const full=test('off'),excerpt=test('extract'),recent=test('recent')
 p.limits=saved
 return full.length===31&&recent.length<full.length&&recent.at(-1).text==='latest'&&excerpt[0].text.includes('Q:')&&sample.messages.length===31
})()""")
print('PASS compression, recent history and full context without modifying messages')
