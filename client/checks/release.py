from features import page
from emulator import launch, click, js, shot, adb, wait, pkg
import time

def external(action,path):
    # Android's activity summary redacts URL paths. Check the new transition instead.
    def transitions():
        return adb('logcat','-b','system','-d','-t','500','WindowManagerShell:V','*:S').splitlines()
    old=set(transitions())
    click(action)
    expected=('capturedLink='+('https://loopline.thelinai.com' if action=='website' else 'https://github.com/JayLinton/loopline'+path)+' ').encode()
    for _ in range(20):
        time.sleep(.15)
        if any(expected in line and pkg.encode() in line for line in set(transitions())-old):
            break
    else:raise AssertionError(action)
    time.sleep(.6)
    adb('shell','am','start','-W','-n',pkg+'/app.mori.mobile.Main')
    wait('!document.hidden && !pageTransition')
    assert js('stack.at(-1).name==="about"')

try:
    launch()
    js('language="zh-CN";applyLanguage()')
    assert js('reportedEfforts({supported_reasoning_levels:[{effort:"none"},{effort:"low"},{effort:"high"},{effort:"xhigh"},{effort:"max"}]})')==['off','low','high','xhigh','max']
    assert js('reportedEfforts({capabilities:{effort:{low:{supported:true},high:{supported:true},medium:{supported:false}}}})')==['low','high']
    assert js('reportedEfforts({reasoning_efforts:["none","low","medium","high","xhigh"]})')==['off','low','medium','high','xhigh']
    assert js('reportedEfforts({thinking:false})')==[]
    assert js('reportedEfforts({capabilities:{effort:{high:{supported:true}},thinking:{types:{disabled:{supported:true},adaptive:{supported:true}}}}})')==['off','high']
    assert js('newerVersion("v1.0.0") && newerVersion("1.0.1") && !newerVersion("0.22.0") && !newerVersion(appVersion)')
    click('sidebar')
    shot('drawer11')
    page('settings')
    assert not js('sheet.innerText.includes("数据与隐私")')
    page('about')
    shot('about111')
    assert js('sheet.querySelector(".i-github use").getBBox().width>0 && !Object.hasOwn(brands,"github")')
    js("theme='dark';applyLook()")
    shot('about111-dark')
    js("theme='light';applyLook()")
    assert js('!sheet.innerText.includes("支持的接口") && sheet.innerText.indexOf("检查更新")<sheet.innerText.indexOf("更新日志")')
    assert js('sheet.innerText.includes("官网") && !sheet.innerText.includes("数据与隐私")')
    external('website','')
    external('github','')
    click('checkUpdate')
    assert js('stack.at(-1).name==="about"')
    wait('!checking')
    print('Live release check',js('latest.version || "offline"'))
    js('releaseResult(releaseId,JSON.stringify({version:"1.0.1",date:"2027-01-03T00:00:00Z",body:"- Sample note"}))')
    assert js('sheet.innerText.includes("发现新版本") && sheet.innerText.includes("1.0.1")')
    shot('available16')
    click('changes')
    assert js('$("notesList").innerText.includes("Sample note")')
    js('moriBack()')
    assert js('!$("notesDrawer") && sheet.classList.contains("about") && !sheet.inert')
    js('releaseResult(releaseId,"{}")')
    assert js('sheet.innerText.includes("点按重试")')
    click('checkUpdate')
    wait('!checking')
    js('releaseResult(releaseId,JSON.stringify({version:appVersion}))')
    assert js('sheet.innerText.includes("已是最新版本")')
    click('changes')
    assert js('$("notesList").querySelector("time").dateTime===bundledNotes.date')
    assert js('Array.from($("notesList").querySelectorAll("h3"),h=>h.innerText).join()===noteGroups(bundledNotes,"zh").map(g=>g.label).join()')
    shot('notes19')
    click('hideNotes')
    js('language="en";applyLanguage();drawSheet()')
    assert js('sheet.innerText.includes("Website") && !sheet.innerText.includes("Data & privacy")')
    click('changes')
    assert js('Array.from($("notesList").querySelectorAll("h3"),h=>h.innerText).join()===noteGroups(bundledNotes,"en").map(g=>g.label).join()')
    shot('notesEn19')
    click('hideNotes')
    js('language="zh-CN";applyLanguage();drawSheet()')
    click('changes')
    external('allNotes','/releases')
    click('hideNotes')
    print("PASS capability parsing, about, release UI and version comparison")
finally:
    adb('forward','--remove','tcp:19897')
