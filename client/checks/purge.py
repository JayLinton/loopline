"""Use only the disposable emulator test build, after library.py."""
from emulator import launch, click, js, shot, adb, wait
from features import page

try:
    launch()
    assert js('!trash.length')
    js('''for(const name of ["周末散步路线","读书笔记","旅行清单"])trash.push({...conversation(++uid,name,tr("今天"),"","",preferred),deletedAt:Date.now()})
        persist()''')
    click('sidebar')
    page('settings')
    page('trash')
    depth=js('stack.length')
    before=js('Mori.load()')
    click('purge:all')
    assert js('$("purgeConfirm").open && $("purgeMessage").innerText.includes("3") && sheet.classList.contains("trash")')
    assert js('stack.length')==depth
    shot('emptyTrash19')
    click('cancelPurge')
    wait('!$("purgeConfirm")')
    assert js('Mori.load()')==before
    click('purge:all')
    adb('shell','input','keyevent','KEYCODE_BACK')
    wait('!$("purgeConfirm")')
    assert js('stack.length')==depth and js('Mori.load()')==before
    item=js('trash[1].title="Test <b>1</b>";trash[1].id')
    click('purge:'+str(item))
    assert js('!$("purgeMessage").querySelector("b") && $("purgeMessage").textContent.includes("<b>1</b>")')
    click('purgeOK')
    assert js(f'trash.length===2 && !trash.some(c=>c.id==={item})')
    js('theme="dark";language="en";applyLook();applyLanguage();drawSheet()')
    wait('sheet.innerText.includes("Empty Trash")')
    click('purge:all')
    assert js('$("purgeMessage").innerText.includes("2 items")')
    wait('$("purgeConfirm")?.open && $("purgeConfirm").offsetWidth>0')
    shot('emptyTrashEn19')
    click('purgeOK')
    assert js('!trash.length && !!sheet.querySelector(".emptyBin") && sheet.classList.contains("trash")')
    assert js('stack.length')==depth
    launch()
    assert js('!trash.length && !JSON.parse(Mori.load()).trash.length')
    print('PASS inline confirmation, cancel, system back, targeted removal, clear and relaunch')
finally:
    adb('forward','--remove','tcp:19897')
