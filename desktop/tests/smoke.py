"""Run against the separate com.loopline.desktop.smoke build only."""
import sys,time,json,threading,subprocess,os,urllib.request,socket,sqlite3
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
data=Path(os.environ['LOCALAPPDATA'])/'com.loopline.desktop.smoke'
requests=[]
dav_files={}
class Handler(BaseHTTPRequestHandler):
 def do_DELETE(self):
  assert self.path.startswith('/dav/ll-test-')
  del dav_files[self.path]
  self.send_response(204);self.end_headers()
 def do_PUT(self):
  assert self.path.startswith('/dav/')
  dav_files[self.path]=self.rfile.read(int(self.headers['Content-length']))
  self.send_response(201);self.end_headers()
 def do_GET(self):
  if self.path.startswith('/dav/'):
   if self.path not in dav_files:
    self.send_response(404);self.end_headers();return
   self.send_response(200);self.send_header('ETag','"v1"');self.end_headers()
   self.wfile.write(dav_files[self.path]);return
  self.send_response(200)
  self.send_header('Content-Type','application/json')
  self.end_headers()
  self.wfile.write(json.dumps({'data':[{'id':'gpt-5.2','reasoning_efforts':['xhigh','low','high','medium','none']},{'id':'deepseek-chat','reasoning_efforts':['high','low']},{'id':'text-only','reasoning_efforts':['low']}]}).encode())
 def do_POST(self):
  b=json.loads(self.rfile.read(int(self.headers['Content-length'])))
  requests.append((self.path,b))
  if "mock-json" in str(b):
   self.send_response(200);self.send_header("Content-Type","application/json");self.end_headers()
   self.wfile.write(b'{"candidates":[{"content":{"parts":[{"text":"JSON works"}]},"finishReason":"STOP"}]}');return
  self.send_response(200)
  self.send_header('Content-Type','text/event-stream')
  self.end_headers()
  def event(v):
   data=('data: '+json.dumps(v,ensure_ascii=False)+'\r\n\r\n').encode()
   self.wfile.write(data[:-6]);self.wfile.flush();time.sleep(.02);self.wfile.write(data[-6:]);self.wfile.flush()
  try:
   if self.path.endswith('/messages'):
    assert self.headers.get('x-api-key')=='test-value-loopline'
    event({'type':'content_block_delta','delta':{'text':'Anthropic 正常'}})
    event({'type':'message_stop'});return
   if 'streamGenerateContent' in self.path:
    question=b['contents'][-1]['parts'][0]['text']
    if question=='sync-tail':
     event({'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':'tail-done'}]}}]})
     for _ in range(20):
      self.wfile.write(b': keepalive\n\n');self.wfile.flush();time.sleep(.5)
     return
    if question=='sync-active':
     event({'candidates':[{'content':{'parts':[{'text':'stream-open'}]}}]})
     time.sleep(12);return
    if question=='concurrent-a':
     event({'candidates':[{'content':{'parts':[{'text':'stream-a'}]}}]})
     time.sleep(2.5)
    if question=='broken-stream':
     event({'candidates':[{'content':{'parts':[{'text':'kept-partial'}]}}]});return
    assert self.headers.get('x-goog-api-key')=='test-value-loopline'
    event({'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':'Gemini 正常'}]}}]});return
   if 'responses' in self.path:
    event({'type':'response.output_text.delta','delta':'Responses 正常\n\n| 名称 | 数量 |\n| --- | --- |\n| Loopline | 2 |\n\n'})
    event({'type':'response.completed','response':{'usage':{'output_tokens':25}}});return
   event({'choices':[{'delta':{'reasoning_content':'对照代码与公式。'}}]})
   chunks=['## 流式输出验证\n\n','中文和 **Markdown** 均已显示。 [查看示例](https://example.com/docs)\n\n','```python\nprint("Hello, Loopline")\n```\n\n','$$a^2+b^2=c^2$$\n\n','处理完成。']
   if b['messages'][-1]['content']=='停止测试':chunks=['逐字生成中。']*80
   for text in chunks:
    event({'choices':[{'delta':{'content':text}}]});time.sleep(.08)
   event({'usage':{'completion_tokens':92,'prompt_tokens':27}})
   self.wfile.write(b'data: [DONE]\n\n')
  except (BrokenPipeError,ConnectionError):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
def launch():
 global proc,p,b
 with socket.socket() as sock:
  sock.bind(('127.0.0.1',0));port=19237
 env=dict(os.environ,NO_PROXY='localhost,127.0.0.1')
 proc=subprocess.Popen([str(root/'smoke.exe')],env=env)
 for _ in range(35):
  if proc.poll()!=None:raise RuntimeError('app exited '+str(proc.returncode))
  try:
   with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f'http://127.0.0.1:{port}/json/version',timeout=.3) as r: endpoint=json.load(r)['webSocketDebuggerUrl']
   break
  except Exception:time.sleep(.12)
 else:raise RuntimeError('test WebView unavailable')
 b=pw.chromium.connect_over_cdp(endpoint)
 ctx=b.contexts[0];p=ctx.pages[0] if ctx.pages else ctx.wait_for_event('page')
 p.set_default_timeout(4500)
 p.on('pageerror',lambda e:print('ERROR',str(e)[:240]))
 p.on('console',lambda m: print(m.type,m.text[:180]) if m.type=='error' else None)
 p.wait_for_timeout(450)
 print(p.url,p.locator('body').inner_text()[:160],flush=True)
 assert (data/'loopline.db').exists()
 p.locator('#prompt').wait_for(state='attached')
 if p.locator('html[lang=en]').count():
  p.evaluate("localStorage.language='zh'");p.reload();p.locator('#prompt').wait_for(state='attached')
def click(text):p.get_by_text(text,exact=True).first.click()
def css(s):p.locator(s).first.click()
def snap(n):
 p.locator('#toast').wait_for(state='hidden',timeout=12000);p.mouse.move(4,4);p.wait_for_timeout(300);p.screenshot(path=str(root/(n+'.png')))
def close():
 css('#winClose');proc.wait(timeout=4)
def header_check():
 centers=p.locator('#actions button svg, .caption button span').evaluate_all("els=>els.map(el=>{const r=el.getBoundingClientRect();return r.top+r.height/2})")
 print('header centers',centers)
 assert len(centers)==6 and max(centers)-min(centers)<1
 assert p.locator('main').evaluate("el=>getComputedStyle(el).borderTopLeftRadius")=='0px'
 assert '模型服务商' not in p.locator('#sidebar').inner_text()
def child(title):
 global p,main_page
 main_page=p
 with_limit=time.monotonic()+6
 while time.monotonic()<with_limit:
  other=[tab for context in b.contexts for tab in context.pages if tab!=main_page and not tab.is_closed()]
  if other:break
  main_page.wait_for_timeout(70)
 else:raise RuntimeError('Missing window '+title)
 p=other[-1]
 p.set_default_timeout(5000)
 p.on('pageerror',lambda e: print('ERROR',str(e)[:220]))
 p.locator('.panelWindow h1').wait_for()
 assert p.locator('.panelWindow h1').inner_text()==title
 assert main_page.locator('#modal.settings').is_visible()
 assert p.locator('#modal').count()==0
 assert p.locator('.resizeEdge').count()==8
 assert p.locator('.panelWindow').evaluate("""el=>{
   const css=getComputedStyle(el), box=el.getBoundingClientRect()
   return css.borderRadius==="22px" && css.overflow==="hidden" &&
     [document.documentElement,document.body].every(x=>getComputedStyle(x).backgroundColor==="rgba(0, 0, 0, 0)") &&
     Math.abs(box.left-16)<1 && Math.abs(box.top-16)<1 &&
     Math.abs(innerWidth-box.right-16)<1 && Math.abs(innerHeight-box.bottom-16)<1
 }""")
 print('PASS window',title)
def finished():
 global p
 if not p.is_closed():p.wait_for_event('close',timeout=5000)
 p=main_page
 p.wait_for_timeout(180)
 assert p.locator('.settings').first.is_visible()
def system_close_editor():
 # Send a real WM_CLOSE to the owned editor of the isolated smoke process only.
 import ctypes as ct
 from ctypes import wintypes as w
 user=ct.windll.user32
 windows=[]
 @ct.WINFUNCTYPE(w.BOOL,w.HWND,w.LPARAM)
 def visit(hwnd,_):
  pid=w.DWORD()
  user.GetWindowThreadProcessId(hwnd,ct.byref(pid))
  if pid.value==proc.pid and user.IsWindowVisible(hwnd) and user.GetWindow(hwnd,4):
   windows.append(hwnd)
  return True
 user.EnumWindows(visit,0)
 assert len(windows)==1,windows
 assert user.PostMessageW(windows[0],0x10,0,0)
 css('.guard button')
 print('PASS native close guard')
def about_check():
 click('键盘快捷键');snap('shortcuts')
 assert p.locator('.keymap > div').count()==9
 click('关于 Loopline');snap('about')
 version=json.loads((root.parent/'package.json').read_text(encoding='utf-8'))['version']
 css('.aboutBrand .brandReplay')
 assert p.locator('.brandReplay .brandInk.draw').count()==1
 assert p.locator('.aboutBrand button:not(.brandReplay)').inner_text()=='Windows x64 · '+version
 assert '键盘快捷键' not in p.locator('.about').inner_text()
 click('更新日志');child('更新日志');snap('changes')
 assert p.locator('.releaseHeading strong').first.inner_text()=='Loopline '+version
 assert main_page.locator('.aboutBrand').is_visible()
 p.keyboard.press('Escape');finished()
 click('开源许可');child('开源许可');css('.aboutBody details summary')
 assert 'MIT' in p.locator('.aboutBody details').first.inner_text()
 p.locator('.aboutBody summary').nth(1).click()
 assert p.locator('.aboutBody details[open]').count()==1 and p.locator('.aboutBody details').nth(1).get_attribute('open') is not None
 snap('licenses');css('.panelClose');finished()
 assert '数据与隐私' not in p.locator('.about').inner_text()
 p.evaluate("""() => {
  const original=window.fetch
  window.fetch=(url,opts)=>{
   if (String(url).endsWith('/open_link')) {
     window.site=JSON.parse(opts.body).href
     window.fetch=original
     return Promise.resolve(new Response('null',{headers:{'Content-Type':'application/json','Tauri-Response':'ok'}}))
   }
   return original(url,opts)
  }
 }""")
 click('官网')
 assert p.evaluate('window.site')=='https://loopline.thelinai.com'
 print('PASS about navigation')
 css('.checkUpdate')
 p.wait_for_function("()=>!!document.querySelector('.checkUpdate [role=status]')?.textContent",timeout=19000)
 print("Windows update check",p.locator('.checkUpdate [role=status]').inner_text())
 snap('update')
def test():
 launch()
 # Do not compete with an installed copy for its Ctrl+Alt+Space binding.
 p.evaluate("localStorage.removeItem('keys');localStorage.removeItem('menuMaterial')")
 p.reload();p.locator('#prompt').wait_for(state='attached');p.wait_for_timeout(350)
 if p.locator('html.dark').count():css('#theme')
 if p.locator('.chatTitle').count():
  for i in range(p.locator('.chatTitle').count()):
   css('.row .ib');click('删除对话');click('删除')
   p.locator('#modal').wait_for(state='hidden')
 click('设置');click('对话偏好');click('始终携带');click('回收站')
 if p.locator('.binRow').count():
  click('清空回收站');click('清空');p.locator('.binRow').first.wait_for(state='detached')
 css('.close')
 css('#model')
 if p.locator('#pop').count():
  click('管理服务商')
  while p.locator('.service').count():
   css('.service');child('编辑服务商');css('[aria-label="删除服务商"]');click('删除');finished()
 css('.close');p.wait_for_timeout(240);snap('welcome');css('.firstSteps .primary');snap('services')
 click('自定义服务商');child('添加服务商')
 p.get_by_placeholder('服务商名称').fill('Loopline 测试')
 p.get_by_placeholder('https://api.example.com/v1').fill('http://127.0.0.1:'+str(server.server_port)+'/v1')
 p.get_by_placeholder('输入 API Key').fill('test-value-loopline')
 css('.panelClose')
 p.locator('.guard').wait_for()
 assert p.locator('.guard').bounding_box()==p.locator('.panelWindow').bounding_box()
 assert p.locator('.guard').evaluate("el=>getComputedStyle(el).borderRadius==='22px'")
 css('.guard button')
 system_close_editor()
 p.keyboard.press('Escape');css('.guard button')
 assert p.get_by_placeholder('服务商名称').input_value()=='Loopline 测试'
 click('测试连接');p.get_by_text('模型列表接口可用',exact=False).wait_for()
 click('获取模型');click('全选')
 assert p.locator('.modelLine [aria-checked="true"]').count()==3
 p.locator('.catalogSearch input').fill('text-only');click('取消全选')
 p.locator('.catalogSearch input').fill('')
 assert p.locator('.modelLine [aria-checked="true"]').count()==2
 click('全选');snap('pick');css('.modelLine .ib');snap('detail060')
 assert p.locator('.panelWindow h1').inner_text()=='模型详情'
 assert p.locator('.modelFoot').is_visible()
 click('完成');click('保存');finished()
 p.locator('.service').wait_for();snap('services-added')
 assert p.locator('.presetGrid .preset').count()==18
 assert p.locator('.preset img').evaluate_all('els=>els.every(el=>el.naturalWidth>0)')
 p.locator('.presetGrid').get_by_text('OpenAI',exact=True).click();child('添加服务商')
 assert p.get_by_placeholder('服务商名称').input_value()=='OpenAI'
 assert p.get_by_placeholder('https://api.example.com/v1').input_value()=='https://api.openai.com/v1'
 snap('preset')
 assert p.locator('.panelFooter').evaluate("el=>Math.abs(el.getBoundingClientRect().bottom-el.closest('.panelWindow').getBoundingClientRect().bottom)<1")
 p.get_by_placeholder('服务商名称').fill('changed')
 css('.panelClose');click('放弃更改');finished()
 assert p.locator('.service').count()==1
 p.locator('.presetGrid').get_by_text('火山方舟',exact=True).click();child('添加服务商')
 assert p.get_by_placeholder('服务商名称').input_value()=='火山方舟'
 css('.panelClose');finished();css('.close')
 css('#model');snap('models')
 assert p.locator('#pop .query').bounding_box()['height']==34
 assert not p.locator('#pop input:focus').count()
 css('#pop input');assert p.locator('#pop input:focus').count()
 p.locator('#modelList .item').first.hover()
 p.locator('#controlHint').wait_for()
 assert not p.locator('#modelList .item[title]').count()
 snap('model-glass');css('#modelList .provider');assert not p.locator('#modelList .item').count()
 css('#modelList .provider');css('#modelList [data-tip="text-only"]')
 assert not p.locator('#effort').count()
 css('#model');css('#modelList [data-tip="gpt-5.2"]')
 assert p.locator('#effort').inner_text()=='Medium'
 css('#effort');p.wait_for_timeout(300)
 assert p.locator('.effortPanel').evaluate('el=>el.getBoundingClientRect().top>document.querySelector("#composer").getBoundingClientRect().bottom && el.getBoundingClientRect().bottom<=innerHeight')
 rail=p.locator('.effortTrack .rail')
 assert rail.locator('i').count()==5
 box=rail.bounding_box()
 assert box['height']==34 and box['width']==284 and p.locator('.thumb').bounding_box()['width']==28
 y=box['y']+17
 p.mouse.click(box['x']-12,y)
 assert p.locator('#effort').inner_text()=='Off'
 p.mouse.move(box['x'],y);p.mouse.down()
 p.mouse.move(box['x']+box['width']*.71,y,steps=8)
 assert p.locator('.effortHeader output').inner_text()=='High' and p.locator('#effort').inner_text()=='Off'
 assert abs(float(p.locator('.effortTrack').evaluate("el=>parseFloat(el.style.getPropertyValue('--pos'))"))-71)<1
 p.mouse.up()
 p.wait_for_timeout(350)
 assert p.locator('#effort').inner_text()=='High'
 assert abs(p.locator('.thumb').bounding_box()['x']+14-box['x']-box['width']*.75)<1
 snap('effort-light')
 p.locator('.effortTrack input').press('End')
 assert p.locator('#effort').inner_text()=='Extra'
 p.keyboard.press('ArrowLeft')
 assert p.locator('#effort').inner_text()=='High'
 p.keyboard.press('Escape')
 css('#theme');css('#effort');snap('effort-dark');p.keyboard.press('Escape');css('#theme')
 css('#model');css('#modelList [data-tip="deepseek-chat"]')
 assert p.locator('#effort').inner_text()=='High'
 css('#effort');p.wait_for_timeout(300)
 assert rail.locator('i').count()==2
 p.mouse.click(box['x'],y)
 assert p.locator('#effort').inner_text()=='Low'
 p.keyboard.press('Escape')
 css('#model');css('#modelList [data-tip="gpt-5.2"]')
 assert p.locator('#effort').inner_text()=='High'
 css('#model');css('#modelList [data-tip="deepseek-chat"]')
 assert p.locator('#effort').inner_text()=='Low'
 print("PASS effort controls")
 css('#plus');snap('tools');assert '模型服务商' not in p.locator('#pop').inner_text();p.keyboard.press('Escape')
 p.locator('#prompt').fill('检查中文回复、代码和公式')
 css('#send')
 p.get_by_text('处理完成。').wait_for()
 assert requests[-1][1]['reasoning_effort']=='low'
 p.locator('.katex').first.wait_for(state='attached')
 p.wait_for_timeout(1100);snap('chat');header_check()
 def glass(selector):
  style=p.locator(selector).evaluate("el=>getComputedStyle(el).backdropFilter")
  print('Menu material',selector,style)
  if not p.evaluate("matchMedia('(forced-colors: active)').matches"):assert 'blur(' in style
 css('#model');glass('#pop');snap('glass-chat');p.keyboard.press('Escape')
 css('#theme');css('#model');glass('#pop');snap('glass-night');p.keyboard.press('Escape');css('#theme')
 p.locator('.bubble').first.click(button='right');p.locator('.messageMenu').wait_for()
 glass('.messageMenu');snap('glass-context');p.keyboard.press('Escape')
 p.locator('.chatTitle').first.click(button='right');click('批量选择');p.locator('.batchbar').wait_for();p.keyboard.press('Escape')
 p.locator('#prompt').fill('text '*40);css('.expandDraft');p.locator('.editLayer textarea').fill('edit draft');click('完成')
 assert p.locator('#prompt').input_value()=='edit draft'
 p.locator('#prompt').fill('')
 print('PASS message menus and editing')
 css('[aria-label="对话目录"]');snap('outline');header_check()
 assert p.evaluate('()=>getComputedStyle(document.querySelector("#top")).backgroundColor===getComputedStyle(document.querySelector("main")).backgroundColor')
 css('[aria-label="关闭目录"]')
 assert p.locator('pre code span[style]').first.evaluate('el=>getComputedStyle(el).color')=='rgb(0, 92, 197)'
 click('查看示例');assert p.locator('.webLink p').inner_text()=='https://example.com/docs'
 css('[aria-label="关闭链接预览"]')
 css('[aria-label="放大代码"]');p.locator('.reader').wait_for()
 css('.reader [aria-label="自动换行"]')
 assert p.locator('.reader pre').evaluate('el=>getComputedStyle(el).whiteSpace')=='pre'
 css('[aria-label="关闭阅读视图"]')
 p.keyboard.press('Control+f');p.get_by_placeholder('在对话中查找').fill('Markdown')
 p.wait_for_function('()=>CSS.highlights.get("match")?.size>0')
 assert p.locator('#find').evaluate("el=>getComputedStyle(el).borderRadius==='20px'")
 assert p.locator('#find input').evaluate("el=>getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)'")
 snap('find061')
 p.keyboard.press('Escape')
 p.keyboard.press('Control+,');p.locator('.settingSearch').wait_for();snap('general');click('外观');p.locator('.themes').wait_for();snap('appearance')
 click('纯色');css('.close');css('#model')
 assert p.locator('#pop').evaluate("el=>getComputedStyle(el).backdropFilter==='none'")
 p.keyboard.press('Escape');click('设置');click('外观');click('玻璃');click('紧凑')
 assert p.locator('#layout').get_attribute('data-width')=='compact'
 click('标准');click('通用');click('English');p.get_by_text('Appearance',exact=True).wait_for();snap('english')
 click('简体中文');p.locator('.settingSearch input').fill('托盘');p.locator('nav').get_by_text('通用',exact=True).click();assert p.locator('.windowGroup').inner_text()=='窗口行为';snap('window-settings')
 click('跨设备同步');snap('dav062')
 assert p.locator('.dav [role=status]').inner_text()=='请填写 HTTPS WebDAV 目录地址'
 assert p.locator('.dav .primary').is_disabled()
 assert p.locator('.dav [role=switch]').count()==5
 assert p.locator('.dav [role=switch]').nth(3).get_attribute('aria-checked')=='false'
 assert p.locator('.davControls').evaluate("""el=>{const mid=s=>{const r=el.querySelector(s).getBoundingClientRect();return r.y+r.height/2};return Math.abs(mid('[role=status] svg')-mid('[role=status] span'))<1 && Math.abs(mid('[role=status]')-mid('.primary'))<1}""")
 click('键盘快捷键');css('.keyBind');p.keyboard.press('Control+k')
 assert p.locator('.error').last.inner_text().startswith('快捷键冲突')
 p.keyboard.press('Control+Shift+n');p.wait_for_function('()=>document.querySelector(".keyBind").innerText.includes("N")')
 click('恢复默认');p.wait_for_function('()=>document.querySelector(".keyBind").innerText.includes("O")')
 p.locator('.keyBind').last.click();p.keyboard.press('Control+Alt+F9')
 p.wait_for_function("()=>JSON.parse(localStorage.keys).quick==='Ctrl+Alt+F9'")
 print('PASS language, search, width, shortcut conflict & reset')
 about_check()
 click('用量统计');assert p.locator('.statCards strong').first.inner_text()=='1'
 css('.filterValue');css('.filter .choices .item:last-child');css('.filter:last-child .filterValue');css('.filter .choices .item:last-child')
 assert p.locator('.statCards strong').first.inner_text()=='1'
 snap('usage');click('存储空间');p.locator('.storageHero').wait_for();snap('storage')
 if p.locator('.storageRows .choice').is_enabled():
  css('.storageRows .choice');css('.guard button:last-child');p.get_by_text('已清理模型目录缓存').wait_for()
  assert p.locator('.storageRows .choice').is_disabled()
 css('.close')
 css('[aria-label="从此处创建分支"]');p.locator('.chatTitle').nth(1).wait_for()
 click('设置');click('用量统计');assert p.locator('.statCards strong').first.inner_text()=='1';css('.close')
 css('.row .ib');click('删除对话');click('删除');p.locator('#modal').wait_for(state='hidden')
 css('.chatTitle')
 css('[aria-label="重新生成"]')
 p.locator('.variants').wait_for()
 css('[aria-label="收藏回答"]')
 p.locator('#prompt').fill('停止测试');css('#send');p.get_by_text('逐字生成中。',exact=False).first.wait_for()
 css('#send');p.get_by_text('已停止生成').wait_for()
 assert len(requests[-1][1]['messages'])==3
 css('.row .ib');click('删除对话');click('删除');p.locator('#modal').wait_for(state='hidden')
 click('设置');click('回收站');snap('trash');css('.binRow .choice')
 p.get_by_text('对话已恢复').wait_for();css('.close');css('.chatTitle')
 assert p.locator('.variants').count() and p.locator('.saved').count()
 click('设置');click('用量统计');assert p.locator('.statCards strong').first.inner_text()=='2';css('.close')
 css('#theme');snap('dark')
 css('#model');css('#modelList [data-tip="gpt-5.2"]');css('#effort');snap('effort-chat')
 assert p.locator('.effortHeader output').inner_text()=='High'
 p.mouse.click(120,400);p.locator('.effortPanel').wait_for(state='hidden')
 css('#model');css('#modelList [data-tip="deepseek-chat"]')
 p.set_viewport_size({'width':860,'height':580});snap('narrow')
 assert p.evaluate('()=>document.documentElement.scrollWidth<=innerWidth')
 css('#effort');snap('effort-narrow')
 assert p.locator('.effortPanel').evaluate('el=>el.getBoundingClientRect().bottom<document.querySelector("#composer").getBoundingClientRect().top')
 p.keyboard.press('Escape')
 click('设置');snap('narrow-settings');click('关于 Loopline');snap('about-dark')
 click('更新日志');child('更新日志');snap('changes-dark');assert p.locator('html.dark').count();css('.panelClose');finished()
 click('开源许可');child('开源许可');css('.aboutBody details summary')
 p.locator('.aboutBody').evaluate('el=>el.scrollTop=el.scrollHeight')
 assert p.locator('.aboutBody').evaluate('el=>el.scrollTop>0 && el.scrollWidth<=el.clientWidth')
 assert p.locator('.panelWindow h1').bounding_box()['y']<105
 snap('licenses-dark')
 p.keyboard.press('Escape');finished();p.locator('.aboutBrand').wait_for()
 assert p.evaluate('()=>Number(getComputedStyle(document.querySelector("#shade")).zIndex)>Number(getComputedStyle(document.querySelector(".caption")).zIndex)')
 css('.close');header_check()
 p.set_viewport_size({'width':1260,'height':804})
 css('#winMax');p.wait_for_timeout(350);assert p.locator('html.maximized').count()
 css('#winMax');p.wait_for_timeout(350)
 close();time.sleep(1.2);launch();css('.chatTitle')
 assert p.locator('#effort').inner_text()=='Low'
 p.get_by_text('已停止生成').wait_for()
 assert p.locator('.variants').count() and p.locator('.saved').count()
 css('#model');click('管理服务商');css('.service');child('编辑服务商');css('[role=switch]');click('保存');finished();p.locator('.service').wait_for();css('.close')
 p.locator('#prompt').fill('继续测试');css('#send')
 p.get_by_text('Responses 正常').wait_for()
 assert requests[-1][0]=='/v1/responses'
 assert requests[-1][1]['reasoning']['effort']=='low'
 css('[aria-label="放大表格"]');assert p.locator('.reader td').first.inner_text()=='Loopline';snap('table');css('[aria-label="关闭阅读视图"]')
 for protocol in ['Anthropic','Gemini']:
  css('#model');click('管理服务商');css('.service');child('编辑服务商');click(protocol)
  p.locator('input[type=password]').fill('test-value-loopline');click('保存');finished()
  p.locator('.service').wait_for();css('.close')
  if protocol=='Gemini':
   css('#plus');click('清除上下文');p.get_by_text('已清除上下文 · 恢复').wait_for()
  p.locator('#prompt').fill('测试'+protocol);css('#send')
  p.get_by_text(protocol+' 正常').wait_for()
 assert requests[-2][0]=='/v1/messages'
 assert requests[-2][1]['output_config']['effort']=='low'
 assert requests[-1][1]['generationConfig']['thinkingConfig']['thinkingLevel']=='LOW'
 assert 'streamGenerateContent' in requests[-1][0]
 assert len(requests[-1][1]['contents'])==1
 css('#plus');click('恢复全部上下文');p.get_by_text('已恢复完整上下文').wait_for()
 p.locator('main').evaluate('''el=>{const dt=new DataTransfer();dt.items.add(new File(["拖放测试"],"demo.txt",{type:"text/plain"}));el.dispatchEvent(new DragEvent("drop",{dataTransfer:dt,bubbles:true,cancelable:true}))}''')
 p.wait_for_function('()=>document.querySelector("#prompt").value.includes("拖放测试")')
 p.locator('#prompt').fill('build draft verification')
 p.locator('#prompt').evaluate("""async el=>{const c=document.createElement('canvas');c.width=280;c.height=180;const ctx=c.getContext("2d");ctx.fillStyle="#dbecfc";ctx.fillRect(0,0,280,180);const b=await new Promise(r=>c.toBlob(r));const dt=new DataTransfer();dt.items.add(new File([b],"pasted.png",{type:"image/png"}));el.dispatchEvent(new ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true}))}""")
 p.locator('#composer .attachment img').wait_for()
 assert not p.locator('.canvasWell').count() and p.locator('#prompt').evaluate('el=>document.activeElement===el')
 css('#composer .attachment')
 p.locator('.canvasWell canvas').wait_for();p.wait_for_timeout(250);box=p.locator('.canvasWell canvas').bounding_box()
 p.mouse.move(box['x']+15,box['y']+15);p.mouse.down();p.mouse.move(box['x']+120,box['y']+90,steps=6);p.mouse.up()
 assert p.get_by_text('撤销',exact=True).is_enabled()
 click('完成');p.locator('.canvasWell').wait_for(state='detached')
 print('PASS paste & annotate')
 close();time.sleep(.8);launch()
 assert p.locator('#prompt').input_value()=='build draft verification' and p.locator('#composer .file').count()==1
 css('.quickBtn')
 quick=None
 for i in range(60):
  for ctx in b.contexts:
   for tab in ctx.pages:
    if tab!=p and not tab.is_closed() and tab.locator('#quick').count():quick=tab
  if quick:break
  p.wait_for_timeout(100)
 assert quick
 quick.wait_for_selector('html.settingsWindow #quick')
 assert quick.locator('.resizeEdge').count()==8
 assert quick.evaluate("""() => {
  const el=document.querySelector('#quick'), rect=el.getBoundingClientRect()
  return getComputedStyle(el).borderRadius==='22px' && rect.x===16 && rect.y===16 &&
    rect.width===innerWidth-32 && rect.height===innerHeight-32 &&
    [document.documentElement,document.body].every(n=>getComputedStyle(n).backgroundColor==='rgba(0, 0, 0, 0)')
 }""")
 quick.locator('textarea').fill('quick question')
 quick.locator('textarea').press('Enter')
 quick.locator('.quickBody p').filter(has_text='正常').wait_for(timeout=6000)
 quick.screenshot(path=str(root/'quick.png'),omit_background=True)
 quick.keyboard.press('Escape')
 p.get_by_text('quick question',exact=True).first.wait_for()
 print('PASS draft recovery & native quick window')
 def global_ask():
  import ctypes
  user=ctypes.windll.user32
  for key in (17,18,120):user.keybd_event(key,0,0,0)
  for key in (120,18,17):user.keybd_event(key,0,2,0)
  quick.wait_for_function("()=>document.visibilityState==='visible' && document.hasFocus() && document.activeElement.tagName==='TEXTAREA'",timeout=4800)
  quick.keyboard.press('Escape');p.wait_for_timeout(320)
 css('#winMin');p.wait_for_timeout(450)
 global_ask()
 subprocess.Popen([str(root/'smoke.exe')]).wait(timeout=6);p.wait_for_timeout(450)
 print('PASS minimized global quick shortcut')
 assert p.locator('#prompt').input_value()=='build draft verification'
 click('设置');click('对话偏好');click('每次询问');css('.close')
 p.locator('#prompt').fill('isolate-once')
 css('#composer .file [aria-label=移除附件]');css('#send')
 click('本次隔离');p.wait_for_function("()=>!document.querySelector('#send.stop')")
 assert len(requests[-1][1]['contents'])==3,requests[-1][1]
 p.locator('#prompt').fill('isolate-again');css('#send');click('取消')
 assert p.locator('#prompt').input_value()=='isolate-again'
 click('设置');click('对话偏好');click('自动隔离');css('.close');css('#send')
 p.wait_for_function("()=>!document.querySelector('#send.stop')")
 assert len(requests[-1][1]['contents'])==5
 print('PASS per-send confirmation & automatic isolation')
 def send_new(text):
  css('.tools button');p.locator('#prompt').fill(text);css('#send')
 send_new('sync-tail');p.get_by_text('tail-done',exact=False).last.wait_for()
 p.wait_for_function("()=>!document.querySelector('#send.stop')",timeout=3900)
 send_new('sync-active');p.get_by_text('stream-open',exact=False).last.wait_for()
 click('设置');click('跨设备同步')
 assert 'sync-active' in p.locator('.davJobs').inner_text()
 fields=p.locator('.davLine input')
 fields.nth(0).fill(f'http://127.0.0.1:{server.server_port}/dav/')
 css('.davTest')
 p.locator('.davTest').filter(has_text='连接成功').wait_for()
 assert not dav_files
 snap('dav064')
 fields.nth(3).fill('test-sync-phrase')
 assert p.locator('.dav .primary').is_disabled()
 css('.davJobs button')
 p.locator('.davJobs').wait_for(state='hidden')
 css('.dav .primary')
 p.locator('.reviewPlan').wait_for()
 assert not dav_files
 css('.reviewPlan .primary')
 p.locator('.dav [role=status]').filter(has_text='同步完成').wait_for(timeout=8000)
 assert '/dav/loopline-v1.bin' in dav_files
 assert all(b'test-value-loopline' not in v and b'sync-active' not in v for v in dav_files.values())
 css('.dav .primary')
 p.locator('.dav [role=status]').filter(has_text='上传 0 条').wait_for(timeout=8000)
 css('.davControls .ib');p.locator('.davControls .ib').wait_for(state='hidden')
 css('.close')
 print('PASS finish marker with keepalives, active job cancellation, WebDAV upload and no-op sync')
 send_new('concurrent-a');p.get_by_text('stream-a',exact=False).last.wait_for()
 send_new('concurrent-b')
 assert p.locator('.chatTitle .spin').count()==2
 p.wait_for_function("()=>!document.querySelector('#send.stop')")
 assert p.locator('.chatTitle .spin').count()==1
 a=p.locator('.row').filter(has_text='concurrent-a')
 a.locator('.unread').wait_for(timeout=5500)
 a.locator('.chatTitle').click();a.locator('.unread').wait_for(state='detached')
 assert 'stream-a' in p.locator('main').inner_text() and 'Gemini 正常' in p.locator('main').inner_text()
 print('PASS simultaneous generation & unread status')
 send_new('mock-json');p.get_by_text('JSON works').wait_for()
 send_new('broken-stream');p.get_by_text('连接提前结束',exact=False).first.wait_for()
 assert 'kept-partial' in p.locator('main').inner_text()
 click('继续生成')
 p.get_by_text('kept-partialGemini 正常',exact=False).first.wait_for()
 assert requests[-1][1]['contents'][-2]['parts'][0]['text']=='kept-partial'
 assert p.locator('.variants').count()
 print('PASS non-stream JSON, interrupted stream and continuation')
 a=p.locator('.row').filter(has_text='concurrent-a')
 target=p.locator('.row').filter(has_text='broken-stream')
 a.drag_to(target)
 p.wait_for_function("()=>document.querySelector('.chatTitle span').innerText==='concurrent-a'")
 p.locator('.chatTitle').nth(1).click(modifiers=['Control'])
 p.locator('.chatTitle').nth(2).click()
 assert p.locator('.batchbar button').first.inner_text().strip()=='2'
 p.keyboard.press('Escape')
 print('PASS drag sorting and multi-selection')
 click('设置');click('对话偏好');click('始终携带')
 p.locator('nav').get_by_text('通用',exact=True).click()
 tray=p.locator('[role=switch]').first
 assert tray.get_attribute('aria-checked')=='false'
 tray.click()
 p.wait_for_function("()=>localStorage.tray==='true'")
 css('.close');css('#winClose');p.wait_for_timeout(450)
 assert proc.poll() is None
 global_ask();print('PASS tray global quick shortcut')
 other=subprocess.Popen([str(root/'smoke.exe')])
 other.wait(timeout=6);p.wait_for_timeout(400)
 click('设置');p.locator('nav').get_by_text('通用',exact=True).click();tray.click()
 p.wait_for_function("()=>localStorage.tray==='false'")
 css('.close')
 print('PASS tray hide, single-instance restore, and disable')
 p.locator('#prompt').fill('flush immediately before close')
 close();time.sleep(.7);launch()
 assert p.locator('#prompt').input_value()=='flush immediately before close'
 close()
 for path in data.glob('loopline.db*'):
  raw=path.read_bytes();assert b'test-value-loopline' not in raw and '检查中文回复'.encode() not in raw
 print('PASS',len(requests),'requests')
with sync_playwright() as pw:
 try:test()
 except:
  try:
   print(p.locator('body').inner_text()[-550:]);snap('failure')
  except:pass
  raise
 finally:
  if 'proc' in globals() and proc.poll() is None:proc.terminate();proc.wait(timeout=5)
  server.shutdown()
