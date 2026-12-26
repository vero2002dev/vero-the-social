const valid=['pt','en','es']
let preferred
try{preferred=localStorage.getItem('veroLanguage')}catch{}
const lang=[new URLSearchParams(location.search).get('lang'),preferred,navigator.language.slice(0,2),'en'].find(v=>valid.includes(v))
document.documentElement.lang=lang==='pt'?'pt-PT':lang
const script=document.createElement('script')
script.src='/app-'+lang+'.js?v=3'
script.onerror=()=>{document.querySelector('.loading').innerHTML='<a href="/">VERO · Recarregar / Reload</a>'}
document.head.appendChild(script)
