from features import page
from emulator import launch, click, js, shot, adb, wait

try:
    launch()
    assert js('reportedEfforts({supported_reasoning_levels:[{effort:"none"},{effort:"low"},{effort:"high"},{effort:"xhigh"},{effort:"max"}]})')==['off','low','high','xhigh','max']
    assert js('reportedEfforts({capabilities:{effort:{low:{supported:true},high:{supported:true},medium:{supported:false}}}})')==['low','high']
    assert js('reportedEfforts({reasoning_efforts:["none","low","medium","high","xhigh"]})')==['off','low','medium','high','xhigh']
    assert js('reportedEfforts({thinking:false})')==[]
    assert js('reportedEfforts({capabilities:{effort:{high:{supported:true}},thinking:{types:{disabled:{supported:true},adaptive:{supported:true}}}}})')==['auto','off','high']
    assert js('newerVersion("v0.13.0") && !newerVersion("0.9.3") && !newerVersion(appVersion)')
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
    page('github')
    assert js('!!$("repo") && !Mori.setRepository("https://example.org/invalid")')
    page('back')
    js("push('update')")
    wait('!pageTransition')
    js('releaseResult(releaseId,"v0.12.1")')
    assert js('sheet.innerText.includes("发现新版本")')
    js('releaseResult(releaseId,"v"+appVersion)')
    assert js('sheet.innerText.includes("已是最新版本")')
    print("PASS capability parsing, about, release UI and version comparison")
finally:
    js('Mori.setRepository("")')
    adb('forward','--remove','tcp:19897')
