"""Run on the disposable emulator with Android Camera2 and a virtual camera."""
from emulator import *
import re
import xml.etree.ElementTree as ET

def tap_native(name):
    for _ in range(30):
        xml=adb('exec-out','uiautomator','dump','/dev/tty')
        if b'</hierarchy>' not in xml:
            time.sleep(.2)
            continue
        root=ET.fromstring(xml.split(b'</hierarchy>')[0]+b'</hierarchy>')
        for node in root.iter('node'):
            if node.get('resource-id')=='com.android.camera2:id/'+name:
                l,t,r,b=map(int,re.findall(r'\d+',node.get('bounds')))
                adb('shell','input','tap',str((l+r)//2),str((t+b)//2))
                return
        time.sleep(.2)
    raise AssertionError(name)

def open_camera():
    click('attach')
    wait('sheet.offsetHeight>0 && !sheet.getAnimations({subtree:true}).some(a=>a.playState==="running")')
    time.sleep(.6)
    x,y=js("""(()=>{
        const r=sheet.querySelector('[data-do="camera"]').getBoundingClientRect()
        return [r.x+r.width/2,r.y+r.height/2].map(v=>Math.round(v*devicePixelRatio))
    })()""")
    adb('shell','input','tap',str(x),str(y))
    wait('document.hidden')

def test():
    launch()
    click('new')
    time.sleep(1)
    before=js('active.pic')
    open_camera()
    adb('shell','input','keyevent','4')
    wait('!document.hidden')
    assert js('active.pic')==before
    open_camera()
    tap_native('shutter_button')
    tap_native('done_button')
    wait('!document.hidden && active.pic.startsWith("data:image/jpeg;base64,") && active.pic.length>1000')
    assert js('!!$("attachment").querySelector("img")')
    print('PASS camera cancellation and JPEG draft')

if __name__=='__main__':
    try:test()
    finally:adb('forward','--remove','tcp:19897')
