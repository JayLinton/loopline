"""Run after emulator.py on the disposable test package with a local provider fixture."""
import json, threading, time
from http.server import ThreadingHTTPServer
from emulator import strength, Mock, adb, launch, js, fill, click, send, shot, wait

seen=[]
class Native(Mock):
    def authorized(self):
        self.google=self.path.startswith('/gemini/')
        if self.headers.get('Authorization'):return False
        if self.google:return self.headers.get('x-goog-api-key')=='local-gemini'
        return self.headers.get('x-api-key')=='local-anthropic' and self.headers.get('anthropic-version')=='2023-06-01'
    def do_GET(self):
        if not self.authorized():return self.reply(status=401)
        second='?' in self.path
        if self.google:
            assert self.path=='/gemini/v1beta/models'+('?pageToken=a%2Bb' if second else '')
            name='gemini-2.5-flash' if second else 'gemini-3-flash-preview'
            obj={'models':[dict(name='models/'+name,supportedGenerationMethods=['generateContent']),
                           dict(name='models/embedding',supportedGenerationMethods=['embedContent'])]}
            if not second:obj['nextPageToken']='a+b'
        else:
            assert self.path=='/anthropic/v1/models'+('?after_id=claude-sonnet-4-6' if second else '')
            name='claude-haiku-4-5' if second else 'claude-sonnet-4-6'
            obj=dict(data=[dict(id=name)],has_more=not second,last_id=name)
        self.reply()
        self.wfile.write(json.dumps(obj).encode())
    def do_POST(self):
        if not self.authorized():return self.reply(status=401)
        data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        seen.append((self.path,data))
        if self.google:
            chunks=[dict(candidates=[dict(content=dict(parts=[dict(thought=True,text='reason')]))]),
                    dict(candidates=[dict(content=dict(parts=[dict(text='answer')]),finishReason='STOP')])]
            chunks[-1]['usageMetadata']=dict(promptTokenCount=20,candidatesTokenCount=4,thoughtsTokenCount=2,totalTokenCount=26)
            normal=chunks[-1]
        else:
            chunks=[dict(type='content_block_delta',delta=dict(type='thinking_delta',thinking='reason')),
                    dict(type='content_block_delta',delta=dict(type='text_delta',text='answer')),
                    dict(type='message_stop')]
            chunks.insert(0,dict(type='message_start',message=dict(usage=dict(input_tokens=12,cache_read_input_tokens=8,output_tokens=1))))
            chunks.insert(-1,dict(type='message_delta',usage=dict(output_tokens=6)))
            normal=dict(content=[dict(type='text',text='answer')],usage=dict(input_tokens=20,output_tokens=6))
        if len(seen)%2==0:
            self.reply()
            self.wfile.write(json.dumps(normal).encode())
        else:
            self.reply('text/event-stream')
            for chunk in chunks:
                self.wfile.write(('data: '+json.dumps(chunk)+'\n\n').encode())
                self.wfile.flush()
                time.sleep(.08)

def run():
    launch()
    for key in ['anthropic','gemini']:
        google=key=='gemini'
        idx=js('providers.length')
        click('models')
        click('providers')
        click('provider:add')
        click('protocol:'+key)
        assert js('$("endpoint").value')==('https://generativelanguage.googleapis.com/v1beta' if google else 'https://api.anthropic.com/v1')
        shot(key)
        fill('endpoint','http://127.0.0.1:18693/'+key+('/v1beta' if google else '/v1'))
        fill('pname',key+str(idx))
        fill('token','local-'+key)
        click('fetchModels')
        wait('!!$("findModels")')
        assert js('document.querySelectorAll(".available").length')==2
        click('toggleAll')
        click('confirmSelection')
        click('saveProvider:add')
        click('back')
        click(f'pick:{idx}.0')
        click('new')
        click('models')
        if js(f'$("choices-{idx}").hidden'):click(f'family:{idx}')
        click(f'pick:{idx}.0')
        click('effort')
        strength('high')
        js("""const canvasForTest=document.createElement('canvas');canvasForTest.width=canvasForTest.height=2;updatePic(canvasForTest.toDataURL('image/jpeg'))""".replace('canvasForTest','canvas'+key))
        totals='activity[dateKey(new Date())] || [0,0,0,0]'
        n,a,b,e=js(totals)
        send('test')
        wait('!job && active.messages.at(-1).text==="answer"')
        assert js('active.messages.at(-1).reason')=='reason'
        assert js(totals)==[n+1,a+20,b+6,e]
        path,body=seen[-1]
        if google:
            assert path=='/gemini/v1beta/models/gemini-3-flash-preview:streamGenerateContent?alt=sse'
            assert body['contents'][0]['parts'][0]['inlineData']['mimeType']=='image/jpeg'
            assert body['generationConfig']['thinkingConfig']['thinkingLevel']=='HIGH'
        else:
            assert path=='/anthropic/v1/messages' and body['model']=='claude-sonnet-4-6'
            assert body['messages'][0]['content'][0]['source']['media_type']=='image/jpeg'
            assert body['thinking']['type']=='adaptive' and body['output_config']['effort']=='high'
        time.sleep(.45)
        launch()
        assert js('modelProvider(active.model).protocol')==key
        send('next')
        wait('!job && active.messages.length===4 && active.messages.at(-1).text==="answer"')
        assert js(totals)==[n+2,a+40,b+12,e]
        turns=seen[-1][1]['contents' if google else 'messages']
        assert [m['role'] for m in turns]==['user','model' if google else 'assistant','user']
        assert not js('Mori.load().includes("local-'+key+'")')
        print('PASS',key,'pagination, auth, picture, SSE, thoughts, settings restore, multi-turn JSON')
    click('models')
    shot('native-models')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',18693),Native) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        adb('reverse','tcp:18693','tcp:18693')
        try:run()
        finally:
            server.shutdown()
            adb('reverse','--remove','tcp:18693')
            adb('forward','--remove','tcp:19897')

