'use client';
import { useEffect,useRef,useState,type ReactNode } from 'react';
import { Camera, Check, ShieldCheck } from 'lucide-react';

type Challenge={id:string;code:string;expires_at:string};
const button='rounded-full bg-[#d2ff54] px-4 py-3 text-black font-semibold disabled:opacity-50';
async function compact(file:File){
  const image=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas'),ratio=Math.min(1,1800/Math.max(image.width,image.height));
    canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('image');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.86,.73,.60]){
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
      if(blob&&blob.size<=850000)return blob;
    }
  }finally{image.close();}
  throw Error('image');
}

export default function LivenessForm({children}:{children:ReactNode}){
  const [challenge,setChallenge]=useState<Challenge|null>(null),[clip,setClip]=useState<Blob|null>(null);
  const [preview,setPreview]=useState(''),[phase,setPhase]=useState<'idle'|'loading'|'ready'|'recording'|'recorded'|'sending'>('idle');
  const [error,setError]=useState(''),[seconds,setSeconds]=useState(0);
  const stream=useRef<MediaStream|null>(null),recorder=useRef<MediaRecorder|null>(null),timer=useRef<ReturnType<typeof setInterval>|null>(null);
  const camera=useRef<HTMLVideoElement>(null),mounted=useRef(true);
  function stop(){
    if(timer.current){clearInterval(timer.current);timer.current=null;}
    stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;
    if(camera.current)camera.current.srcObject=null;
  }
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(recorder.current?.state==='recording')recorder.current.stop();stop();};},[]);
  useEffect(()=>{if(!clip){setPreview('');return;}const url=URL.createObjectURL(clip);setPreview(url);return()=>URL.revokeObjectURL(url);},[clip]);
  async function issue(){
    setError('');setClip(null);setPhase('loading');
    try{
      const response=await fetch('/api/verification/challenge',{method:'POST',credentials:'same-origin',cache:'no-store'});
      if(!response.ok)throw Error('challenge');
      const data:Challenge=await response.json();
      if(!mounted.current)return;
      setChallenge(data);setPhase('ready');
    }catch{if(mounted.current){setError('Não foi possível gerar o código. Atualiza a página e tenta novamente.');setPhase('idle');}}
  }
  async function record(){
    if(!challenge||Date.parse(challenge.expires_at)<=Date.now()){setError('O código expirou. Pede um novo.');setPhase('idle');setChallenge(null);return;}
    setError('');setClip(null);setPhase('loading');
    try{
      if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined')throw Error('unsupported');
      const formats=['video/mp4','video/webm;codecs=vp8,opus','video/webm'];
      const mime= formats.find(f=>MediaRecorder.isTypeSupported(f));
      if(!mime)throw Error('unsupported');
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:480},height:{ideal:640},frameRate:{ideal:15,max:20}},audio:true});
      if(!mounted.current){media.getTracks().forEach(t=>t.stop());return;}
      if(!media.getVideoTracks().length||!media.getAudioTracks().length){media.getTracks().forEach(t=>t.stop());throw Error('tracks');}
      stream.current=media;
      const r=new MediaRecorder(media,{mimeType:mime,videoBitsPerSecond:450000,audioBitsPerSecond:48000});recorder.current=r;
      const parts:Blob[]=[];let failed=false;
      r.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
      r.onerror=()=>{failed=true;stop();if(mounted.current){setPhase('ready');setError('Falhou a gravação. Tenta novamente.');}};
      r.onstop=()=>{
        stop();if(!mounted.current||failed)return;
        const blob=new Blob(parts,{type:(r.mimeType||mime).split(';')[0]});
        if(blob.size<128||blob.size>1200000){setPhase('ready');setError('O vídeo ficou inválido ou demasiado grande. Grava novamente.');return;}
        setClip(blob);setPhase('recorded');
      };
      if(camera.current){camera.current.srcObject=media;void camera.current.play().catch(()=>{});}
      setSeconds(7);setPhase('recording');r.start();
      const started=Date.now();timer.current=setInterval(()=>{
        const remaining=Math.max(0,7-Math.floor((Date.now()-started)/1000));
        setSeconds(remaining);
        if(remaining===0&&r.state==='recording'){clearInterval(timer.current!);timer.current=null;r.stop();}
      },250);
    }catch{stop();if(mounted.current){setPhase('ready');setError('Não foi possível abrir a câmara e o microfone. Autoriza-os nas definições do navegador e tenta novamente.');}}
  }
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(phase!=='recorded'||!clip||!challenge||Date.parse(challenge.expires_at)<=Date.now()){
      setError('Grava uma prova de vida com um código válido antes de enviares.');return;
    }
    const form=new FormData(e.currentTarget);
    setError('');setPhase('sending');
    try{
      for(const field of ['selfie','proof','profile']){
        const file=form.get(field);if(!(file instanceof File)||!file.size)throw Error('image');
        form.set(field,await compact(file),field+'.jpg');
      }
      form.set('challenge',challenge.id);form.set('liveness',clip,clip.type==='video/mp4'?'liveness.mp4':'liveness.webm');
      const response=await fetch('/api/verification/submit',{method:'POST',credentials:'same-origin',body:form});
      if(response.redirected&&new URL(response.url).origin===location.origin){location.assign(response.url);return;}
      throw Error('submit');
    }catch{setError('Não foi possível enviar. Confirma que as fotografias são JPG, PNG ou WebP legíveis e tenta novamente.');setPhase('recorded');}
  }
  return <form onSubmit={submit} className="space-y-5">
    {children}
    <section className="rounded-2xl border border-white/15 bg-[#151518] p-4 space-y-3">
      <h2 className="flex items-center gap-2 text-xl font-bold"><ShieldCheck size={23}/> Prova de vida</h2>
      <p className="text-sm text-white/75">Grava 7 segundos com o rosto visível e diz o código em voz alta. Nos casais, ambos devem aparecer e dizer o código. A gravação só começa quando carregares no botão.</p>
      {challenge&&<div className="rounded-xl bg-black p-3 text-center"><p className="text-xs text-white/60">Código válido durante 10 minutos</p><p className="text-3xl tracking-[.2em] font-bold">{challenge.code}</p></div>}
      <video ref={camera} muted playsInline autoPlay className={'w-full rounded-xl aspect-[4/3] bg-black object-contain '+(phase==='recording'?'block':'hidden')}/>
      {phase==='recording'&&<p role="status">A gravar · {seconds}s</p>}
      {preview&&phase!=='recording'&&<video controls playsInline src={preview} className="w-full rounded-xl bg-black max-h-64"/>}
      {phase==='idle'&&<button type="button" className={button} onClick={issue}>Gerar código</button>}
      {phase==='loading'&&<p role="status">A preparar…</p>}
      {(phase==='ready'||phase==='recorded')&&<div className="flex gap-2 flex-wrap"><button type="button" className={button} onClick={record}><Camera className="inline mr-2" size={18}/>{clip?'Regravar':'Gravar vídeo'}</button><button type="button" className="underline px-2" onClick={issue}>Atualizar código</button></div>}
      {phase==='recorded'&&<p role="status" className="text-[#d2ff54] flex items-center gap-2"><Check size={18}/> Vídeo gravado. Ainda não foi enviado.</p>}
    </section>
    {error&&<p role="alert" className="rounded-lg border border-red-500/60 p-3">{error}</p>}
    <button className={button+' w-full'} type="submit" disabled={phase!=='recorded'}>{phase==='sending'?'A enviar…':'Enviar pedido'}</button>
  </form>;
}
