"""Run from client/ with the disposable test APK, ANDROID_SERIAL and desktop/tests/smoke.exe."""
from emulator import adb, js, launch, wait, fill, click, pkg, shot
from playwright.sync_api import sync_playwright
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
import subprocess, threading, urllib.request, time, base64, json, uuid, os
exe=Path(os.environ.get('LOOPLINE_DESKTOP','../desktop'))/'tests/smoke.exe'
assert exe.is_file() and pkg=='app.mori.mobile.test'
files={}
nut='/nutstore/Loopline/'
index=nut+'loopline-v1.bin'
tag='test'
attempts=[]
class Handler(BaseHTTPRequestHandler):
    def do_MKCOL(self):
        assert self.path=='/nutstore/Loopline/'
        files[self.path]=b''
        self.reply(201)
    def reply(self,status,body=b''):
        self.send_response(status)
        value=tag if self.path==index else '"test"'
        if value is not None:self.send_header('ETag',value)
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        self.reply(200,files[self.path]) if self.path in files else self.reply(409 if self.path.startswith('/nutstore/') else 404)
    def do_PUT(self):
        global tag
        data=self.rfile.read(int(self.headers['Content-Length']))
        if self.path==index and self.path in files:
            match=self.headers.get('If-Match')
            attempts.append(match)
            if tag=='"race"':
                tag='"other"'
                return self.reply(412)
            if match!='test':return self.reply(412)
        else:
            assert self.headers.get('If-Match')=='"test"' if self.path in files else self.headers.get('If-None-Match')=='*'
        files[self.path]=data
        self.reply(201)
    def do_DELETE(self):
        files.pop(self.path,None)
        self.reply(204)
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
port='tcp:'+str(server.server_port)
url=f'http://127.0.0.1:{server.server_port}/dav/'
secret='双端同步1234'
config=dict(url=url,secret=secret,password='fixture',user='loop',chats=True,favorites=True,providers=True,settings=False)
def invoke(op,**args):
    return page.evaluate('([op,data])=>window.__TAURI_INTERNALS__.invoke(op,data)',[op,args])
def desktop():
    r=invoke('dav_sync',config=config,prefs={},resolution='')
    print('Windows',r)
    return r
def mobile(choice=''):
    js('window.result=null')
    if choice=='remote':
        click('syncPick:0:r')
        click('syncRun:apply')
    else:
        click('syncRun')
    wait('!!window.result')
    r=js('window.result')
    if r.get('review') and not r['conflicts']:
        assert js("!$('davChoice').hidden && $('davStart').hidden")
        js('window.result=null')
        click('syncRun:apply')
        wait('!!window.result')
        r=js('window.result')
        assert not r.get('review'),r
    print('Android',r)
    return r
def phone():
    launch()
    js('window.done=syncDone;window.syncDone=r=>{window.done(r);window.result=r};push("settings")')
    wait('!pageTransition')
    js('push("dav")')
    wait('!pageTransition')
def test():
    global page,tag
    for _ in range(60):
        try:
            ws=json.load(urllib.request.urlopen('http://127.0.0.1:19237/json/version',timeout=.5))['webSocketDebuggerUrl']
            break
        except Exception:time.sleep(.15)
    browser=pw.chromium.connect_over_cdp(ws)
    page=browser.contexts[0].pages[0]
    page.locator('#prompt').wait_for(state='attached')
    assert 'smoke' in str(exe)
    provider=invoke('save_provider',provider=dict(id='',name='Fixture',base='https://fixture.invalid/v1',protocol='openai',key='never-sync-this',models=['unit/model'],responses=True))
    pics=[invoke('add_file',name=name,data=base64.b64encode(data).decode()) for name,data in [('a.png',b'\x89PNG\r\n\x1a\nfixture'),('b.pdf',b'%PDF-fixture')]]
    ident=str(uuid.uuid4())
    model=dict(provider=provider['id'],model='unit/model')
    chat=dict(id=ident,title='desktop',updated=1234567890123,turns=[dict(prompt='question',files=pics,index=1,
        answers=[dict(text='old',thought='',**model),dict(text='answer',thought='why',saved=True,**model)])],**model)
    invoke('save_chat',chat=chat)
    assert desktop()['pushed']>=5
    assert desktop()['pushed']==0
    adb('shell','pm','clear',pkg)
    phone()
    for k in ['url','user','password']:fill('dav'+k,config[k])
    click('toggle:davproviders')
    fill('davsecret','invalid-pass')
    assert mobile()['error']=='decrypt'
    fill('davsecret',secret)
    assert mobile()['pulled']>=5
    assert 'never-sync-this' not in js('Mori.load()') and secret not in js('Mori.syncInfo(false)')
    assert js('providers.some(p=>p.label==="Fixture"&&p.missingKey&&p.off)')
    assert not js('syncOptions().apiKeys')
    config['apiKeys']=True
    assert desktop()['pushed']>=1
    assert all(b'never-sync-this' not in v for v in files.values())
    assert mobile()['pulled']==0
    click('toggle:davapiKeys')
    assert mobile()['pulled']>=1
    assert js('providers.some(p=>p.label==="Fixture"&&!p.missingKey&&!p.off)')
    assert 'never-sync-this' not in js('Mori.load()') and 'never-sync-this' not in js('Mori.syncInfo(false)')
    assert mobile()['pushed']==0
    js('window.slot=providers.findIndex(p=>p.label==="Fixture");persist({id:String(slot),url:providers[slot].endpoint,token:"mobile-fixture"})')
    assert mobile()['pushed']==1
    assert desktop()['pulled']==1
    assert desktop()['pushed']==0
    assert all(b'mobile-fixture' not in v for v in files.values())
    js(f'window.fixture=()=>chats.find(c=>c.syncId==="{ident}")')
    assert js('fixture().messages[0].pic&&fixture().messages[1].file.mime==="application/pdf"&&fixture().messages[2].saved&&fixture().messages[2].alternatives[0].text==="old"')
    assert mobile()['pushed']==0
    phone()
    assert mobile()['pushed']==0
    js(f'window.fixture=()=>chats.find(c=>c.syncId==="{ident}")')
    js('fixture().title="mobile";persist()')
    assert mobile()['pushed']==1
    assert desktop()['pulled']==1
    c=next(x for x in invoke('initialize')[1] if x['id']==ident)
    assert c['title']=='mobile' and c['turns'][0]['answers'][1]['saved'] and c['turns'][0]['files']==pics
    assert desktop()['pushed']==0
    c['title']='desktop2'
    invoke('save_chat',chat=c)
    desktop()
    js('fixture().title="local";persist()')
    assert mobile()['conflicts']==1
    assert mobile('remote')['pulled']==1 and js('fixture().title==="desktop2"')
    js('fixture().messages[2].saved=false;persist()')
    assert mobile()['pushed']==1
    assert desktop()['pulled']==1
    js('chats=chats.filter(c=>c!==fixture());persist()')
    assert mobile()['pushed']==3
    assert desktop()['pulled']==3
    assert not any(x['id']==ident for x in invoke('initialize')[1])
    assert mobile()['pushed']==0
    js('window.created=conversation(++uid,"Mobile created","", "Hello","World",providers.findIndex(p=>p.label==="Fixture")+".0","",true);created.updated=Date.now();chats.push(created);persist()')
    click('toggle:davchats')
    assert mobile()['pushed']==1
    assert desktop()['pulled']==1
    assert any(s['text']=='World' for s in invoke('remote_bookmarks',remove=None))
    click('toggle:davchats')
    assert mobile()['pushed']==1
    assert desktop()['pulled']==1
    assert any(c['title']=='Mobile created' and c['turns'][0]['answers'][0]['saved'] for c in invoke('initialize')[1])
    click('toggle:davsettings')
    assert mobile()['pushed']==6
    config['settings']=True
    result=desktop()
    assert result['pulled']==6 and result['settings']['fontSize']=='16'
    assert mobile()['pushed']==0
    print('PASS cross-platform encrypted round trip, attachments, credentials, variants, favorites, conflicts and deletion')
    fill('davurl',url.replace('/dav/','/nutstore/'))
    assert not js('syncOptions().apiKeys')
    fill('davpassword','fixture')
    fill('davsecret',secret)
    first=mobile()
    assert first['pushed']>0 and '/nutstore/Loopline/' in files and '/nutstore/Loopline/loopline-v1.bin' in files
    assert mobile()['pushed']==0
    print('PASS Nutstore folder selection')
    js('created.title="bare";persist()')
    assert mobile()['pushed']==1 and attempts==['test']
    tag='"test"'
    js('created.title="quoted";persist()')
    assert mobile()['pushed']==1 and attempts[-2:]==['"test"','test']
    js('created.title="guard";persist()')
    previous=files.copy()
    for tag,err in [(None,'noTag'),('W/"weak"','weakTag'),('*','etag')]:
        assert mobile()['error']==err and files==previous
    tag='"race"'
    assert mobile()['error']=='changed' and attempts[-1]=='"race"' and files[index]==previous[index]
    tag='test'
    assert mobile()['pushed']==1 and mobile()['pushed']==0
    print('PASS bare and quoted ETags, invalid/missing/weak ETags, concurrent index change and retry')
    invoke('delete_provider',id=provider['id'])
    invoke('dav_info',disconnect=True)
with sync_playwright() as pw:
    adb('reverse',port,port)
    proc=subprocess.Popen([str(exe.resolve())],env=dict(os.environ,NO_PROXY='localhost,127.0.0.1'))
    try:test()
    finally:
        proc.terminate()
        proc.wait(timeout=5)
        adb('reverse','--remove',port)
        server.shutdown()
