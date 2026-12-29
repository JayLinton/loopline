"""Run after responses.py on the disposable test package."""
from emulator import *
from features import page

def preference(mode):
    click('sidebar')
    page('settings')
    page('preferences')
    click('filter:startup')
    assert js('!sheet.querySelector("select") && $("filterMenu").querySelector("[aria-selected=true]").dataset.do==="startup:"+startup')
    js('moriBack()')
    assert js('!$("filterMenu") && $("startup").ariaExpanded==="false"')
    click('filter:startup')
    shot('startup-menu-'+mode)
    click('startup:'+mode)
    assert js('!$("filterMenu") && $("startup").querySelector(".value").textContent===tr(startupLabels[startup])')
    assert js('JSON.parse(Mori.load()).startup')==mode

def run():
    launch()
    assert js('startup==="last" && active.messages.length===4 && providers[0].responses')
    assert js('!window.hljs && !window.katex')
    click('models')
    click('family:0')
    assert js('$("choices-0").hidden && $("provider-0").ariaExpanded==="false"')
    click('family:0')
    assert js('!$("choices-0").hidden && $("provider-0").ariaExpanded==="true"')
    click('dismiss')
    js('active.draft="remember me";persist()')
    cid=js('active.id')
    preference('welcome')
    shot('startup0222')
    js('''const legacy=JSON.parse(Mori.load())
        legacy.providers[0].protocol="responses"
        delete legacy.providers[0].responses
        legacy.chats.find(c=>c.id===active.id).messages[0].origin=JSON.stringify(["0",providers[0].endpoint,"responses"])
        validateBackup(legacy)
        if(!Mori.save(JSON.stringify(legacy),""))throw Error("fixture")''')
    launch()
    assert js('!!document.querySelector(".welcome") && !active.draft && !active.messages.length')
    assert js('!markdown')
    assert js('providers[0].protocol==="openai" && providers[0].responses===true')
    assert js('chats.find(c=>c.messages.length).messages[0].origin===originFor("0.0")')
    assert js('persist()')
    count=js('chats.length')
    launch()
    assert js('chats.length')==count
    js(f'choose(chats.find(c=>c.id==={cid}))')
    preference('last')
    launch()
    assert js('active.id')==cid and js('input.value==="remember me"')
    example='$$x^2$$\n\n```python\nreturn 3\n```'
    js('active.messages[1].text='+json.dumps(example)+';renderThread()')
    wait('!!document.querySelector(".katex") && !!document.querySelector(".hljs-keyword")')
    print('PASS startup modes, draft, group, legacy provider and history, math and highlighting')

if __name__=='__main__':
    try:run()
    finally:adb('forward','--remove','tcp:19897')
