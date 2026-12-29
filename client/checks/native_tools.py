"""Exercise native tools against local fixtures in the disposable emulator package."""
from emulator import *
from features import page

class Tools(Mock):
    def do_POST(self):
        body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        seen.append((self.path,body))
        link=dict(url="https://example.org/doc",title="Example")
        if self.path.endswith('/responses'):
            query=body['input'][-1]['content'][-1].get('text','')
            if query in ('联网查询下姬林的维基百科','search the web for example','上网查一下','联网查测试','联网搜失败'):
                self.reply('text/event-stream')
                events=[]
                if query.startswith('联网查询'):
                    events.append(dict(type='response.output_item.done',item=dict(type='web_search_call',
                        status='completed',action=dict(type='search',sources=[link,link,dict(url='javascript:invalid')]))))
                if query.startswith('search'):
                    events.append(dict(type='response.web_search_call.completed'))
                if query.startswith('上网'):
                    events.append(dict(type='response.web_search_call.searching'))
                if query.endswith('失败'):
                    events.append(dict(type='response.output_item.done',item=dict(type='web_search_call',status='failed')))
                events.append(dict(type='response.output_text.delta',delta='ok'))
                events.append(dict(type='response.completed',response=dict(output=[])))
                for chunk in events:
                    self.wfile.write(('data: '+json.dumps(chunk)+'\n\n').encode())
                return
            result=dict(output=[dict(content=[dict(text='ok',annotations=[link])])],
                        usage=dict(input_tokens=12,output_tokens=3,total_tokens=15))
            if len(seen)==1:
                self.reply('text/event-stream')
                for chunk in [dict(type='response.output_text.delta',delta='ok'),
                              dict(type='response.output_text.annotation.added',annotation=link),
                              dict(type='response.completed',response=result)]:
                    self.wfile.write(('data: '+json.dumps(chunk)+'\n\n').encode())
                return
        elif self.path.endswith('/messages'):
            result=dict(content=[dict(type='text',text='ok',citations=[link])])
        elif '/models/' in self.path:
            result=dict(candidates=[dict(content=dict(parts=[dict(text='ok')]),
                groundingMetadata=dict(groundingChunks=[dict(web=dict(uri=link['url'],title='Example'))]))])
        else:
            result=dict(choices=[dict(message=dict(content='ok'))])
        self.reply()
        self.wfile.write(json.dumps(result).encode())

def reply():
    wait('!job && active.messages.at(-1)?.text==="ok" && !$("shareConfirm")')
    return seen[-1][1]

def choose(value):
    js(f"""$('shareConfirm').querySelector('[value="{value}"]').click()""")

def edit(index):
    js(f"""longMenu(document.querySelector('[data-msg="{index}"] .bubble'))""")
    click('reuse:'+str(index))
    assert js(f'!$("editing").hidden && input.value===active.messages[{index}].text')

def resend():
    js('''createChat();active.model=(providers.length-3)+".0";renderBar();composer()
        languageMode="zh-CN";language=resolveLanguage();applyLanguage()
        sharing="always";startup="last"''')
    send('prefix')
    reply()
    js("""replaceFile(active,{name:'guide.md',data:btoa('private'),size:7,mime:'text/markdown'})""")
    send('old question')
    reply()
    send('later question')
    reply()
    js("""replaceFile(active,{name:'draft.md',data:btoa('unsent'),size:6,mime:'text/markdown'})
        window.original=active;window.chatCount=chats.length;window.binCount=trash.length""")
    fill('prompt','draft')
    edit(2)
    assert js('editing.file.name==="guide.md"')
    click('clearFile')
    fill('prompt','changed')
    shot('edit0224')
    click('cancelEdit')
    assert js('input.value==="draft" && active.file.name==="draft.md" && trash.length===binCount && chats.length===chatCount')
    edit(2)
    js('sharing="ask";active.model=(providers.length-2)+".0";renderBar()')
    count=len(seen)
    send('revision')
    choose('cancel')
    assert js('active===original && input.value==="revision" && chats.length===chatCount') and len(seen)==count
    click('send')
    choose('yes')
    body=reply()
    assert len(body['messages'])==3 and 'prefix' in json.dumps(body) and 'revision' in json.dumps(body)
    assert 'old question' not in json.dumps(body) and 'later question' not in json.dumps(body)
    assert body['messages'][-1]['content'][0]['source']['data']=='private'
    assert js('active.parent===original.id && original.messages.length===6 && active.messages.length===4 && !editing && $("editing").hidden')
    launch()
    js('choose(chats.find(c=>c.id===active.parent))')
    assert js('input.value==="draft" && active.file.name==="draft.md" && active.messages[2].text==="old question"')
    js('active.start=4')
    edit(0)
    send('start over')
    body=reply()
    assert len(body['messages'])==1 and 'start over' in json.dumps(body)
    assert js('active.start===0 && active.messages.length===2')
    print('PASS edit, cancel, attachments, draft, sharing, branch context, restart and first turn')

def test():
    launch()
    js('sharing="always";theme="light";applyLook();createChat()')
    for protocol in ('openai','anthropic','gemini'):
        url='http://127.0.0.1:18694/'+protocol
        assert js(f'''(()=>{{
          const i=providers.length
          providers.push({{label:"{protocol}",protocol:"{protocol}",endpoint:"{url}",models:["demo"],selected:new Set([0]),available:[0],media:{{}},customMedia:{{}}}})
          return persist({{id:String(i),url:"{url}",token:"fixture"}})
        }})()''')
    js('active.model=(providers.length-3)+".0";renderBar();composer()')
    time.sleep(1.1)
    first=js('providers.length-3')
    click('models')
    click(f'family:{first+1}')
    click(f'family:{first+2}')
    assert js(f'!$("choices-{first}").hidden && $("choices-{first+1}").hidden && !$("choices-{first+2}").hidden')
    click('dismiss')
    click('attach')
    assert js('active.web && sheet.querySelectorAll(".attachmentActions button").length===3 && !sheet.querySelector(\'[data-do="saved"],[data-do="inside"]\')')
    js('window.toggleNode=sheet.querySelector(".switch")')
    click('toggle:web')
    assert js('!active.web && toggleNode.isConnected')
    click('toggle:web')
    assert js('active.web && toggleNode.isConnected')
    shot('tools021')
    click('dismiss')
    js("""replaceFile(active,{name:'guide.md',data:btoa('private'),size:7,mime:'text/markdown'})""")
    send('old question')
    body=reply()
    assert 'include' not in body and 'tool_choice' not in body
    assert body['tools']==[{'type':'web_search'}] and body['input'][-1]['content'][0]['type']=='input_file'
    assert js('active.messages.at(-1).sources.length===1 && active.messages.at(-1).outputTokens===3')
    js('push("settings")')
    time.sleep(.6)
    page('preferences')
    click('sharing:ask')
    js('closeAll();active.model=(providers.length-2)+".0";renderBar()')
    send('next')
    shot('ask020')
    choose('cancel')
    assert js('active.draft==="next" && active.messages.length===2') and len(seen)==1
    click('send')
    choose('yes')
    body=reply()
    assert body['messages'][0]['content'][0]['source']['data']=='private'
    assert body['tools'][0]['name']=='web_search'
    send('again')
    choose('no')
    assert 'private' not in json.dumps(reply())
    js('sharing="isolate";active.model=(providers.length-1)+".0";renderBar();handle("retry:1")')
    assert js('!job') and len(seen)==3
    js("""replaceFile(active,{name:'example.pdf',data:btoa('%PDF-1.7'),size:8,mime:'application/pdf'})""")
    send('new')
    body=reply()
    assert len(body['contents'])==1 and body['contents'][0]['parts'][0]['inlineData']['mimeType']=='application/pdf'
    assert body['tools']==[dict(google_search={})]
    assert js('active.messages.at(-1).sources[0].title==="Example"')
    js('sharing="always";active.model=(providers.length-3)+".0";renderBar()')
    send('continue')
    assert len(reply()['input'])==9
    disable_search()
    send('plain')
    assert reply()['messages'][0]['content'][0]['type']=='file'
    js('validateBackup(JSON.parse(Mori.load()))')
    assert js('!Mori.save("{}", "")')
    launch()
    assert js('active.messages[0].file.name==="guide.md" && active.messages.length===12 && !active.web')
    js('createChat();active.model=(providers.length-3)+".0";renderBar();composer()')
    for query in ['联网查询下姬林的维基百科','search the web for example','上网查一下','联网查测试','联网搜失败']:
        send(query)
        assert reply()['tool_choice']=='required'
        assert js('!active.messages.at(-1).error && !$("thread").querySelector(".noSource,.webSources")')
        assert js('$("thread").lastElementChild.querySelector(".reply").innerText.trim()==="ok"')
        if query.startswith('联网查询'):
            assert js('active.messages.at(-1).sources.length===1 && active.messages.at(-1).sources[0].title==="Example"')
    assert js('!explicitWebQuery("请不要联网查询") && !explicitWebQuery("为什么不能联网搜索") && !explicitWebQuery("hello")')
    print('PASS explicit search, ignored tool, missing sources, failure and deduplication')
    print('PASS native tools, sources, isolation, cancel, retry, invalid save, restart')
    resend()

if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',18694),Tools)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    adb('reverse','tcp:18694','tcp:18694')
    try:test()
    finally:
        server.shutdown()
        adb('reverse','--remove','tcp:18694')
