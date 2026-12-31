"""Run after emulator.py, with the disposable test package and loopback provider."""
from emulator import *
from features import page, pick

def test():
    launch()
    click('new')
    disable_search()
    send('json')
    wait('!job')
    js('active.messages[1].text="先前的答案";renderThread()')
    click('retry:1')
    wait('!job')
    assert js('active.messages[1].text==="OK" && !!document.querySelector(".versions")')
    click('version:1:prev')
    assert js('active.messages[1].text==="先前的答案"')
    launch()
    assert js('active.messages[1].text==="先前的答案"')
    click('version:1:next')
    assert js('active.messages[1].text==="OK"')
    js('active.messages[0].text="stop";renderThread()')
    click('retry:1')
    click('stop')
    assert js('active.messages[1].text==="OK" && active.messages[1].alternatives.length===1')
    print('PASS versions, restart, stop')
    click('attach')
    click('context')
    click('boundary:2')
    send('json')
    wait('!job')
    assert len(seen[-1][1]['messages'])==1
    js('longMenu(document.querySelector(".bubble"))')
    click('boundary:0')
    assert js('!active.start && active.messages.length===4')
    js('active.messages[0].text="长文".repeat(14500);renderThread()')
    assert js('!$("usage").hidden && outbound(active,4).map(m=>m.text).join("").length<1000')
    click('context')
    click('toggle:compress')
    assert js('outbound(active,4)[0].text.length===29000')
    click('toggle:compress')
    click('dismiss')
    js('active.messages[0].text="旧消息";active.messages[1].text="阅读示例\\n\\n".repeat(30);renderThread(true)')
    send('stop')
    wait('job && active.messages.at(-1).text.length>0')
    pos=js('scrollArea.scrollTop-=48;scrollArea.scrollTop')
    wait('!job')
    assert abs(js('scrollArea.scrollTop')-pos)<3
    print('PASS boundaries, auto-compression, detached scroll')
    content=r"""## 复利与时间

每年增长 $r$，经过 $n$ 年后，终值为

$$A=P(1+r)^n$$

~~~python
def future(p, r, n):
    return p * (1 + r) ** n
~~~

| 年数 | 金额 |
|---|---|
| 1 | 1,050 |
| 2 | 1,102.50 |

[查看资料](https://example.org/)"""
    js('active.messages=active.messages.slice(0,2);active.messages[0].text="怎么计算复利？";active.messages[1].text='+json.dumps(content)+';renderThread();scrollArea.scrollTop=0')
    wait('document.querySelectorAll(".katex").length===3 && !!document.querySelector(".hljs-keyword")')
    shot('reader15')
    click('wrap')
    assert js('!document.querySelector(".snippet.wrap")')
    click('expand')
    assert js('sheet.classList.contains("page") && !!sheet.querySelector("code")')
    click('back')
    js("""document.querySelector('.gridbox [data-do="expand"]').click()""")
    assert js('!!sheet.querySelector("table") && tableText(sheet.querySelector("table"),true).includes(\'"1,050"\')')
    click('back')
    js('document.querySelector(".answer a").click()')
    assert js('sheet.classList.contains("link") && stack.at(-1).id==="https://example.org/"')
    click('dismiss')
    click('message:1')
    click('inside')
    fill('inside','复利')
    assert js('sheet.querySelectorAll(".hit mark").length===2')
    js('sheet.querySelectorAll(".hit")[1].click()')
    wait('!!document.querySelector(".answer mark")')
    click('sidebar')
    fill('find','复利')
    assert js('!!$("chats").querySelector(".hit mark")')
    js('$("chats").querySelector(".hit").click()')
    wait('!!document.querySelector(".bubble mark")')
    print('PASS math, code, table, CSV serialization, link actions and both searches')
    click('sidebar')
    page('settings')
    page('preferences')
    click('toggle:haptics')
    page('back')
    assert js('!haptics')
    page('backup')
    fill('backupPass','test-only-passphrase')
    fill('confirmPass','test-only-passphrase')
    assert js('skipKeys')
    click('toggle:skipKeys')
    assert js('!skipKeys && !!$("backupPass").value')
    click('toggle:skipKeys')
    assert js('skipKeys && !!$("backupPass").value')
    click('exportBackup')
    pick('^(Save|保存)$')
    wait('!transferring')
    assert js('$("backupStatus").innerText')=='备份已保存'
    fill('backupPass','test-only-passphrase')
    click('importBackup')
    pick('^Loopline-.*loopline')
    wait('sheet.classList.contains("confirmImport") && !pageTransition')
    assert js('sheet.innerText.includes("重新填写密钥")')
    click('confirmRestore')
    launch()
    assert js('!haptics && providers[1].missingKey && providers[1].off && !preferred && active.messages[1].alternatives.length===1')
    print('PASS settings toggle, restore without credentials and version history')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',18693),Mock) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        adb('reverse','tcp:18693','tcp:18693')
        try:test()
        finally:
            server.shutdown()
            adb('reverse','--remove','tcp:18693')
            adb('forward','--remove','tcp:19897')
