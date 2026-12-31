"""Run after package.ps1 with Edge, Playwright and Pillow. The Android bridge is simulated."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
version=json.loads((root/'release.json').read_text(encoding='utf-8'))['version']
with sync_playwright() as p:
 b=p.chromium.launch(channel='msedge')
 page=b.new_page(viewport={'width':390,'height':844})
 page.set_default_timeout(2600)
 errors=[]
 page.on('pageerror',lambda error: errors.append(error))
 page.add_init_script("""window.Mori=new Proxy({systemLanguage:()=>'zh-CN',safeArea:()=>'[28,24,0]',hasVault:()=>true,systemDark:()=>false,load:()=>'',save:()=>true,localFlag:(k,v)=>{if(v)localStorage[k]=v;return localStorage[k]||''},exportCard:(d,k)=>window.shared=k},{get:(obj,k)=>obj[k]||(()=> '')})""")
 page.goto((root/f'build/Loopline-{version}/assets/index.html').as_uri())
 js=page.evaluate
 def click(k):page.locator('[data-do="'+k+'"]').first.click()
 import base64
 from PIL import Image
 import io
 for mode in ['light','dark']:
  js("mode=>{closeAll(); document.documentElement.dataset.theme=mode}",mode)
  js("text=>shareReply({text},0)","<think>private reasoning</think>\n## 如何计算加权平均值？\n\n给每个分数乘上对应的**权重**，再把结果相加。下面以两次测验为例。\n\n| 项目 | 分数 | 权重 | 加权结果 |\n|:---|---:|---:|---:|\n| 平时测验 | 80 | 30% | 24 |\n| 期末考试 | 90 | 70% | 63 |\n| **合计** | | **100%** | **87** |\n\n在 Python 中，可以用 `sum()` 完成计算。\n\n```python\nscores = [80, 90]\nweights = [0.3, 0.7]\nresult = sum(s * w for s, w in zip(scores, weights))\nprint(f'平均分为 {result}')\n```\n\n> 注意，权重之和应为 **1**。\n\n1. 检查数据是否一一对应。\n2. 用 [Python 文档](https://example.org/privateurl) 核对函数用法。")
  page.wait_for_selector('#replyCard')
  print(js("Array.from(new Set(imagePages[0].ops.map(op=>op.color)))"))
  assert js("!JSON.stringify(imagePages).includes('private')&&imagePages[0].ops.some(op=>op.color==='keyword')")
  data=base64.b64decode(js("document.querySelector('#replyCard').toDataURL().split(',')[1]"))
  img=Image.open(io.BytesIO(data))
  print(img.size)
  assert img.width==960 and img.height>800
  assert js("imagePages[0].ops.some(op=>op.color==='head'&&op.r>0)")
  assert js("imagePages[0].ops.every(op=>op.color!=='rule'||op.h<3)")
  assert js("imagePages[0].ops.some(op=>op.color==='code'&&op.font.includes('monospace'))")
  assert js("imagePages[0].ops.some(op=>op.text==='权重'&&op.font.startsWith('bold'))")
  assert js("imagePages[0].ops.some(op=>op.color==='chip') && imagePages[0].ops.some(op=>op.color==='rule')")
  assert not page.locator('.shareTargets b,.shareTargets svg:not(.icon)').count()
  for k in ['save','wechat','moments','rednote','more']:
   click('exportCard:'+k)
   assert js("window.shared")==k
 js("""()=>{closeAll();shareReply({text:'| Header | Price |\\n|---|---|\\n'+'| Model | 88 |\\n'.repeat(500)},0)}""")
 print(js("imagePages.map(p=>[p.bottom,p.ops.filter(o=>o.text==='Header').length])"))
 assert js("imagePages.length>1&&imagePages.every(p=>p.bottom<=11400&&p.ops.some(op=>op.text==='Header'))")
 click('cardNext')
 assert js("cardIndex==1")
 print('PASS long table, paging, share actions')
 assert not errors,errors
 b.close()
