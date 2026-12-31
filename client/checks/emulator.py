"""Run against the disposable Android emulator and the installed -TestBuild APK."""
import os, json, subprocess, time, threading, urllib.request, websocket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

pkg='app.mori.mobile.test'
sdk=Path(os.environ.get('ANDROID_HOME',Path(os.environ['LOCALAPPDATA'])/'Android/Sdk'))
serial=os.environ['ANDROID_SERIAL']
assert serial.startswith('emulator-')
def adb(*args):
    return subprocess.check_output([str(sdk/'platform-tools/adb.exe'),'-s',serial,*args]).strip()
seen=[]
refreshed=False
models=['openai/gpt-4o','Claude-3.5-Sonnet','DeepSeek-R1','Qwen3-32B','kimi-k2','gemini-2.5-pro','GLM-4.5','grok-3','meta-llama/Llama-3','MiniMax-M2','Mistral-Large','doubao-pro','o3-mini']
badges=['openai','claude','deepseek','qwen','kimi','gemini','zhipu','grok','meta','minimax','mistral','doubao','openai']
class Mock(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def reply(self, mime='application/json',status=200):
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.end_headers()
    def auth(self):
        return self.headers.get('Authorization')=='Bearer test-only-'+self.path.split('/')[1]
    def do_GET(self):
        if not self.auth(): return self.reply(status=401)
        assert self.path.endswith('/v1/models')
        self.reply()
        catalog=['Echo','Atlas Mini','Atlas'] if refreshed else ['Atlas','Atlas Mini','Atlas','Echo']
        catalog+=models
        self.wfile.write(json.dumps(dict(data=[dict(id=v,supported_reasoning_levels=[dict(effort=e) for e in ('low','medium','high')]) if v=='DeepSeek-R1' else dict(id=v) for v in catalog])).encode())
    def do_POST(self):
        if not self.auth(): return self.reply(status=401)
        body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        seen.append((self.path,body))
        content=body['messages'][-1]['content']
        if content=='json':
            self.reply()
            self.wfile.write(b'{"choices":[{"message":{"content":"OK","reasoning":"JSON test"}}],"usage":{"prompt_tokens":9,"completion_tokens":12}}')
            return
        self.reply('text/event-stream')
        if content.startswith('整理'):
            for delta in [dict(reasoning_content='先按光线和路程排序，'),dict(reasoning_content='把湖边留给傍晚。'),dict(content='## 周末散步路线\n\n1. **老街**，沿石板路走到桥头。\n2. **湖边**，在日落前抵达。\n\n'),dict(content='> 沿湖步道适合慢慢走。\n\n| 地点 | 时间 |\n|---|---|\n| 老街 | 16:00 |\n| 湖边 | 17:30 |\n\n```python\nprint("日落")\n```')]:
                self.wfile.write(('data: '+json.dumps(dict(choices=[dict(delta=delta)]))+'\n\n').encode())
                self.wfile.flush()
                time.sleep(.35)
            self.wfile.write(b'data: [DONE]\n\n')
            return
        try:
            for part in ['**可以。**\n\n','风从湖面吹过，','树影落在石阶上。']:
                self.wfile.write(('data: '+json.dumps(dict(choices=[dict(delta=dict(content=part))]))+'\n\n').encode())
                self.wfile.flush()
                time.sleep(1 if content=='stop' else .12)
            self.wfile.write(b'data: [DONE]\n\n')
        except ConnectionError: pass

def launch():
    global ws
    adb('shell','am','force-stop',pkg)
    adb('shell','am','start','-W','-n',pkg+'/app.mori.mobile.Main')
    pid=adb('shell','pidof',pkg).decode()
    adb('forward','tcp:19897','localabstract:webview_devtools_remote_'+pid)
    for _ in range(50):
        try:
            data=json.load(urllib.request.urlopen('http://127.0.0.1:19897/json/list',timeout=1))
            ws=websocket.create_connection(data[0]['webSocketDebuggerUrl'],suppress_origin=True,timeout=30)
            break
        except Exception:time.sleep(.2)
    else: raise RuntimeError('Test WebView unavailable')
    wait('document.querySelector("#bar button")!=null')

def js(expr):
    ws.send(json.dumps(dict(id=1,method='Runtime.evaluate',params=dict(expression=expr,returnByValue=True))))
    while True:
        res=json.loads(ws.recv())
        if 'id' in res:break
    obj=res['result']
    if 'exceptionDetails' in obj: raise RuntimeError(expr,obj['result'].get('description'))
    return obj['result'].get('value')
def wait(expr):
    for _ in range(90):
        if js(expr):return
        time.sleep(.12)
    raise AssertionError((expr,js('document.body.innerText.slice(-350)')))
def click(act):
    js(f"""document.querySelector('[data-do="{act}"]:not(:disabled)').click()""")
def disable_search():
    click('attach')
    if js("canSearch(active.model)"):
        click('toggle:web')
    else:
        assert js('sheet.querySelector(`[data-do="toggle:web"]`).disabled')
    click('dismiss')
    assert js('(!canSearch(active.model)||!active.web) && !$("searchOn")')
def strength(mode):
    assert js('!sheet.querySelector(".effortLabels") && !modelSteps().includes("auto")')
    assert js(f'modelSteps().includes("{mode}")')
    js(f"""$("effortRange").value=modelSteps().indexOf("{mode}");$("effortRange").dispatchEvent(new Event("input"))""")
    assert js('$("effortTitle").textContent===$("effort").textContent')
    click('dismiss')

def fill(key,value):
    js(f"""document.getElementById('{key}').value={json.dumps(value)};document.getElementById('{key}').dispatchEvent(new Event('input'));true""")
def shot(name):
    time.sleep(.65)
    subprocess.run([str(sdk/'platform-tools/adb.exe'),'-s',serial,'exec-out','screencap','-p'],stdout=open('build/'+name+'.png','wb'),check=True)
def add(name,route):
    if not js('!!document.querySelector(\'[data-do="provider:add"]\')'):
        click('providers')
        wait('!pageTransition && stack.at(-1)?.name==="providers"')
    click('provider:add')
    wait('!pageTransition && !!$("pname")')
    fill('pname',name)
    fill('endpoint','http://127.0.0.1:18693/'+route+'/v1/')
    if route=='alpha':
        fill('token','invalid')
        click('fetchModels')
        wait('document.querySelector(".failure")?.innerText.includes("401")')
    fill('token','test-only-'+route)
    click('fetchModels')
    wait('!!document.querySelector("#findModels")')
    assert js('Array.from(document.querySelectorAll(".available [data-brand]"),n=>n.dataset.brand)')==['generic']*3+badges
    assert js('Array.from(document.querySelectorAll(".available use")).every(n=>n.getBBox().width>0)')
    click('checkModel:3')
    click('checkModel:5')
    js('$("available").scrollTop=156')
    shot('catalog')
    click('checkModel:3')
    click('checkModel:5')
    fill('findModels','Atlas')
    assert js('document.querySelectorAll(".available").length')==2
    click('toggleAll')
    if route=='beta':
        fill('findModels','')
        click('checkModel:3')
        click('checkModel:5')
        click('checkModel:7')
    click('confirmSelection')
    if route=='beta':assert js('!!document.querySelector(".picked [data-brand=kimi]")')
    click('saveProvider:add')
    assert js('!Mori.load().includes("test-only")')
def send(text):
    fill('prompt',text)
    click('send')

def run():
    global refreshed
    adb('shell','pm','clear',pkg)
    launch()
    assert js("languageMode==='auto' && language===Mori.systemLanguage()")
    js("languageMode='zh-CN';language=resolveLanguage();applyLanguage();renderSide();renderBar();renderThread();persist()")
    add('云端一号','alpha')
    assert js('active.web && !$("searchOn")')
    disable_search()
    click('effort')
    strength('high')
    send('把「今天风很大」写得更有画面感。')
    wait('!job && document.querySelector(".prose").innerText.includes("石阶")')
    assert seen[-1][0]=='/alpha/v1/chat/completions' and seen[-1][1]['reasoning_effort']=='high'
    shot('chat')
    click('sidebar')
    click('theme')
    click('sidebar')
    shot('night')
    click('sidebar')
    click('theme')
    click('sidebar')
    click('models')
    click('providers')
    add('备用线路','beta')
    click('back')
    assert js('document.querySelectorAll(".family").length')==2
    assert js('[...document.querySelectorAll(".family h3 button")].map(b=>b.ariaExpanded)')==['true','false']
    shot('models')
    assert js('sheet.classList.contains("dropdown") && Math.abs(sheet.getBoundingClientRect().top-document.querySelector("#model").getBoundingClientRect().bottom-8)<2')
    fill('filter','备用线路')
    assert js('!!document.querySelector("#choices-1 .choice").offsetHeight')
    assert js('document.querySelectorAll(".family").length')==1
    fill('filter','')
    js('document.querySelector("#results").insertAdjacentHTML("beforeend",document.querySelector(".family").outerHTML.repeat(12))')
    assert js('document.querySelector("#results").scrollHeight>document.querySelector("#results").clientHeight && sheet.getBoundingClientRect().bottom<=innerHeight-safeBottom')
    fill('filter','')
    assert js('$("choices-1").hidden')
    click('family:1')
    assert js('!$("choices-1").hidden')
    click('pick:1.5')
    assert js('$("model").querySelector("[data-brand]").dataset.brand')=='deepseek'
    click('models')
    assert js('$("choices-0").hidden && !$("choices-1").hidden')
    click('family:1')
    assert js('$("choices-1").hidden && $("provider-1").ariaExpanded==="false"')
    click('family:1')
    assert js('!$("choices-1").hidden && $("provider-1").ariaExpanded==="true"')
    click('family:0')
    assert js('!$("choices-0").hidden && !$("choices-1").hidden')
    click('family:0')
    assert js('$("choices-0").hidden && !$("choices-1").hidden')
    assert js('!sheet.querySelector(".family h3 .logo") && !!sheet.querySelector(".choice .logo")')
    shot('switcher')
    click('pick:1.0')
    assert js('document.querySelector("#model").innerText')=='Atlas'
    assert js('currentLevel()')=='medium'
    click('effort')
    strength('low')
    send('json')
    wait('!job && active.messages.at(-1).text==="OK"')
    assert seen[-1][0]=='/beta/v1/chat/completions' and seen[-1][1]['reasoning_effort']=='low'
    assert len(seen[-1][1]['messages'])==3
    ws.close()
    launch()
    assert js('currentLevel()')=='low' and js('active.messages.length')==4
    click('models')
    click('family:0')
    click('pick:0.0')
    assert js('currentLevel()')=='high'
    send('stop')
    wait('job && job.msg.text.length>0')
    partial=js('(()=>{const s=job.msg.text;document.querySelector(\'[data-do="stop"]\').click();return s})()')
    assert partial.startswith('**可以。**') and '树影' not in partial
    time.sleep(1.2)
    assert js('!job && active.messages.at(-1).text')==partial
    click('sidebar')
    click('theme')
    click('sidebar')
    refreshed=True
    click('models')
    click('providers')
    click('provider:0')
    assert js('document.querySelector("#token").value')==''
    click('fetchModels')
    wait('!!document.querySelector("#findModels")')
    assert js('document.querySelectorAll(".available [aria-checked=true]").length')==2
    js('$("available").scrollTop=156')
    shot('catalog-night')
    click('confirmSelection')
    click('saveProvider:0')
    assert js('modelName(active.model)==="Atlas" && currentLevel()==="high"')
    click('provider:0')
    click('remove:0')
    click('removeOK:0')
    assert js('stack.at(-1).name==="providers" && !overlay.hidden && preferred.startsWith("1.")')
    assert js('!sheet.querySelector(\'[data-do="provider:0"]\')')
    click('dismiss')
    assert js('active.model==="" && active.messages.length===6')
    click('models')
    click('family:1')
    click('pick:1.0')
    click('new')
    disable_search()
    click('new')
    assert js('active.web && !$("searchOn")')
    click('models')
    click('pick:1.1')
    if js('active.web'):disable_search()
    for mode,expected in [('off','none'),('medium','medium')]:
        click('effort')
        strength(mode)
        assert js('$("effort").textContent===levels[currentLevel()].label && !$("effort").childElementCount')
        n,a,b,e=js('activity[dateKey(new Date())]')
        send('json')
        wait('!job && active.messages.at(-1).text==="OK"')
        assert js('activity[dateKey(new Date())]')==[n+1,a+9,b+12,e]
        assert seen[-1][1]['model']=='Atlas Mini'
        assert seen[-1][1].get('reasoning_effort')==expected
    click('models')
    click('pick:1.0')
    assert js('currentLevel()')=='low'
    click('sidebar')
    click('theme')
    click('sidebar')
    click('new')
    disable_search()
    click('models')
    click('pick:1.5')
    click('effort')
    assert js('$("effortRange").max==="2"')
    shot('three')
    strength('medium')
    send('整理一条周末散步路线')
    wait('!!job && !!document.querySelector(".thought")')
    wait('!job && !!document.querySelector(".trace")')
    assert js('active.messages[1].reason.includes("傍晚")')
    assert js('["h2","ol","strong","blockquote","table","pre code"].every(x=>document.querySelector(".answer "+x))')
    assert js('document.querySelector(".answerCount").innerText.includes("≈")')
    click('message:1')
    assert js("""!sheet.querySelector('[data-do^="copy:"],[data-do^="retry:"]') && sheet.querySelectorAll('[data-do^="save:"]').length===1 && !!sheet.querySelector('[data-do^="selectText:"]')""")
    js('closeAll()')
    click('trace:1')
    js('scrollArea.scrollTop=0')
    shot('reading')
    adb('shell','input','swipe','150','940','150','940','720')
    wait('sheet.classList.contains("message")&&!overlay.hidden')
    shot('popup')
    click('selectText:1')
    wait('overlay.hidden && !!document.querySelector(".answer.selecting") && !getSelection().isCollapsed')
    shot('selection')
    click('selectAll')
    assert js('getSelection().toString().includes("老街")')
    adb('shell','input','keyevent','BACK')
    wait('!selectionRoot && getSelection().isCollapsed')
    time.sleep(.45)
    adb('shell','input','swipe','140','780','870','780','350')
    wait('isSideOpen()')
    shot('aside')
    click('fold:today')
    wait('$("bucket-today").hidden')
    click('fold:today')
    assert js('!$("bucket-today").hidden')
    assert js('document.querySelector("#side").getBoundingClientRect().top===0 && Math.round(document.querySelector("#main").getBoundingClientRect().bottom)===innerHeight && document.querySelector(".mast").getBoundingClientRect().top>=safeTop')
    assert js('document.querySelector(".mast strong").textContent==="Loopline"')
    adb('shell','input','swipe','720','850','150','850','350')
    wait('!isSideOpen()')
    ws.close()
    launch()
    assert js('active.messages[1].reason.includes("傍晚")')
    click('sidebar')
    click('fold:today')
    click('settings')
    wait('!pageTransition && sheet.classList.contains("settings")')
    click('preferences')
    wait('!pageTransition && sheet.classList.contains("preferences")')
    click('toggle:tokens')
    js('persist()')
    launch()
    wait('!!$("bucket-today")')
    assert js('!showTokens && !document.querySelector(".answerCount").offsetWidth && $("bucket-today").hidden')
    click('sidebar')
    click('fold:today')
    click('settings')
    wait('!pageTransition && sheet.classList.contains("settings")')
    click('preferences')
    wait('!pageTransition && sheet.classList.contains("preferences")')
    click('toggle:tokens')
    js('closeAll();sidebar(false);persist()')
    assert js('document.querySelector(".answerCount").offsetWidth')
    print('PASS: auth, discovery, filtering, multi-select, grouping, SSE, JSON, context, effort, encrypted restore, cancellation, deletion')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',18693),Mock) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        adb('reverse','tcp:18693','tcp:18693')
        try:run()
        finally:
            adb('reverse','--remove','tcp:18693')
            adb('forward','--remove','tcp:19897')
            server.shutdown()
