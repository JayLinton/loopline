const fs = require('fs')
const read = p => fs.readFileSync(p, 'utf8')
const lucide = '../assets/icons/'
const names = ('git-branch archive download upload radio panel-left square-pen search plus arrow-up arrow-down audio-lines mic ellipsis cog sliders-horizontal camera orbit zap chart-column hard-drive menu layers-2 feather bookmark chevron-down chevron-left chevron-right moon sun check copy rotate-cw file-text image images x pin pin-off pencil trash-2 type server key-round box circle-plus globe circle-check smartphone monitor palette info message-square share maximize-2 minimize-2 audio-waveform contrast monitor-smartphone scan-line history corner-down-left text-quote clipboard-check list-filter eye eye-off undo-2 focus').split(' ')
const icons = Object.fromEntries(names.map(n=>[n,read(lucide+n+'.svg').split(/<svg[^>]*>/)[1].split('</svg>')[0].trim()]))
const notes=JSON.parse(read('release.json'))
if(notes.version!==process.argv[3])throw Error('Update release.json for this build')
require('./release-notes.cjs')(notes)
const brands = {}, symbols=[]
for(const file of fs.readdirSync('../assets').filter(f=>f.endsWith('.svg'))){
 const svg=read('../assets/'+file)
 if(/<script|[\s]on\w+=|<foreign|href=/i.test(svg))throw Error(file)
 const key=file.split('.')[0].split('-')[0]
 const symbol=svg.replace(/^<svg[^>]*>/,tag=>tag.replace(/ (width|height)="[^"]*"/g,''))
 symbols.push(symbol.replace('<svg ', '<symbol id="brand-'+key+'" ').replace('</svg>','</symbol>'))
 if(key==='github')icons.github='<use stroke="none" href="#brand-github"/>'
 else brands[key]='<svg viewBox="0 0 24 24"><use href="#brand-'+key+'"/></svg>'
}
// Embed only WOFF2 so math stays offline in the network-blocked WebView.
const mathCSS=read('vendor/katex/katex.min.css').replace(/url\((fonts\/[\w.-]+\.woff2)\)[^;}]+/g,(_,font)=>
 'url(data:font/woff2;base64,'+fs.readFileSync('vendor/katex/'+font).toString('base64')+') format("woff2")')
const asset=name=>require('path').join(process.argv[2],'assets',name)
fs.copyFileSync('vendor/modelinfo.tsv',asset('modelinfo.tsv'))
fs.copyFileSync('vendor/highlight/highlight.min.js',asset('highlight.js'))
fs.writeFileSync(asset('math.js'),read('vendor/katex/katex.min.js')+'\n;document.head.appendChild(document.createElement("style")).textContent='+JSON.stringify(mathCSS))
const html = read('index.in.html')
 .replace('<body>',()=>'<body><svg aria-hidden="true" width="0" height="0" style="position:absolute"><defs>'+symbols.join('')+'</defs></svg>')
 .replace('/*sources*/',()=> 'const appVersion='+JSON.stringify(process.argv[3])+', bundledNotes='+JSON.stringify(notes)+';\n'+read('changelog.js')+'\n;\n/*sources*/')
 .replace('/*styles*/',()=>read('app.css')+'\n'+read('sheet.css')+'\n'+read('android.css')+'\n'+read('reading.css')+'\n'+read('library.css')+'\n'+read('finish.css'))
 .replace('/*sources*/',()=> 'function loadMarkdown(){const module={exports:{}},exports=module.exports;\n'+read('vendor/markdown-it/markdown-it.umd.min.js')+'\n;return module.exports}\nconst icons = '+JSON.stringify(icons)+', brands = '+JSON.stringify(brands)+'\n'+read('locale.js')+'\n'+read('app.js')+'\n'+read('reader.js')+'\n'+read('native.js')+'\n'+read('backup.js')+'\n'+read('sync.js')+'\n'+read('catalog.js')+'\n'+read('sheets.js')+'\n'+read('conversation.js')+'\n'+read('library.js')+'\n'+read('updates.js')+'\n'+read('attachments.js')+'\n'+read('sharing.js')+'\n'+read('interactions.js')+'\n'+read('events.js'))
 .replace('<!--credits-->',()=>['../assets/lucide-LICENSE','../assets/lobe-LICENSE','vendor/markdown-it/LICENSE','vendor/highlight/LICENSE','vendor/katex/LICENSE','vendor/modelinfo-LICENSE'].map((path,i)=>
  '<template id="license-'+i+'">'+read(path).replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template>').join(''))
fs.writeFileSync(require('path').join(process.argv[2],'assets','index.html'),html)
