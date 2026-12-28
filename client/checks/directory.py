"""Run after emulator.py. Only the optional --live check needs modelinfo.dev."""
from emulator import *
import sys

class Catalog(Mock):
    def do_GET(self):
        assert self.auth()
        self.reply()
        self.wfile.write(json.dumps(dict(data=[
            dict(id='gpt-5.4'),
            dict(id='openai/gpt-5.4',reasoning_efforts=['low','high']),
            dict(id='gpt-5.4-mini',thinking=False),
            dict(id='deepseek-v4-pro')
        ])).encode())

def test():
    launch()
    wait('!directoryPending')
    if '--live' in sys.argv:
        assert js('directory.get("gpt-5.4")?.includes("xhigh")')
        for name in ['deepseek-flash','deepseek-v4-flash','DeepSeek/DeepSeek-V4-Flash']:
            info=js(f'effortInfo({{models:["{name}"]}},0)')
            assert info==dict(source='modelinfo.dev',steps=['low','high','max']),info
        print('Live directory entries',js('directory.size'))
    else:
        js('receiveDirectory(JSON.stringify({"gpt-5.4":["none","low","medium","high","xhigh"],"gpt-5.4-mini":["high","low"]}))')
    assert js('effortInfo({models:["openai/gpt-5.4"]},0).source==="modelinfo.dev"')
    assert js('effortInfo({models:["local-test"]},0).source==="本地推断"')
    idx=js('providers.length')
    click('new')
    click('models')
    click('providers')
    click('provider:add')
    fill('pname','OpenAI · '+str(idx))
    fill('endpoint','http://127.0.0.1:18693/directory/v1')
    fill('token','test-only-directory')
    click('fetchModels')
    wait('!!$("findModels")')
    click('toggleAll')
    click('detail:1')
    assert js('effortInfo(stack.at(-1).draft,1).steps')==['low','high']
    click('back')
    click('detail:2')
    assert js('effortInfo(stack.at(-1).draft,2).steps')==[]
    click('back')
    click('detail:0')
    assert js('document.querySelector(".levelSource").innerText.includes("modelinfo.dev")')
    shot('levels-auto')
    click('levelMode:manual')
    click('levelChoice:xhigh')
    shot('levels-manual')
    click('saveName:0')
    click('confirmSelection')
    click('saveProvider:add')
    click('back')
    click(f'pick:{idx}.0')
    click('effort')
    strength('high')
    time.sleep(.6)
    launch()
    assert js('modelSteps()')==['off','low','medium','high']
    assert js('currentLevel()==="high"')
    js('validateBackup(JSON.parse(Mori.load()))')
    click('models')
    click('providers')
    click(f'provider:{idx}')
    click('fetchModels')
    wait('!!$("findModels")')
    click('detail:0')
    assert js('stack.at(-1).custom.length===4')
    click('levelMode:detected')
    click('back')
    click('detail:0')
    assert js('stack.at(-1).custom.length===4')
    click('levelMode:detected')
    click('saveName:0')
    click('confirmSelection')
    click(f'saveProvider:{idx}')
    js('closeAll()')
    assert js('!modelProvider(active.model).customEfforts[0]')
    assert js('modelSteps().includes("xhigh")')
    js("theme='dark';applyLook()")
    click('effort')
    shot('levels-track')
    strength('xhigh')
    send('json')
    wait('!job')
    assert seen[-1][1]['reasoning_effort']=='xhigh'
    print('PASS provider precedence, source, manual edit, persistence, cancel, reset, request')

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',18693),Catalog) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        adb('reverse','tcp:18693','tcp:18693')
        try:test()
        finally:
            server.shutdown()
            adb('reverse','--remove','tcp:18693')
            adb('forward','--remove','tcp:19897')
