"""Run after emulator.py on the disposable test package."""
from emulator import *
from xml.etree import ElementTree
import re

def page(name):
    click(name)
    time.sleep(.48)
    wait('!pageTransition')

def pick(pattern):
    for _ in range(10):
        time.sleep(.45)
        raw=adb('exec-out','uiautomator','dump','/dev/tty')
        try:
            root=ElementTree.fromstring(raw.split(b'</hierarchy>')[0]+b'</hierarchy>')
        except ElementTree.ParseError:
            continue
        for item in root.iter('node'):
            a=item.attrib
            if re.match(pattern,a['text'],re.I) and a['enabled']=='true':
                l,t,r,b=map(int,re.findall(r'\d+',a['bounds']))
                adb('shell','input','tap',str((l+r)//2),str((t+b)//2))
                return
    raise AssertionError([i.attrib.get('text') for i in root.iter('node')])

def test():
    launch()
    click('models')
    click('providers')
    click('provider:1')
    click('detail:5')
    click('field:reasoning')
    click('fieldPick:reasoning:max')
    click('saveName:5')
    click('saveProvider:1')
    assert js('modelSteps().includes("max")')
    click('provider:1')
    click('probe')
    wait('sheet.innerText.includes("已连接")')
    shot('probe08')
    js('closeAll()')
    click('message:1')
    shot('branch-menu08')
    click('branch:1')
    assert js('active.parent && active.messages.length===2 && !active.messages[1].saved')
    shot('fork08')
    js('handle("chat:"+active.parent)')
    click('message:1')
    js('closeAll();longMenu(document.querySelector(".bubble"))')
    click('branch:0')
    assert js('active.draft.includes("散步") && !active.messages.length')
    js('input.blur();handle("chat:"+active.parent)')
    time.sleep(.5)
    click('sidebar')
    page('settings')
    page('preferences')
    click('toggle:background')
    shot('preferences18')
    page('back')
    page('about')
    shot('about08')
    page('back')
    page('back')
    click('sidebar')
    time.sleep(.5)
    send('整理一条新路线')
    wait('!!job')
    adb('shell','input','keyevent','HOME')
    assert b'isForeground=true' in adb('shell','dumpsys','activity','services',pkg)
    time.sleep(2.3)
    assert b'isForeground=true' not in adb('shell','dumpsys','activity','services',pkg)
    adb('shell','am','start','-W','-n',pkg+'/app.mori.mobile.Main')
    wait('!job && active.messages.at(-1).text.includes("老街")')
    print('PASS: probe, branching, HOME and background reply')
    click('sidebar')
    page('settings')
    page('backup')
    shot('backup08')
    if js('skipKeys'):click('toggle:skipKeys')
    pwd='test-only-passphrase'
    fill('backupPass',pwd)
    fill('confirmPass',pwd)
    click('exportBackup')
    pick('^(Save|保存)$')
    wait('!transferring')
    assert js('$("backupStatus").innerText')=='备份已保存',js('sheet.innerText')
    js('active.title="changed";delete providers[1].customEfforts[5];persist()')
    for attempt in ['incorrect-password',pwd]:
        fill('backupPass',attempt)
        click('importBackup')
        pick('^Loopline-.*')
        wait('!transferring')
        if attempt!=pwd:
            assert js('active.title==="changed" && $("backupStatus").classList.contains("error")')
    wait('sheet.classList.contains("confirmImport") && !pageTransition')
    shot('restore08')
    click('confirmRestore')
    assert js('providers[1].customEfforts[5].includes("max")')
    assert js('active.title!=="changed" && active.messages.at(-1).text.includes("老街") && overlay.hidden')
    click('models')
    click('providers')
    click('provider:1')
    click('probe')
    wait('sheet.innerText.includes("已连接")')
    print('PASS: backup, wrong password, restore, credentials')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',18693),Mock) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        adb('reverse','tcp:18693','tcp:18693')
        adb('shell','pm','grant',pkg,'android.permission.POST_NOTIFICATIONS')
        try:test()
        finally:
            adb('reverse','--remove','tcp:18693')
            adb('forward','--remove','tcp:19897')
            server.shutdown()
