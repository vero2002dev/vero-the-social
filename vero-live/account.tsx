import {createClient} from '@supabase/supabase-js'
import {createRoot} from 'react-dom/client'
import {useState,useRef} from 'react'
import {ArrowLeft,Check,LockKeyhole,Eye,EyeOff,CircleDashed,ShieldCheck,LogOut,UserRound} from 'lucide-react'
const supabase=createClient(process.env.VERO_URL!,process.env.VERO_KEY!,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}})
const languages=['pt','en','es']
const langIndex=Math.max(0,languages.indexOf(new URLSearchParams(location.search).get('lang')||navigator.language.slice(0,2)))
const lang=languages[langIndex]
document.documentElement.lang=lang
const t=(pt:string,en:string,es:string)=>[pt,en,es][langIndex]
const link='/?lang='+lang
type Status={admin?:boolean,overview?:Record<string,number>,accepting?:boolean,available:boolean,requested:boolean,verified:boolean,terms:boolean,adult:boolean,eligible:boolean}
const accountLabel=t('Conta VERO','VERO account','Cuenta VERO')
function App(){
 const [active,login]=useState(false),[busy,wait]=useState(false),[problem,feedback]=useState(''),[visible,toggle]=useState(false),[status,update]=useState<Status|null>(null)
 const [confirm,review]=useState(false)
 async function changeIntake(){
   if(!status?.admin||typeof status.accepting!=='boolean')return
   const {data,error}=await supabase.rpc('vero_live_set_intake',{accepting_new:!status.accepting,expected:status.accepting})
   review(false)
   if(error||!data?.admin){update(null);throw Error('check')}
   update(data)
 }
 const pass=useRef<HTMLInputElement>(null)
 async function check(request_access:boolean|null=null){
 const {data,error}=await supabase.rpc('vero_live_status',{request_access})
 review(false);if(error||typeof data?.available!=='boolean'){update(null);throw Error('check')}
 update(data)
 }
 async function run(task:()=>Promise<void>){
 if(busy)return
 wait(true);feedback('')
 try{await task()}catch(e){
 feedback(e instanceof Error&&e.message==='signin'?t('Não foi possível entrar. Confirma o email e a palavra-passe da tua conta VERO.','Could not sign in. Check your VERO email and password.','Comprueba tu correo y contraseña de VERO.'):t('Não foi possível confirmar o estado da conta. Tenta novamente.','Could not confirm account status. Please retry.','No se pudo confirmar el estado. Inténtalo de nuevo.'))
 }finally{wait(false)}
 }
 async function leave(){try{await supabase.auth.signOut({scope:'local'})}finally{location.replace(link)}}
 const line=(label:string,done:boolean)=><div className="criterion">{done?<Check size={19}/>:<CircleDashed size={19}/>} {label}<small>{done?t('OK','OK','OK'):t('Pendente','Pending','Pendiente')}</small></div>
 return <div className="wrap">
 <div className="accountTop"><a href={link}><img src="/favicon.svg" alt=""/>vero</a>{active?<button disabled={busy} onClick={leave}><LogOut size={18}/>{t('Sair','Sign out','Salir')}</button>:<a href={link}><ArrowLeft size={17}/>Demo</a>}</div>
 <div className="access">
 <div className="eyebrow"><ShieldCheck size={17}/> VERO LIVE · 18+</div>
 <h1>{status?.admin?t('Painel VERO','VERO dashboard','Panel VERO'):active?t('O teu acesso','Your access','Tu acceso'):accountLabel}</h1>
 {!active?<><p>{t('Entra com uma conta VERO existente para consultar o teu estado ou pedir acesso à beta. Os perfis da demo são fictícios.','Use an existing VERO account to check your status or request beta access. Demo profiles are fictional.','Entra con una cuenta VERO existente para consultar tu estado o solicitar acceso a la beta. Los perfiles de la demo son ficticios.')}</p>
 <form onSubmit={e=>{e.preventDefault();const inputs=new FormData(e.currentTarget);void run(async()=>{
 const {data,error}=await supabase.auth.signInWithPassword({email:String(inputs.get('email')).trim(),password:String(inputs.get('password'))})
 if(pass.current)pass.current.value=''
 if(error||!data.session)throw Error('signin')
 login(true);await check()
 })}}>
 <label>Email<input type="email" autoComplete="username" name="email" required maxLength={254} placeholder="email@example.com"/></label>
 <label>{t('Palavra-passe','Password','Contraseña')}<span className="field"><input ref={pass} type={visible?'text':'password'} name="password" autoComplete="current-password" required/><button type="button" aria-label={t('Mostrar ou ocultar','Show or hide','Mostrar u ocultar')} aria-pressed={visible} onClick={()=>toggle(!visible)}>{visible?<EyeOff size={20}/>:<Eye size={20}/>}</button></span></label>
 <button className="cta" disabled={busy}><UserRound size={20}/>{busy?'…':t('Entrar','Sign in','Entrar')}</button></form>
 <small><LockKeyhole size={15}/>{t('A sessão termina neste navegador quando recarregas ou fechas a página.','Reloading or closing this page clears the local session.','Recargar o cerrar esta página borra la sesión local.')}</small></>:<>
 {status?.admin&&status.overview?<div className="manager">
 <div className="role"><ShieldCheck size={18}/>{t('Administrador','Administrator','Administrador')}</div>
 <div className="stats">{[
 ['requests',t('Pedidos da beta','Beta requests','Solicitudes beta')],
 ['profiles',t('Perfis','Profiles','Perfiles')],
 ['pending',t('Verificações pendentes','Pending checks','Verificaciones pendientes')],
 ['checked',t('Maioridade confirmada','Age 18+ confirmed','Mayoría de edad confirmada')],
 ['matches','Matches'],['reports',t('Denúncias','Reports','Denuncias')]
 ].map(([k,label])=><div key={k}><b>{status.overview![k]}</b><span>{label}</span></div>)}</div>
 <div className="intake"><b>{t('Pedidos de acesso','Beta requests','Solicitudes')}</b><em>{status.accepting?t('Abertos','Open','Abiertas'):t('Em pausa','Paused','En pausa')}</em></div>
 {confirm?<><p>{status.accepting?t('Suspender novos pedidos? Os pedidos anteriores ficam guardados.','Pause new requests? Existing requests will be kept.','¿Pausar nuevas solicitudes? Se conservan las anteriores.'):t('Voltar a aceitar novos pedidos?','Accept new requests again?','¿Volver a aceptar solicitudes?')}</p>
 <button className="cta" disabled={busy} onClick={()=>run(changeIntake)}>{t('Confirmar','Confirm','Confirmar')}</button>
 <button className="refresh" disabled={busy} onClick={()=>review(false)}>{t('Cancelar','Cancel','Cancelar')}</button></>:<button className="btn" disabled={busy} onClick={()=>review(true)}>{status.accepting?t('Pausar pedidos','Pause requests','Pausar solicitudes'):t('Reabrir pedidos','Reopen requests','Reabrir solicitudes')}</button>}
 <small><LockKeyhole size={15}/>{t('Live fechado. A gestão é independente do perfil de participante.','Live is closed. Admin access is separate from participation.','Live cerrado. La gestión es independiente del perfil de participante.')}</small></div>:status?.available?<><p>{t('O Live entre utilizadores ainda está fechado. Um pedido de acesso não substitui a verificação.','Live between users is still closed. Requesting access does not verify your account.','Live entre usuarios sigue cerrado. Solicitar acceso no verifica tu cuenta.')}</p>
 {line(t('Email confirmado','Confirmed email','Correo confirmado'),true)}
 {line(t('Termos aceites','Terms accepted','Términos aceptados'),status.terms)}
 {line(t('Identidade','Identity','Identidad'),status.verified)}
 {line(t('Maioridade','Age 18+','Mayoría de edad'),status.adult)}
 {line(t('Pedido de acesso','Access request','Solicitud de acceso'),status.requested)}
 <p>{t('Guardamos apenas o identificador da conta e a data do pedido. Podes retirar o pedido quando quiseres.','Only the account ID and request date are saved. Withdraw anytime.','Solo guardamos el identificador de cuenta y la fecha. Puedes retirar tu solicitud cuando quieras.')}</p>
 <button className={status.requested?'btn':'cta'} disabled={busy||(!status.requested&&status.accepting===false)} onClick={()=>run(()=>check(!status.requested))}>{!status.requested&&status.accepting===false?t('Pedidos em pausa','Requests paused','Solicitudes en pausa'):status.requested?t('Retirar pedido','Withdraw request','Retirar solicitud'):t('Pedir acesso à beta','Request beta access','Solicitar acceso')}</button></>:status?<p>{t('Acesso indisponível para esta conta.','Access unavailable for this account.','Acceso no disponible para esta cuenta.')}</p>:null}
 <button className="refresh" disabled={busy} onClick={()=>run(()=>check())}>{busy?'…':t('Atualizar estado','Refresh status','Actualizar estado')}</button></>}
 {!!problem&&<p role="alert">{problem}</p>}</div></div>
}
createRoot(document.getElementById('app')!).render(<App/>)
