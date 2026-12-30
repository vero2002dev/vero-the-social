'use client';

import { useT } from '@/components/LocaleProvider';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Radio, ShieldCheck, SkipForward, Video, LoaderCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import VideoCall from './VideoCall';
import Link from 'next/link';

type QueueResult = {
  state: 'waiting' | 'offer' | 'ready' | 'ended' | 'busy' | 'limit';
  room?: string;
  name?: string;
  accepted?: boolean;
  initiator?: boolean;
};
type Action = 'join' | 'poll' | 'accept' | 'leave' | 'pass' | 'block' | 'report';

export default function LiveQueue() {
  const t=useT();
  const [session, setSession] = useState<QueueResult | null>(null);
  const [working, setWorking] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const ticket = useRef<string | null>(null);
  const pending = useRef(false);
  const queuedAction = useRef<{action: Action; reason: string} | null>(null);
  const mounted = useRef(true);
  const db = createClient();

  const act = useCallback(async (action: Action, reportReason = ''): Promise<void> => {
    if (['leave','pass','block','report'].includes(action)) setStopping(true);
    if (pending.current) {
      // End camera access immediately in the caller, then leave the queue after the poll.
      if (action !== 'poll' && (queuedAction.current?.action !== 'leave' || action === 'leave'))
        queuedAction.current = { action, reason: reportReason };
      return;
    }
    const id = action === 'join' ? (ticket.current ?? crypto.randomUUID()) : ticket.current;
    if (!id) return;
    ticket.current = id;
    pending.current = true;
    if (action !== 'poll') { setWorking(true); setMessage(''); }
    if (action === 'join') setStopping(false);
    try {
      const { data, error } = await db.rpc('vero_live_queue', {
        p_ticket: id, p_action: action, p_reason: reportReason,
      });
      if (!mounted.current) {
        void db.rpc('vero_live_queue', { p_ticket: id, p_action: 'leave' }).then(() => {});
        return;
      }
      if (error || !data) throw Error();
      setSession(data);
      if (['busy', 'ended', 'limit'].includes(data.state)) {
        ticket.current = null;
        setReason('');
        setMessage(data.state === 'limit' ? 'Atingiste o limite diário de encontros no Live.' : data.state === 'busy' ? 'Já tens uma sessão Live aberta noutro separador.' :
          action === 'poll' ? 'A ligação terminou. Podes procurar outra pessoa.' : '');
      }
    } catch {
      if (mounted.current) {
        setMessage('Não foi possível contactar o Live. Tenta novamente.');
        ticket.current = null;
        setSession(null);
        void db.rpc('vero_live_queue', { p_ticket: id, p_action: 'leave' }).then(() => {});
      }
    } finally {
      pending.current = false;
      if (mounted.current) {
        setWorking(false);
        if (queuedAction.current) {
          const next = queuedAction.current;
          queuedAction.current = null;
          void act(next.action, next.reason);
        }
      }
    }
  }, [db]);

  useEffect(() => {
    mounted.current = true;
    const timer = window.setInterval(() => {
      if (ticket.current && !pending.current) void act('poll');
    }, 2500);
    const leave = () => {
      const id = ticket.current;
      if (id) void db.rpc('vero_live_queue', { p_ticket: id, p_action: 'leave' }).then(() => {});
    };
    window.addEventListener('pagehide', leave);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [act, db]);

  const safety = <details className="relative z-10 rounded-lg bg-black/70 p-2 text-white">
    <summary>{t("Bloquear ou denunciar")}</summary>
    <button className="vero-link" disabled={working} onClick={()=>act('block')}>{t("Bloquear no Live")}</button>
    <label className="block text-sm" htmlFor={session?.state==='ready'? 'live-report-active': 'live-report'}>{t("Motivo da denúncia")}</label>
    <textarea id={session?.state==='ready'? 'live-report-active': 'live-report'} maxLength={500}
      className="w-full rounded border border-white/25 bg-black p-2" value={reason} onChange={e=>setReason(e.target.value)}/>
    <button className="vero-link" disabled={working||!reason.trim()} onClick={()=>act('report',reason)}>{t("Denunciar e bloquear")}</button>
  </details>;
  const active = session && ['waiting', 'offer', 'ready'].includes(session.state);
  return (
    <section className="vero-live-card">
      <div className="vero-live-visual" aria-hidden="true"><div className="vero-live-orbit"/><div className="vero-live-orbit vero-orbit-inner"/><div className="vero-live-symbol"><Video size={38} strokeWidth={1.6}/></div></div>
      <h2>{t("Conhecer alguém em direto")}</h2>
      {!active && <>
        <p>{t("Encontra outra pessoa verificada que também esteja disponível para conversar por vídeo.")}</p>
        <p className="vero-live-safety"><ShieldCheck size={16}/> {t("A câmara só é aberta depois de aceitares.")}</p>
        <button disabled={working} className="vero-button vero-button-primary w-full" onClick={()=>act('join')}><Radio size={20}/>{t("Entrar no Live")}</button>
      </>}
      {session?.state==='waiting' && <p role="status" className="vero-wait-status"><LoaderCircle size={20} className="animate-spin"/> {t("À procura de alguém disponível…")}</p>}
      {(session?.state==='offer'||session?.state==='ready') && <>
        <h3 className="text-xl font-bold">{session.name}</h3>
        {session.state==='offer' && <>
          <p role="status">{session.accepted? t("À espera que a outra pessoa aceite…"): t("Queres conversar por vídeo com esta pessoa?")}</p>
          {!session.accepted && <button className="vero-button vero-button-primary" disabled={working} onClick={()=>act('accept')}>{t("Aceitar convite")}</button>}
        </>}
        {session.state==='ready' && session.room && !stopping ? <VideoCall key={session.room} room={session.room}
          allowStart={session.initiator} onFinish={()=>act('leave')} safetyControls={safety}/> : safety}
        <button className="vero-link" disabled={working} onClick={()=>act('pass')}><SkipForward className="inline" size={18}/> {t("Passar")}</button>
      </>}
      {active && <button className="underline" disabled={working} onClick={()=>act('leave')}>{t("Sair do Live")}</button>}
      {message && <p role="status">{t(message)}</p>}
      {session?.state==='limit' && <Link className="vero-link" href="/app/premium">{t('Ver plano e limite diário')}</Link>}
    </section>
  );
}
