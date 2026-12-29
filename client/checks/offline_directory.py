"""Run on a disposable emulator with networking disabled."""
from emulator import *

try:
    assert adb('shell','settings','get','global','airplane_mode_on')==b'1'
    adb('shell','pm','clear',pkg)
    launch()
    wait('launchComplete')
    assert js('!markdown')
    js('''window.originalReceive=receiveDirectory
        window.receiveDirectory=(raw,refresh)=>{
          originalReceive(raw,refresh)
          window.lookupMs=performance.now()-lookupStart
        }
        window.lookupStart=performance.now()
        ensureDirectory({models:["gpt-6.2-sol","deepseek-v4-flash"],available:[0,1]})''')
    wait('!directoryPending')
    assert js('directoryNames.get("gpt-6.2-sol")==="GPT-6.2 Sol"')
    assert js('directory.get("gpt-6.2-sol").join()==="low,medium"')
    assert js('mediaDirectory.get("gpt-6.2-sol").input.includes("text")')
    assert js('directory.has("deepseek-v4-flash")')
    print('PASS fresh offline directory, two IDs in',js('Math.round(lookupMs)'),'ms')
finally:
    adb('forward','--remove','tcp:19897')
