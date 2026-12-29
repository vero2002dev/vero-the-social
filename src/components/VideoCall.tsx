'use client';

import { useT } from '@/components/LocaleProvider';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import LiveChemistry from './LiveChemistry';
import { createClient } from '@/lib/supabase/client';

type Phase = 'idle' | 'incoming' | 'preparing' | 'ringing' | 'connecting' | 'live';
type Signal = { token: string; outgoing: boolean; offer: string; answer: string | null };

async function localDescription(pc: RTCPeerConnection, outgoing: boolean) {
  await pc.setLocalDescription(outgoing ? await pc.createOffer() : await pc.createAnswer());
  if (pc.iceGatheringState !== 'complete') await new Promise<void>((resolve, reject) => {
    const finish = () => { clearTimeout(timer); pc.removeEventListener('icegatheringstatechange', changed); resolve(); };
    const changed = () => { if (pc.iceGatheringState === 'complete') finish(); };
    const timer = window.setTimeout(() => {
      if (pc.localDescription?.sdp.includes('a=candidate:')) finish();
      else { pc.removeEventListener('icegatheringstatechange', changed); reject(Error('Sem ligação de rede para a chamada.')); }
    }, 8000);
    pc.addEventListener('icegatheringstatechange', changed);
    changed();
  });
  return pc.localDescription!.sdp;
}

export default function VideoCall({ room, allowStart = true, onFinish, safetyControls }: { room: string; allowStart?: boolean; onFinish?: () => void; safetyControls?: ReactNode }) {
  const t=useT();
  const local = useRef<HTMLVideoElement>(null);
  const remote = useRef<HTMLVideoElement>(null);
  const actions = useRef<{ start(): void; end(): void } | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const db = createClient();
    let mounted = true;
    let active: RTCPeerConnection | null = null;
    let camera: MediaStream | null = null;
    let invitation: Signal | null = null;
    let token: string | undefined;
    let negotiating = false;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout>;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    function clearWatchdog() { if (watchdog !== undefined) clearTimeout(watchdog); watchdog = undefined; }
    function watch(pc: RTCPeerConnection, ms: number) {
      clearWatchdog();
      watchdog = setTimeout(() => {
        if (pc === active && pc.connectionState !== 'connected') end('A ligação falhou. Tenta novamente.');
      }, ms);
    }
    function reset(note = '') {
      generation++;
      clearWatchdog();
      token = undefined; invitation = null; negotiating = false;
      camera?.getTracks().forEach(t => t.stop()); camera = null;
      if (active) { active.onconnectionstatechange = null; active.close(); active = null; }
      if (remote.current) remote.current.srcObject = null;
      if (local.current) local.current.srcObject = null;
      if (mounted) { setPhase('idle'); setMessage(note); setMuted(false); setCameraOff(false); }
    }
    const signal = (action: string, id?: string, sdp?: string) =>
      db.rpc('vero_video_signal', { p_room: room, p_action: action, p_token: id, p_sdp: sdp });
    function end(note = '') {
      const id = token || invitation?.token;
      reset(note);
      if (id) void Promise.resolve(signal('end', id)).catch(() => {});
    }
    async function start() {
      if (negotiating || active) return;
      negotiating = true;
      const run = ++generation;
      const offer = invitation;
      const id = offer?.token || crypto.randomUUID();
      token = id;
      setPhase('preparing'); setMessage('');
      try {
        const response = await fetch('/api/video/ice', { cache: 'no-store' });
        if (!response.ok) throw Error();
        const config: RTCConfiguration = await response.json();
        if (generation !== run) return;
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: 'user' } });
        if (generation !== run) { stream.getTracks().forEach(t => t.stop()); return; }
        camera = stream;
        const pc = new RTCPeerConnection(config);
        active = pc;
        if (local.current) local.current.srcObject = stream;
        stream.getTracks().forEach(t => pc.addTrack(t, stream));
        pc.ontrack = e => { if (remote.current) remote.current.srcObject = e.streams[0]; };
        pc.onconnectionstatechange = () => {
          if (pc !== active) return;
          if (pc.connectionState === 'connected') { clearWatchdog(); setPhase('live'); }
          else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') end('A ligação falhou. Tenta novamente.');
          else if (pc.connectionState === 'disconnected') watch(pc, 12000);
        };
        if (offer) await pc.setRemoteDescription({ type: 'offer', sdp: offer.offer });
        const sdp = await localDescription(pc, !offer);
        if (generation !== run) return;
        const result = await signal(offer ? 'answer' : 'offer', id, sdp);
        if (generation !== run) { await signal('end', id); return; }
        if (result.error) throw Error();
        negotiating = false;
        if (pc.connectionState !== 'connected') watch(pc, offer ? 30000 : 60000);
        setPhase(pc.connectionState === 'connected' ? 'live' : offer ? 'connecting' : 'ringing');
      } catch {
        if (generation === run) end('Não foi possível iniciar a chamada. Verifica a câmara, o microfone e a ligação.');
      }
    }
    async function poll() {
      const run = generation;
      try {
        const { data, error } = await signal('poll', token);
        if (!mounted || generation !== run) return;
        if (error) throw Error();
        if (negotiating) return;
        if (active && data?.token !== token) reset('A chamada terminou.');
        if (!active && data && !data.outgoing && !data.answer) { invitation = data; setPhase('incoming'); }
        else if (!active && invitation) reset();
        if (active && data?.outgoing && data.answer && !active.remoteDescription) {
          const pc = active;
          await pc.setRemoteDescription({ type: 'answer', sdp: data.answer });
          if (pc === active && pc.connectionState !== 'connected') { setPhase('connecting'); watch(pc, 30000); }
        }
      } catch { if (mounted && run === generation) reset('Não foi possível contactar a conversa.'); }
      finally { if (mounted) timer = setTimeout(poll, 2500); }
    }
    actions.current = { start, end };
    void poll();
    const leave = () => end();
    window.addEventListener('pagehide', leave);
    return () => { mounted = false; clearTimeout(timer); end(); actions.current = null; window.removeEventListener('pagehide', leave); };
  }, [room]);
  function toggle(kind:'audio'|'video') {
    const stream = local.current?.srcObject as MediaStream | null;
    const tracks = kind === 'audio' ? stream?.getAudioTracks() : stream?.getVideoTracks();
    if (!tracks?.length) return;
    const enabled = !tracks[0].enabled;
    tracks.forEach(track => { track.enabled = enabled; });
    if (kind === 'audio') setMuted(!enabled); else setCameraOff(!enabled);
  }
  return <section className={'vero-call shrink-0 rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white ' + (['idle','incoming'].includes(phase) ? '' :  'active')}>
    {phase === 'incoming' && <p>{t("Videochamada recebida")}</p>}
    {phase === 'idle' && !allowStart && <p>{t("À espera da videochamada.")}</p>}
    {(phase === 'incoming' || (phase === 'idle' && allowStart)) && <button className="underline" onClick={() => actions.current?.start()}>
      {phase === 'incoming' ? t("Aceitar videochamada") : t("Iniciar videochamada")}</button>}
    {['ringing','connecting','live'].includes(phase) && <div className="relative z-10 flex gap-4">
      <button onClick={()=>toggle('audio')} aria-pressed={muted}>{muted? t("Ligar microfone"): t("Desligar microfone")}</button>
      <button onClick={()=>toggle('video')} aria-pressed={cameraOff}>{cameraOff? t("Ligar câmara"): t("Desligar câmara")}</button>
    </div>}
    {phase !== 'idle' && <button className="call-end ml-3 underline" onClick={() => { actions.current?.end(); onFinish?.(); }}>
      {phase === 'incoming' ? t("Recusar") : t("Terminar")}</button>}
    <div hidden={phase === 'idle' || phase === 'incoming'} className="streams relative">
      <video ref={remote} autoPlay playsInline controls className="remote" />
      <video ref={local} autoPlay playsInline muted className="self" />
    </div>
    {room.startsWith('live:') && phase==='live' && <LiveChemistry room={room}/>}
    {safetyControls}
    <p role="status">{t(message || ({ preparing: "A preparar a câmara…", ringing: "A chamar…", connecting: "A ligar…", live: "Em chamada" } as Partial<Record<Phase,string>>)[phase] || "")}</p>
  </section>;
}
