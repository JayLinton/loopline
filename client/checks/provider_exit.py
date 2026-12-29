"""Run after responses.py against the disposable test package."""
from emulator import *
from features import page

def confirm(discard=False):
    wait('$("providerConfirm")?.open')
    click('discardProvider' if discard else 'keepEditing')
    wait('!$("providerConfirm") && !pageTransition')

def run():
    launch()
    sample="""- **百度网址**：`https://www.baidu.com`
- 资料：https://example.org/doc?a=1&b=2，继续。
- [示例](https://example.org)
- [`https://label.example`](https://target.example)
- `curl https://example.org`

~~~
https://example.org
~~~"""
    js('language="zh-CN";applyLanguage();active.messages[1].text='+json.dumps(sample)+';renderThread();scrollArea.scrollTop=0')
    assert js('[...document.querySelectorAll(".answer")[0].querySelectorAll("a")].map(a=>a.href)')==[
        'https://www.baidu.com/','https://example.org/doc?a=1&b=2','https://example.org/','https://target.example/']
    assert js('!document.querySelector(".answer pre a, .answer code a")')
    for theme, color in [('dark','rgb(141, 188, 255)'),('light','rgb(48, 104, 193)')]:
        js(f'theme="{theme}";applyLook()')
        assert js('getComputedStyle(document.querySelector(".answer a")).textDecorationLine')=='none'
        assert js('getComputedStyle(document.querySelector(".answer a")).color')==color
    shot('url0226')
    js('document.querySelector(".answer a").click()')
    assert js('stack.at(-1).name==="link" && stack.at(-1).id==="https://www.baidu.com/" && !!sheet.querySelector("[data-do=copyPage]")')
    click('dismiss')
    js('push("provider","add")')
    fill('pname','Draft')
    click('dismiss')
    confirm()
    assert js('$("pname").value==="Draft"')
    fill('token','temporary')
    js('$("shade").click()')
    confirm(True)
    assert js('overlay.hidden && !Mori.load().includes("temporary")')
    click('sidebar')
    page('settings')
    page('providers')
    page('preset:0')
    page('back')
    assert js('stack.at(-1).name==="providers" && !$("providerConfirm")')
    page('provider:add')
    fill('pname','Draft')
    page('presets')
    click('preset:1')
    confirm()
    page('back')
    assert js('$("pname").value==="Draft"')
    click('back')
    confirm(True)
    page('provider:0')
    old=js('providers[0].label')
    js('$("pname").focus()')
    fill('pname','Modified')
    click('back')
    assert js('document.activeElement===$("providerTitle") && !$("providerConfirm").querySelector("button:focus-visible")')
    shot('provider-exit')
    confirm()
    assert js('$("pname").value==="Modified"')
    fill('pname',old)
    page('back')
    assert js('stack.at(-1).name==="providers"')
    page('provider:0')
    click('responses')
    js('moriBack()')
    wait('$("providerConfirm")?.open')
    js('moriBack()')
    wait('!$("providerConfirm")')
    assert js('!stack.at(-1).draft.responses')
    click('back')
    confirm(True)
    assert js('providers[0].responses && stack.at(-1).name==="providers"')
    page('provider:0')
    page('detail:0')
    fill('alias','Alias')
    page('saveName:0')
    click('back')
    confirm()
    page('saveProvider:0')
    assert js('!$("providerConfirm") && stack.at(-1).name==="providers" && providers[0].aliases[0]==="Alias"')
    print('PASS links, back, cancel, backdrop, preset, revert, discard, model settings and save')

if __name__=='__main__':
    try:run()
    finally:adb('forward','--remove','tcp:19897')
