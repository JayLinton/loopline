"""Run last, after catalog.py, on the disposable test package."""
from emulator import launch, click, js, adb, shot
from features import page

try:
    launch()
    history='chats.map(c=>[c.id,c.messages.map(m=>m.text)])'
    before=js(history)
    assert any(messages for _,messages in before)
    assert js('providers.filter(p=>!p.removed).length===1 && !providers[1].removed')
    click('sidebar')
    page('settings')
    page('providers')
    page('provider:1')
    page('remove:1')
    page('removeOK:1')
    assert js('stack.map(f=>f.name).join("/")==="settings/providers" && !overlay.hidden && !preferred')
    assert js("""!sheet.querySelector('[data-do="provider:1"]')""")
    shot('providers-empty')
    page('provider:add')
    assert js('!!$("pname")')
    page('back')
    page('back')
    assert js('stack.at(-1).name==="settings" && sheet.innerText.includes("未选择")')
    launch()
    assert js('!preferred && !active.model && providers.every(p=>p.removed)')
    assert js(history)==before
    print('PASS last provider removed, add form accessible, default cleared, history preserved after restart')
finally:
    adb('forward','--remove','tcp:19897')
