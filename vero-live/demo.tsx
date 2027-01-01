'use client'
import {useEffect,useRef,useState} from 'react'
import {Globe2,Languages,Film,Check,Radio,Compass,MessageCircleHeart,MonitorSmartphone,SlidersHorizontal,Ellipsis,MapPin,Heart,SkipForward,Mic,MicOff,Video,VideoOff,PhoneOff,Shuffle,X,Pause,Play,Clapperboard,MessagesSquare,ChevronDown,ChevronUp,Dices,ShieldCheck,BadgeCheck,CircleHelp,Keyboard,LockKeyhole,Send,ChevronLeft} from 'lucide-react'

import regions from './regions.json'
const lang=document.documentElement.lang.slice(0,2)
const codes=Array.from(new Set(['PT','BR','CV','AO','MZ','GW','ST','GQ','JP','MX','GB','FR','AU','US',...regions]))
const names=new Intl.DisplayNames([lang],{type:'region'})
const countries=codes.map(c=>names.of(c)||c)

const norm=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
const people=[
 [0,'Maya',31,'Lisboa',0,1,'🎧 Techno|🌊 Praia|🍣 Sushi','Se me levas a dançar, já começámos bem.','Qual é a música que te faz sair da mesa para dançar?',true],
 [8,'Emi',32,'Tóquio',8,1,'🍵 Matcha|📷 Foto|🎷 Jazz','A colecionar cafés e discos.','Qual foi o último disco que compraste?',true],
 [1,'Luísa',36,'São Paulo',1,1,'🎞️ Cinema|🍝 Massas|🛼 Patins','Uma pizza, um filme ruim e alguém que ria comigo.','Qual é aquele filme que sabes de cor?',false],
 [9,'Diego',35,'Cidade do México',9,2,'📚 Livros|🌮 Tacos|🎸 Rock','Perco a noção do tempo nas livrarias.','O que estás a ler?',true],
 [10,'Anika',30,'Londres',10,1,'🏃 Running|🎨 Arte|🎛️ House','Domingos de galeria e noites de house.','Que exposição gostavas de ver?',false],
 [2,'Nádia',32,'Praia',2,1,'🎙️ Morna|⛰️ Trilhos|📚 Livros','Nasci na ilha e gosto de me perder na cidade.','Para onde me levavas num domingo sem planos?',true],
 [5,'Dário',33,'Luanda',3,2,'🏀 Basket|🍳 Cozinha|🎵 Jazz','Eu faço o jantar. A playlist fica contigo.','Que prato te lembra a tua infância?',true],
 [11,'Malik',34,'Paris',11,2,'🎛️ House|🛹 Skate|🎹 Piano','A produzir o meu primeiro EP.','Que som te faz viajar?',false],
 [12,'Ruby',33,'Sydney',12,1,'🏄 Surf|☕ Café|🪩 Disco','Dias de sol, noites de disco.','O que fazes antes do café?',true],
 [13,'Noah',38,'Nova Iorque',13,2,'🍜 Ramen|📷 Foto|🏀 NBA','A descobrir a cidade a pé.','Em que cidade viverias um ano?',true],
 [4,'Leonor',41,'Lisboa',0,1,'☕ Café|📷 Fotografia|🚲 Bicicleta','Tenho sempre um cantinho novo de Lisboa para mostrar.','Qual é a tua esplanada favorita?',false],
 [6,'Yara',34,'Maputo',4,1,'🏄 Surf|🎶 Soul|🪩 Dança','O mar é o meu sítio favorito. E o teu?','Pôr do sol na praia ou festa até de manhã?',true],
 [7,'Caio',35,'Recife',1,2,'🎸 Guitarra|🎨 Arte|🍕 Pizza','Sempre a um concerto de distância.','Qual foi o melhor concerto da tua vida?',false]
] as const
const base={gender:0,min:18,max:80,place:2,areas:[0,1,2,3,4,5,6,7]}
const blank={filters:base,likes:[] as number[],blocked:[] as number[],reports:{} as Record<number,string>,messages:{} as Record<number,string[]>,pending:false,day:'',count:0,pro:false}
const photo=(i:number)=>'/photos/'+i+'.webp'
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Lisbon'})
const key='vero-world-v2'
function pic(id:number){return <img className="avatar" alt="" src={photo(id)}/>}

export default function Page(){
 const [find,search]=useState(''),[chem,chemistry]=useState(true),[clip,preview]=useState(''),[issue,error]=useState('')
 const upload=useRef<HTMLInputElement>(null)
 useEffect(()=>()=>{if(clip)URL.revokeObjectURL(clip)},[clip])
 const ordered=codes.map((_,i)=>i).filter(i=>norm(countries[i]+' '+codes[i]).includes(norm(find))).sort((i,j)=>countries[i].localeCompare(countries[j],lang))
 function choose(locale:string){try{localStorage.setItem('veroLanguage',locale)}catch{}location.replace('/?lang='+locale)}
 const [s,save]=useState(blank),[loaded,load]=useState(false),[f,set]=useState(base)
 const [tab,go]=useState('Live'),[panel,modal]=useState(''),[pos,move]=useState(0),[chat,select]=useState(-1),[draft,write]=useState('')
 const [seconds,tick]=useState(0),[paused,pause]=useState(false),[q,ask]=useState(-1),[toast,say]=useState(''),[ended,stop]=useState(false)
 const [mic,talk]=useState(true),[cam,show]=useState(true),[drag,shift]=useState(0),[burst,pulse]=useState(0)
 const dialog=useRef<HTMLDialogElement>(null),start=useRef<number|null>(null),last=useRef(0),wheel=useRef(0),thread=useRef<HTMLDivElement>(null)
 const {likes,blocked,messages,pending,pro,filters:a}=s
 const pool=people.filter(p=>!blocked.includes(p[0])&&p[2]>=a.min&&p[2]<=a.max&&(!a.gender||a.gender===p[5])&&(a.place===2||(a.place===1?p[3]==='Lisboa':a.areas.includes(p[4]))))
 const list=people.filter(p=>p[9]&&likes.includes(p[0])&&!blocked.includes(p[0]))
 const person=(chat>=0?list.find(x=>x[0]===chat):pool[pos%pool.length])||people[0]
 const [id,name,age,city,country,,tags,bio,question,accept]=person
 const live=tab==='Live',view=live||tab==='Discover',match=likes.includes(id)&&accept,cap=pro?150:20
 const active=view&&!pending&&!ended&&pool.length>0
 const questions=[question,'Como seria o teu primeiro date perfeito?','Que música tens em repeat?','És mais de planear ou improvisar?','Um talento que ninguém adivinharia?']
 const count=loaded&&s.day===today()?s.count:0
 function patch(v:Partial<typeof blank>){save(old=>({...old,...v}))}
 function close(){modal('')}
 function open(t:string){say('');if(t==='filters'){set(a);search('')};modal(t)}
 function reset(n=0){chemistry(true);move(n);tick(0);pause(false);ask(-1);shift(0);pulse(0);say('');last.current=0}
 function to(t:string){close();go(t);select(-1);write('');stop(false);reset()}
 function enter(i:number){to('Matches');select(i)}
 function next(d=1){
 if(!active||panel)return
 if(pool.length<2){say('Só há um perfil com estes filtros.');tick(0);if(!live)pause(true);return}
 if(live){if(d<0)return;if(count>=cap){open('pro');return}patch({count:count+1,day:today()})}
 reset(Math.max(0,pos+d))
 }
 function like(){
 if(!active||panel)return
 if(match){enter(id);return}
 pulse(n=>n+1)
 if(!likes.includes(id))patch({likes:[id,...likes]})
 if(accept)open('match');else say('Like privado. Só aparece se for mútuo.')
 }
 function block(reason=''){
 const m={...messages};delete m[id]
 patch({blocked:[...blocked,id],likes:likes.filter(n=>n!==id),messages:m,reports:reason?{...s.reports,[id]:reason}:s.reports})
 to(tab);say(reason?'Denúncia simulada. Perfil bloqueado.':'Perfil bloqueado nesta demo.')
 }
 useEffect(()=>{try{const data=localStorage.getItem(key);if(data)save(JSON.parse(data))}catch{}load(true)},[])
 useEffect(()=>{if(loaded)try{localStorage.setItem(key,JSON.stringify(s))}catch{say('Não foi possível guardar a demo neste navegador.')}},[loaded,s])
 useEffect(()=>{if(!panel)return;const d=dialog.current!;d.showModal();return()=>d.close()},[panel])
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>say(''),2300);return()=>clearTimeout(t)},[toast])
 useEffect(()=>{if(!active||paused||panel)return;const t=setInterval(()=>tick(n=>n+1),1000);return()=>clearInterval(t)},[active,paused,panel,pos,tab])
 useEffect(()=>{if(active&&!live&&seconds>=15&&!paused&&!panel)next()})
 useEffect(()=>{if(thread.current)thread.current.scrollTop=thread.current.scrollHeight},[messages,chat])
 useEffect(()=>{if(!active||panel)return;const key=(e:KeyboardEvent)=>{if(e.metaKey||e.ctrlKey||e.repeat)return;if(e.key==='ArrowDown')next();if(e.key==='ArrowUp'&&!live)next(-1);if(e.key.toLowerCase()==='l')like()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)})
 function nav(t:string,icon:React.ReactNode){return <button className={'nav '+(t==='Perfil'?'usernav':t)} aria-current={tab===t?'page':undefined} onClick={()=>to(t)}>{icon}<span>{t}</span>{t==='Matches'&&!pending&&list.length>0&&<i>{list.length}</i>}</button>}
 function row(label:string,fn:()=>void){return <button className="row" onClick={fn}>{label}</button>}
 function cta(label:string,fn:()=>void){return <button className="cta" onClick={fn}>{label}</button>}
 function room(){open('filters')}
 function badge(){return <BadgeCheck aria-label="Verificação simulada" className="badge"/>}
 const time=live?seconds:Math.max(0,15-seconds)
 return <main><nav>
 <button className="brand" aria-label="VERO" onClick={()=>to('Live')}><img src="/favicon.svg" alt=""/>vero</button>
 {nav('Live',<Radio/>)}{nav('Discover',<Compass/>)}
 <button className="room" aria-label="Ajustar filtros" onClick={room}><SlidersHorizontal/><b>Filtros</b></button>
 {nav('Matches',<MessageCircleHeart/>)}{nav('Perfil',pic(3))}
 </nav>
 <section>
 {active?<div className="viewer">
 <article key={tab+pos+'-'+id} style={{transform:'translateY('+drag+'px)'}} onPointerDown={e=>{if((e.target as HTMLElement).closest('button')||e.button!==0)return;start.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)}}
 onPointerMove={e=>{if(start.current!==null)shift(Math.max(-120,Math.min(70,(e.clientY-start.current)*.5)))}}
 onPointerCancel={()=>{shift(0);start.current=null}}
 onPointerUp={e=>{if(start.current===null)return;const dy=e.clientY-start.current;start.current=null;shift(0);if(dy< -52)next();else if(dy>52&&!live)next(-1);else if(Math.abs(dy)<12){const now=Date.now();if(now-last.current<330){last.current=0;like()}else last.current=now}}}
 onWheel={e=>{if(Math.abs(e.deltaY)<20||e.ctrlKey)return;const now=Date.now(),elapsed=now-wheel.current;wheel.current=now;if(elapsed>450)next(e.deltaY>0?1:-1)}}>
 <img className="portrait" draggable={false} src={photo(id)} alt={name+', perfil de demonstração'}/>
 <header><button className="stamp" onClick={()=>open('help')}>{live?<strong>● LIVE</strong>:<Clapperboard size={17}/>}{[Math.floor(time/60),time%60].map(n=>String(n).padStart(2,'0')).join(':')}<span>Demo 18+</span></button>
 <button className="round locale" aria-label="Idioma" onClick={()=>open('language')}><Globe2 size={17}/>{lang.toUpperCase()}</button><button className="round" aria-label="Bloquear ou denunciar" onClick={()=>open('safe')}><Ellipsis/></button></header>
 {live?<button className="self" onClick={()=>open('help')}>{cam?pic(3):<VideoOff/>}<span>Tu {!mic&&<MicOff size={12}/>}</span></button>:<button className="round pause" aria-label={paused?'Continuar':'Pausa'} onClick={()=>pause(!paused)}>{paused?<Play/>:<Pause/>}</button>}
 {live&&seconds>=30&&chem&&!likes.includes(id)&&q<0&&<div className="chem"><b>✦ Chemistry</b><div>Queres voltar a falar?</div><button onClick={()=>chemistry(false)}>Agora não</button><button onClick={like}>Sim ♥</button></div>}
 <div className={'copy '+(live?'':'story')}>
 {q>=0&&<div className="question"><div className="line"><Dices size={16}/>Quebra-gelo<button aria-label="Outra pergunta" onClick={()=>ask((q+1)%questions.length)}><Shuffle size={17}/></button><button aria-label="Fechar pergunta" onClick={()=>ask(-1)}><X size={18}/></button></div>{questions[q]}</div>}
 <button onClick={()=>open('person')}><h1>{name}, {age}</h1>{badge()}</button>
 <div className="city"><MapPin size={16}/>{city}, {countries[country]}</div>
 {!live&&<div className="bio">{seconds<8?bio:question}</div>}
 <div className="tags">{tags.split('|').map(t=><span key={t}>{t}</span>)}</div>
 </div>
 <aside><button onClick={like}><span className={'round pink'+(likes.includes(id)?' liked':'')}>{match?<MessagesSquare/>:<Heart size={30} fill="currentColor"/>}</span>{match?'Chat':likes.includes(id)?'Gostei':'Like'}</button>
 <button onClick={()=>live?ask((q+1)%questions.length):open('person')}><span className="round">{live?<Dices size={27}/>:<ShieldCheck/>}</span>{live?'Pergunta':'Perfil'}</button>
 <button onClick={()=>next()}><span className="round lime"><SkipForward fill="currentColor" size={26}/></span>Passar</button></aside>
 {live?<footer><button className="round" aria-label="Microfone simulado" onClick={()=>{talk(!mic);say(mic?'Microfone desligado na demo':'Microfone ligado na demo')}}>{mic?<Mic/>:<MicOff/>}</button><button className="round" aria-label="Câmara simulada" onClick={()=>show(!cam)}>{cam?<Video/>:<VideoOff/>}</button><button className="round red" aria-label="Terminar chamada" onClick={()=>stop(true)}><PhoneOff size={21}/></button></footer>:<progress max="15" value={seconds}/>}
 {!!burst&&<Heart key={burst} className="burst" fill="currentColor" size={110}/>}
 </article>
 <div className="keys">{!live&&pos>0&&<button className="round" aria-label="Anterior" onClick={()=>next(-1)}><ChevronUp/></button>}<button className="round" aria-label="Seguinte" onClick={()=>next()}><ChevronDown/></button></div>
 </div>:<div className="screen">
 {tab==='Perfil'?<><h2>O meu perfil</h2><a className="accountLink" href={'/account.html?lang='+lang}><LockKeyhole size={18}/>{lang==='pt'?'Entrar na conta VERO':lang==='es'?'Entrar en VERO':'Sign in to VERO'}</a><h3>{pic(3)} Alex, 39 {!pending&&badge()}</h3><p>Lisboa · Perfil fictício</p>
 <button className="cta" onClick={()=>open('video')}><Film size={20}/>Testar vídeo de apresentação</button>
 <button className="row" onClick={()=>open('language')}><Languages/>Idioma · {lang.toUpperCase()}</button>
 {row((pro?'Premium':'Grátis')+' · '+count+' de '+cap+' saltos hoje',()=>open('pro'))}
 {row('Verificação 18+ · '+(pending?'Pendente':'Simulada'),()=>open('verify'))}
 {row('Filtros gratuitos',()=>open('filters'))}

 {row('Perfis bloqueados · '+blocked.length,()=>open('blocked'))}
 {row('Como funciona',()=>open('help'))}{row('Reiniciar a demo',()=>open('reset'))}
 </>:pending?<><h2>Primeiro, a verificação</h2><p>Apenas adultos verificados podem participar.</p>{cta('Simular verificação',()=>open('verify'))}</>:ended?<><h2>Chamada terminada</h2><p>Simulação concluída.</p>{cta('Voltar ao Live',()=>to('Live'))}{row('Ajustar filtros',room)}</>:view?<><h2>Sem perfis por aqui</h2><p>Nenhum perfil de demonstração corresponde aos teus filtros.</p>{cta('Ajustar filtros',()=>open('filters'))}{row('Gerir bloqueios',()=>open('blocked'))}</>:chat>=0?<div className="chat"><div className="line"><button className="round" aria-label="Voltar" onClick={()=>to('Matches')}><ChevronLeft/></button>{pic(id)}<b>{name}</b>{badge()}<button className="round" aria-label="Segurança" onClick={()=>open('safe')}><ShieldCheck/></button></div>
 <div className="thread" ref={thread}><p>Chat simulado. Usa apenas dados fictícios. As mensagens ficam neste navegador.</p><div>{question}</div>{messages[id]?.map((m,i)=><div key={i} className="out">{m}</div>)}</div>
 <form className="line" onSubmit={e=>{e.preventDefault();if(!draft.trim())return;patch({messages:{...messages,[id]:[...(messages[id]||[]),draft.trim()]}});write('')}}><input aria-label="Mensagem" placeholder="Escreve uma mensagem…" value={draft} maxLength={500} onChange={e=>write(e.target.value)}/><button className="round lime" aria-label="Enviar" disabled={!draft.trim()}><Send/></button></form></div>:<><h2>Matches</h2>{list.length?<><p>Conversas simuladas neste dispositivo</p>{list.map(x=><button key={x[0]} className="row" onClick={()=>enter(x[0])}>{pic(x[0])}{x[1]}, {x[2]} {badge()}</button>)}</>:<><p>Quando há like dos dois lados, a conversa fica aqui.</p>{cta('Ir para o Live',()=>to('Live'))}</>}</>}
 </div>}
 </section>
 <button className="private" onClick={()=>open('help')}><LockKeyhole size={15}/>Demo interativa <CircleHelp size={15}/></button>
 <button className="short" onClick={()=>open('help')}><Keyboard size={18}/>Atalhos</button>
 {toast&&<div className="toast" role="status">{toast}</div>}
 {panel&&<dialog key={panel} ref={dialog} onCancel={close} onClick={e=>{if(e.target===dialog.current)close()}}>
 <div className={'body '+panel}><button className="round close" aria-label="Fechar" onClick={close}><X size={20}/></button>

 {panel==='language'&&<><h2>Idioma</h2>{[['pt','Português'],['en','English'],['es','Español']].map(([c,label])=><button key={c} className="row" onClick={()=>choose(c)}>{label} {lang===c&&<Check color="var(--l)"/>}</button>)}</>}
 {panel==='video'&&<><h2>Apresentação</h2><p>Escolhe um vídeo de até 30 segundos. Só tu o vês e fica neste dispositivo até fechares a página.</p>
 <input hidden ref={upload} type="file" accept="video/*" onChange={e=>{const file=e.target.files?.[0];if(!file)return;error('');preview(URL.createObjectURL(file));e.target.value=''}}/>
 {clip&&<video className="intro" controls playsInline src={clip} onError={()=>{error('Formato indisponível. Tenta outro vídeo.');preview('')}} onLoadedMetadata={e=>{if(!(e.currentTarget.duration<=30)){error('O limite é de 30 segundos.');preview('')}}}/>}
 {issue&&<p role="alert">{issue}</p>}
 {cta('Escolher vídeo',()=>upload.current?.click())}
 {clip&&row('Remover vídeo',()=>preview(''))}</>}
 {panel==='match'&&<><h2>Like mútuo</h2><div className="pair">{pic(3)}{pic(id)}<Heart fill="white"/></div><h1>É match!</h1><p>Tu e {name} deram like. Já podem conversar.</p>{cta('Abrir chat',()=>enter(id))}<button className="btn" onClick={close}>{live?'Continuar no Live':'Voltar ao Discover'}</button><small>Match simulado · Perfil fictício</small></>}
 {panel==='safe'&&<><h2>Segurança</h2><p>Bloquear remove o match e o chat neste navegador.</p>{row('Bloquear '+name,()=>block())}{row('Denunciar e bloquear',()=>open('report'))}{live&&row('Terminar chamada',()=>{stop(true);close()})}</>}
 {panel==='report'&&<><h2>O que aconteceu?</h2><p>Denúncia de teste local. O perfil será bloqueado.</p>{['Suspeita de menor de idade','Nudez ou conteúdo sexual','Abuso ou assédio','Identidade falsa ou spam'].map(label=><button key={label} className="row" onClick={()=>block(label)}>{label}</button>)}</>}
 {panel==='blocked'&&<><h2>Perfis bloqueados</h2>{!blocked.length&&<p>Não há perfis bloqueados.</p>}{people.filter(x=>blocked.includes(x[0])).map(x=><button key={x[0]} className="row" onClick={()=>{patch({blocked:blocked.filter(i=>i!==x[0])});close()}}>Desbloquear {x[1]}</button>)}</>}
 {panel==='person'&&<><h2>{name}, {age} {badge()}</h2><p>{city}, {countries[country]}</p><p>{bio}</p><small>Perfil fictício com verificação simulada.</small>{row('Bloquear ou denunciar',()=>open('safe'))}</>}
 {panel==='verify'&&<><h2>Verificação 18+</h2><a className="accountLink" href={'/account.html?lang='+lang}>{lang==='pt'?'Consultar conta real':lang==='es'?'Ver cuenta real':'Check real account'}</a><p>Teste de acesso antes e depois de confirmar idade e identidade. Sem documentos nem dados biométricos.</p>{cta(pending?'Simular aprovação':'Testar acesso por verificar',()=>{patch({pending:!pending});to('Live')})}</>}
 {panel==='reset'&&<><h2>Recomeçar a demo?</h2><p>Apaga os matches, mensagens, filtros, bloqueios e saltos de teste deste navegador.</p>{cta('Reiniciar',()=>{save(blank);preview('');error('');show(true);talk(true);to('Live')})}</>}
 {panel==='pro'&&<><h2>Mais saltos no Live</h2><p>{count} de {cap} saltos usados. São 20 por dia no plano grátis e 150 no Premium de teste. Os filtros são sempre grátis. O contador reinicia à meia-noite de Lisboa.</p>{cta(pro?'Voltar ao plano grátis':'Simular Premium',()=>{patch({pro:!pro});close()})}<p>Simulação sem pagamentos nem subscrições.</p></>}
 {panel==='help'&&<><h2>Demo interativa</h2><p>Perfis fictícios, fotografias geradas por IA e verificação simulada. Os vídeos de teste ficam no dispositivo. As mensagens de teste ficam neste navegador.</p><p>Desliza para cima para passar. Dá dois toques para um like privado. Experimenta com a Maya para abrir o chat.</p><p>No Discover, cada apresentação dura 15 segundos e usa foto e texto. Desliza para baixo para voltar.</p><p>Atalhos no computador · ↓ Passar · ↑ Voltar no Discover · L Like</p>{cta('Ajustar filtros',room)}</>}
 {panel==='filters'&&<><h2>Filtros</h2><div className="scroll">
 <h4>Quero conhecer <small>Grátis</small></h4>
 <div className="seg">{['Todos','Mulheres','Homens'].map((g,gender)=><button key={g} aria-pressed={f.gender===gender} onClick={()=>set({...f,gender})}>{g}</button>)}</div>
 <h4>Idade <small>{f.min} – {f.max} anos</small></h4>
 <div className="range"><div style={{left:(f.min-18)/62*100+'%',right:(80-f.max)/62*100+'%'}}/>
 <input type="range" min={18} max={80} aria-label="Idade mínima" value={f.min} onChange={e=>set({...f,min:Math.min(+e.target.value,f.max-1)})}/>
 <input type="range" min={18} max={80} aria-label="Idade máxima" value={f.max} onChange={e=>set({...f,max:Math.max(+e.target.value,f.min+1)})}/></div>
 <h4>Localização</h4>
 <div className="seg">{['Países','Lisboa','Global'].map((g,place)=><button key={g} aria-pressed={f.place===place} onClick={()=>set({...f,place})}>{g}</button>)}</div>
 {f.place===0&&<><h4>{f.areas.length} / {countries.length} <button onClick={()=>set({...f,areas:base.areas})}>PT + BR + PALOP</button><button onClick={()=>set({...f,areas:[]})}>Limpar</button></h4>
 <input className="search" type="search" placeholder="Pesquisar país ou território" value={find} onChange={e=>search(e.target.value)}/>
 <div className="areas">{ordered.map(i=>{const c=countries[i];const on=f.areas.includes(i);return <button key={c} aria-pressed={on} onClick={()=>set({...f,areas:on?f.areas.filter(x=>x!==i):[...f.areas,i]})}>{on?'✓ ':''}{c}</button>})}</div></>}</div>
 <small className="regionInfo">{f.place===2?'Global · Todos os países e territórios':f.place===1?'Lisboa · Cidade do perfil de teste':f.areas.slice(0,3).map(i=>countries[i]).join(', ')+(f.areas.length>3?' +'+(f.areas.length-3):'')}</small><div className="line"><button className="btn" onClick={()=>{set(base);search('')}}>Repor</button><button className="cta" disabled={f.place===0&&!f.areas.length} onClick={()=>{patch({filters:f});to(view?tab:'Live')}}>Aplicar filtros</button></div></>}
 </div></dialog>}
 </main>
}
