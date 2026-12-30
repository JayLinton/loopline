"""Run only against a disposable emulator with a TestBuild APK."""
from emulator import launch, js, wait, fill, click, shot, adb
import time

def tap(selector):
    x,y=js(f"""(()=>{{const b=document.querySelector('{selector}').getBoundingClientRect();
        return [b.left+b.width/2,b.top+b.height/2].map(n=>Math.round(n*devicePixelRatio))}})()""")
    adb('shell','input','tap',str(x),str(y))

try:
    launch()
    wait('launchComplete')
    js("""language='zh-CN';applyLanguage();chats=[];renderSide()
    providers[0]={models:['deepseek-chat'],name:'Test',protocol:'openai',endpoint:'https://example.invalid',selected:new Set([0])}
    for(const n of [30,3,8]){
      const c=conversation(++uid,'杭州周末旅行计划 · '+n,'今天','','','0.0')
      c.updated=Date.now()-n*86400000
      for(let i=1;i<=n;i++)c.messages.push({role:'me',text:'第 '+i+' 天适合去哪里？'},
        {role:'ai',text:'可以从北山街出发，沿着湖岸散步。傍晚走到断桥，看看夕阳映在水面上的颜色。'.repeat(3),model:'0.0'})
      chats.unshift(c)
    }
    choose(chats[0]);true""")
    for i in range(3):
        js(f'choose(chats[{i}]);true')
        wait('$("rail").offsetHeight>0 && bottomGap()<5')
        time.sleep(.45)
        metrics=js("""(()=>{const t=$('rail').firstChild, last=t.lastChild;
         return [Math.abs(parseFloat(getComputedStyle(t,'::after').top)-parseFloat(getComputedStyle(last).top)),
          $('composer').getBoundingClientRect().top-Array.from(document.querySelectorAll('#thread .actions')).pop().getBoundingClientRect().bottom]})()""")
        print('Rail offset / composer gap',metrics)
        assert metrics[0]<1 and metrics[1]>20
        if not i:shot('navigation232')
        js("""(()=>{const r=$('rail'),b=r.getBoundingClientRect();r.setPointerCapture=()=>{};r.hasPointerCapture=()=>true;
         const e={type:'pointerup',pointerId:1,clientY:b.top,stopPropagation(){}};r.onpointerdown(e);r.onpointerup(e)})()""")
        wait('scrollArea.scrollTop<100')
    js('sidebar(true)')
    time.sleep(.45)
    initial=js('$("find").offsetWidth')
    tap('#find')
    wait('app.classList.contains("searching") && $("side").offsetWidth>=innerWidth-1')
    time.sleep(.5)
    print('Search width and keyboard',initial,js('[$("find").offsetWidth,keyboard]'))
    assert js('$("find").offsetWidth')>initial
    fill('find','第 2 天')
    wait('document.querySelectorAll(".historyHit mark").length===3')
    shot('search232')
    click('clearFind')
    assert js('!$("find").value&&document.activeElement===$("find")')
    click('exitFind')
    wait('!app.classList.contains("searching") && app.classList.contains("drawer")')
    time.sleep(.5)
    tap('#find')
    wait('app.classList.contains("searching")')
    js('moriBack()')
    wait('!app.classList.contains("searching") && app.classList.contains("drawer")')
    time.sleep(.5)
    tap('#find')
    wait('app.classList.contains("searching")')
    fill('find','第 2 天')
    time.sleep(.45)
    tap('.historyHit')
    wait('!app.classList.contains("drawer") && !!document.querySelector("#thread mark")')
    wait('!keyboard')
    print('PASS navigation, full-width search, back, clear and jump')
finally:
    adb('forward','--remove','tcp:19897')
