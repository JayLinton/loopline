"""Run after emulator.py. Only the optional --live check needs modelinfo.dev."""
from emulator import *
import sys
from features import page

class Catalog(Mock):
    def do_GET(self):
        assert self.auth()
        self.reply()
        self.wfile.write(json.dumps(dict(data=[
            dict(id='gpt-5.4'),
            dict(id='openai/gpt-5.4',architecture=dict(input_modalities=['text']),reasoning_efforts=['low','high']),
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
        assert js('mediaDirectory.get("gpt-5.4").input.includes("image")')
        print('Live directory entries',js('directory.size'))
    else:
        js('receiveDirectory(JSON.stringify({"gpt-5.4":{"steps":["none","low","medium","high","xhigh"],"modalities":{"input":["text","image"],"output":["text"]}},"gpt-5.4-mini":["high","low"]}))')
    assert js('effortInfo({models:["openai/gpt-5.4"]},0).source==="modelinfo.dev"')
    assert js('effortInfo({models:["local-test"]},0).source==="本地推断"')
    idx=js('providers.length')
    click('new')
    click('sidebar')
    page('settings')
    page('providers')
    click('provider:add')
    time.sleep(.5)
    fill('pname','OpenAI · '+str(idx))
    fill('endpoint','http://127.0.0.1:18693/directory/v1')
    fill('token','test-only-directory')
    click('fetchModels')
    wait('!!$("findModels")')
    click('toggleAll')
    click('detail:1')
    wait('!pageTransition && stack.at(-1).name==="detail"')
    assert js('mediaInfo(stack.at(-1),"input")[0].join()==="text" && mediaInfo(stack.at(-1),"output")[1]==="modelinfo.dev"')
    assert js('effortInfo(stack.at(-1).draft,1).steps')==['low','high']
    click('back')
    wait('!pageTransition')
    click('detail:2')
    wait('!pageTransition && stack.at(-1).name==="detail"')
    assert js('effortInfo(stack.at(-1).draft,2).steps')==[]
    click('back')
    wait('!pageTransition')
    click('detail:0')
    wait('!pageTransition && stack.at(-1).name==="detail"')
    assert js('document.querySelector(".levelSource").innerText.includes("modelinfo.dev")')
    assert js('mediaInfo(stack.at(-1),"input")[0].includes("image")')
    shot('media17')
    click('mediaMode:manual')
    click('medium:input:image')
    click('medium:input:audio')
    shot('custom17')
    click('levelMode:manual')
    click('levelChoice:xhigh')
    shot('levels-manual')
    click('saveName:0')
    wait('!pageTransition && stack.at(-1).name==="selection"')
    click('confirmSelection')
    wait('!pageTransition && stack.at(-1).name==="provider"')
    click('saveProvider:add')
    wait('!pageTransition')
    js(f'preferred="{idx}.0";active.model="{idx}.0";persist();renderBar();composer();closeAll()')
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
    wait('!pageTransition && stack.at(-1).name==="detail"')
    assert js('stack.at(-1).custom.length===4')
    assert js('stack.at(-1).media.input.join()==="text,audio"')
    click('mediaMode:detected')
    click('levelMode:detected')
    click('back')
    wait('!pageTransition')
    click('detail:0')
    wait('!pageTransition && stack.at(-1).name==="detail"')
    assert js('stack.at(-1).custom.length===4')
    click('levelMode:detected')
    click('saveName:0')
    wait('!pageTransition && stack.at(-1).name==="selection"')
    click('confirmSelection')
    wait('!pageTransition && stack.at(-1).name==="provider"')
    click(f'saveProvider:{idx}')
    js('closeAll()')
    assert js('!modelProvider(active.model).customEfforts[0]')
    assert js('modelSteps().includes("xhigh")')
    js("theme='dark';applyLook()")
    click('effort')
    shot('levels-track')
    strength('xhigh')
    assert js('$("effort").textContent==="Extra"')
    if js('active.web'):click('searchOff')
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
