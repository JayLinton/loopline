const fs = require('fs')
const read = p => fs.readFileSync(p, 'utf8')
const lucide = '../assets/icons/'
const names = ('git-branch archive download upload radio panel-left square-pen search plus arrow-up arrow-down audio-lines mic ellipsis cog settings-2 orbit zap brain menu layers-2 feather bookmark chevron-down chevron-left chevron-right moon sun check copy rotate-cw file-text image images x pin pin-off pencil trash-2 type server key-round box circle-plus globe circle-check smartphone monitor palette info message-square share maximize-2 minimize-2 audio-waveform contrast monitor-smartphone scan-line history corner-down-left text-quote clipboard-check list-filter eye eye-off undo-2 focus').split(' ')
const icons = Object.fromEntries(names.map(n=>[n,read(lucide+n+'.svg').split(/<svg[^>]*>/)[1].split('</svg>')[0].trim()]))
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
const html = read('index.in.html')
 .replace('<body>',()=>'<body><svg aria-hidden="true" width="0" height="0" style="position:absolute"><defs>'+symbols.join('')+'</defs></svg>')
 .replace('/*sources*/',()=> 'const appVersion='+JSON.stringify(process.argv[3])+';\n/*sources*/')
 .replace('/*styles*/',()=>read('app.css')+'\n'+read('sheet.css')+'\n'+read('android.css'))
 .replace('/*sources*/',()=>read('vendor/markdown-it/markdown-it.umd.min.js')+'\n;const icons = '+JSON.stringify(icons)+', brands = '+JSON.stringify(brands)+'\n'+read('locale.js')+'\n'+read('app.js')+'\n'+read('reader.js')+'\n'+read('native.js')+'\n'+read('backup.js')+'\n'+read('catalog.js')+'\n'+read('sheets.js')+'\n'+read('events.js'))
 .replace('<!--credits-->',()=>['../assets/lucide-LICENSE','../assets/lobe-LICENSE','vendor/markdown-it/LICENSE'].map((path,i)=>
  '<template id="license-'+i+'">'+read(path).replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template>').join(''))
fs.writeFileSync(require('path').join(process.argv[2],'assets','index.html'),html)
