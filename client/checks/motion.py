"""Measure drawer frame callbacks and IME geometry on the installed emulator test build."""
import time, statistics
from emulator import launch, js, adb, shot, wait, click

def measure():
    return js("""(()=>{
      const b=document.querySelector('#composer').getBoundingClientRect()
      return [b.width,b.height,visibleHeight()-b.bottom].map(Math.round)
    })()""")

def center(selector):
    return js(f"""(()=>{{
        const r=document.querySelector('{selector}').getBoundingClientRect()
        return [r.x+r.width/2,r.y+r.height/2].map(n=>Math.round(n*devicePixelRatio))
    }})()""")

def drawer_checks():
    js("""window.flips=[];window.observeDrawer=new MutationObserver(()=>{
        const on=isSideOpen()
        if(on!==(flips.at(-1)??false))flips.push(on)
    });observeDrawer.observe(app,{attributes:true,attributeFilter:['class']})""")
    for i in range(10):
        x,y=('440','535') if i%2==0 else ('535','440')
        adb('shell','input','swipe',x,'780',y,'780','105')
    time.sleep(.35)
    assert js('observeDrawer.disconnect();flips')==[True,False]*5,js('flips')
    print('PASS: 10 consecutive direction changes')
    for selector in ['#find','.chatitem .title','#sideEnd','#veil']:
        click('sidebar')
        time.sleep(.4)
        x,y=center(selector)
        if selector=='#veil':x=1000
        adb('shell','input','swipe',str(x),str(y),str(x-88),str(y+14),'270')
        time.sleep(.45)
        assert js('!isSideOpen() && overlay.hidden'),selector
    click('sidebar')
    time.sleep(.4)
    for selector in ['.chatitem .ib','.chatitem .title']:
        x,y=map(str,center(selector))
        if selector.endswith('.ib'):adb('shell','input','tap',x,y)
        else:adb('shell','input','swipe',x,y,x,y,'690')
        wait('sheet.matches(".options") && !overlay.hidden')
        shot('history-menu' if selector.endswith('.ib') else 'history-press')
        assert js(f"""(()=>{{
          const b=sheet.getBoundingClientRect(),x={x}/devicePixelRatio,y={y}/devicePixelRatio
          return b.left<x && b.right>x && Math.min(Math.abs(b.top-y),Math.abs(b.bottom-y))<20
        }})()""")
        click('dismiss')
        time.sleep(.45)
    print('PASS: short close in four regions, tap and hold menus')

def main():
    launch()
    wait('!!document.querySelector("#model")')
    time.sleep(.8)
    intervals=[]
    for i in range(6):
        x,y=('140','820') if i%2==0 else ('820','140')
        js("""window.framesSeen=[];window.mark=performance.now()
        requestAnimationFrame(function record(t){
          if(t-mark<850){framesSeen.push(t);requestAnimationFrame(record)}
        });true""")
        adb('shell','input','swipe',x,'780',y,'780','350')
        time.sleep(.45)
        times=js('framesSeen')
        intervals.extend(b-a for a,b in zip(times,times[1:]) if b>a)
        print('open',js('isSideOpen()'))
        assert js('isSideOpen()')==(i%2==0)
        assert js('!app.matches(".dragging,.closing") && !document.querySelector("#main").style.transform')
    print('callbacks',len(intervals),'p50/p95/max ms', [round(v,1) for v in (statistics.median(intervals),statistics.quantiles(intervals,n=20)[18],max(intervals))])
    js('toBottom()')
    time.sleep(.3)
    before=measure()
    height=js('innerHeight')
    point=js("""(()=>{const b=input.getBoundingClientRect();return [b.x+35,b.y+10].map(v=>Math.round(v*devicePixelRatio))})()""")
    adb('shell','input','tap',*map(str,point))
    wait('app.classList.contains("ime") && visibleHeight()<750 && !app.classList.contains("keyboardMoving")')
    assert js('innerHeight')==height
    shot('keyboard')
    print('distance to latest',js('bottomGap()'))
    assert js("""bottomGap()<2 && $('thread').lastElementChild.getBoundingClientRect().bottom <= $('composer').getBoundingClientRect().top""")
    after=measure()
    print('composer w/h/gap',before,after)
    adb('shell','input','keyevent','BACK')
    assert before[:2]==after[:2] and after[2]>=18
    wait(f'!app.classList.contains("ime") && readingHeight===innerHeight && innerHeight==={height}')
    time.sleep(.35)
    assert measure()==before
    js("""$('thread').insertAdjacentHTML('afterbegin','<div style="height:1500px"></div>');scrollArea.scrollTop=500""")
    time.sleep(.3)
    pos=js("$('thread').firstElementChild.getBoundingClientRect().top")
    assert js('!followingLatest')
    adb('shell','input','tap',*map(str,point))
    wait('app.classList.contains("ime")')
    time.sleep(.6)
    assert abs(js("$('thread').firstElementChild.getBoundingClientRect().top")-pos)<2
    adb('shell','input','keyevent','BACK')
    wait('!app.classList.contains("ime")')
    time.sleep(.5)
    for x,y,duration,opened in [(140,190,520,False),(540,785,490,True),(730,485,490,False),(510,680,95,True),(760,590,95,False)]:
        adb('shell','input','swipe',str(x),'780',str(y),'780',str(duration))
        time.sleep(.55)
        assert js('isSideOpen()')==opened,(x,y,duration)
    print('PASS: short drag, quick flicks, keyboard dismissal')
    drawer_checks()
    click('settings')
    wait('document.getAnimations().some(a=>a.animationName==="pageIn")')
    shot('settings')
    assert js('sheet.offsetHeight===innerHeight && sheet.offsetWidth===innerWidth && !sheet.querySelector(".grab")')
    click('about')
    wait('document.getAnimations().some(a=>a.animationName==="pageBehind")')
    shot('about')
    assert js('sheet.querySelector(".nav svg").getBoundingClientRect().width===23')
    adb('shell','input','keyevent','BACK')
    wait('sheet.matches(".settings.page")')
    wait('!pageTransition')
    click('models:default')
    shot('settings-models')
    assert js("""[...sheet.querySelectorAll('.choice')].every(b=>{
      const mid=n=>{const r=n.getBoundingClientRect();return r.y+r.height/2}
      return Math.abs(mid(b.querySelector('.logo svg'))-mid(b.querySelector('.name')))<1
    })""")
    click('back')
    wait('sheet.matches(".settings.page") && !pageTransition')
    click('back')
    wait('overlay.hidden && !pageTransition')
    assert js('overlay.hidden && isSideOpen()')
    print('PASS: history position, settings, about, back navigation, model alignment')

if __name__=='__main__':
    try:main()
    finally:adb('forward','--remove','tcp:19897')
