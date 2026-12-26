const fs=require('fs'),es=require('esbuild')
const base=fs.readFileSync('demo.tsx','utf8')
const rows=fs.readFileSync('languages.txt','utf8').trimEnd().split('\n').map(l=>l.split('|')).sort((a,b)=>b[0].length-a[0].length)
const keys=new RegExp(rows.map(([k])=>k.replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&')).join('|'),'g')
for(const [i,l] of ['pt','en','es'].entries()){
const translated=i?base.replace(keys,k=>rows.find(r=>r[0]===k)[i]):base
es.buildSync({stdin:{loader:'tsx',resolveDir:process.cwd(),contents:translated+"\nimport {createRoot} from 'react-dom/client'; createRoot(document.getElementById('app')).render(<Page/>)"},jsx:'automatic',nodePaths:process.env.NODE_PATH?[process.env.NODE_PATH]:[],bundle:true,define:{'process.env.NODE_ENV':'"production"'},legalComments:'inline',minify:true,outfile:'dist/app-'+l+'.js'})
}
const url=process.env.VERO_URL||'https://vero.invalid'
const key=process.env.VERO_KEY||'demo-only'
if(url!=='https://vero.invalid' && (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)||!key.startsWith('sb_publishable_'))) throw Error('Use a Supabase URL and publishable key')
if(url==='https://vero.invalid' && key!=='demo-only') throw Error('Missing VERO_URL')
fs.writeFileSync('dist/account.html',fs.readFileSync('account.template.html','utf8').replace('__URL__',url))
es.buildSync({entryPoints:['account.tsx'],jsx:'automatic',nodePaths:process.env.NODE_PATH?[process.env.NODE_PATH]:[],bundle:true,define:{'process.env.VERO_URL':JSON.stringify(url),'process.env.VERO_KEY':JSON.stringify(key),'process.env.NODE_ENV':'"production"'},legalComments:'inline',minify:true,outfile:'dist/account.js'})
