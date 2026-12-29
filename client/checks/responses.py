"""Run on the disposable emulator against an isolated OpenAI Responses fixture."""
from emulator import *
from features import page

seen=[]
link=dict(url='https://example.org/guide',title='Fixture reference')

class Responses(Mock):
    def do_GET(self):
        if not self.auth():return self.reply(status=401)
        assert self.path=='/responses/v1/models'
        seen.append(('GET',self.path,self.headers.get('Authorization')))
        self.reply()
        self.wfile.write(json.dumps(dict(data=[
            dict(id='gpt-5.4',reasoning_effort=['low','high'],
                 architecture=dict(input_modalities=['text'],output_modalities=['text']))
        ])).encode())
    def do_POST(self):
        if not self.auth():return self.reply(status=401)
        body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        assert self.path=='/responses/v1/responses'
        assert body['model']=='gpt-5.4' and body['stream'] and body['store'] is False
        assert body['reasoning']==dict(effort='low',summary='auto')
        assert 'tools' not in body
        seen.append(('POST',body,self.headers.get('Authorization')))
        self.reply('text/event-stream')
        events=[
            dict(type='response.reasoning_summary_text.delta',delta='A brief planning note.'),
            dict(type='response.output_text.delta',delta='OpenAI Responses stream works.'),
        ]
        output=[dict(type='reasoning',summary=[dict(type='summary_text',text='A brief planning note.')]),
                dict(type='message',content=[dict(type='output_text',text='OpenAI Responses stream works.',
                    annotations=[dict(type='url_citation',url=link['url'],title=link['title'])])])]
        events.extend([
            dict(type='response.output_text.annotation.added',annotation=dict(type='url_citation',**link)),
            dict(type='response.completed',response=dict(status='completed',output=output,
                usage=dict(input_tokens=16,output_tokens=7,total_tokens=23)))
        ])
        for event in events:
            self.wfile.write(('data: '+json.dumps(event)+'\n\n').encode())
            self.wfile.flush()

def run():
    adb('shell','pm','clear',pkg)
    launch()
    click('sidebar')
    page('settings')
    page('providers')
    click('provider:add')
    wait('!pageTransition && stack.at(-1)?.name==="provider" && !!$("pname")')
    assert js('sheet.querySelectorAll("h3 + .segment button").length===3 && !stack.at(-1).draft.responses')
    click('protocol:gemini')
    assert js('!sheet.querySelector(".responseOption")')
    click('protocol:openai')
    assert js('new Set([...sheet.querySelectorAll(".segment button")].map(b=>b.offsetWidth)).size===1 && !sheet.querySelector(".responseOption small")')
    click('responses')
    assert js('sheet.querySelector(".responseOption").ariaChecked==="true"')
    shot('provider0223')
    assert js('$("endpoint").value')=='https://api.openai.com/v1'
    fill('pname','Responses fixture')
    fill('endpoint','http://127.0.0.1:18695/responses/v1')
    fill('token','test-only-responses')
    click('fetchModels')
    wait('!!$("findModels")')
    assert js('stack.at(-1).draft.protocol==="openai" && stack.at(-1).draft.responses')
    assert js('stack.at(-1).draft.efforts[0].join()==="low,high"')
    click('toggleAll')
    click('confirmSelection')
    wait('!pageTransition && stack.at(-1)?.name==="provider"')
    click('saveProvider:add')
    wait('!pageTransition')
    index=js('providers.length-1')
    assert js('providers.at(-1).responses && providers.at(-1).protocol==="openai"')
    click('back')
    js(f'closeAll();createChat();active.model="{index}.0";active.web=false;renderBar();composer();persist()')
    js('byModel.set(active.model,"low");renderEffort();persist()')
    for query in ['first turn','second turn']:
        send(query)
        wait('!job && active.messages.at(-1)?.text==="OpenAI Responses stream works."')
        assert js('active.messages.at(-1).reason==="A brief planning note."')
        assert js('active.messages.at(-1).sources.length===1')
    assert len(seen)==3 and seen[0][0]=='GET'
    assert seen[0][2]=='Bearer test-only-responses'
    assert seen[-1][1]['input'][0]['content'][0]['text']=='first turn'
    assert [x['role'] for x in seen[-1][1]['input']]==['user','assistant','user']
    assert js('active.messages.at(-1).outputTokens===7')
    assert js('activity[dateKey(new Date())].slice(0,3).join()==="2,32,14"')
    assert not js('Mori.load().includes("test-only-responses")')
    shot('responses022')
    print('PASS Responses discovery, endpoint, reasoning summary, multi-turn context, citations and usage')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',18695),Responses) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        adb('reverse','tcp:18695','tcp:18695')
        try:run()
        finally:
            server.shutdown()
            adb('reverse','--remove','tcp:18695')
            adb('forward','--remove','tcp:19897')
