'use client';

import { useT } from '@/components/LocaleProvider';

import { useEffect, useRef, useState } from 'react';
import { Film, Pause, Play, Volume2, VolumeX, UserRound } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function DiscoverMedia({ uid, avatar }: { uid: string; avatar?: string | null }) {
  const t=useT();
  const db = createClient();
  const video = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState('');
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let current = true;
    setSrc(''); setMuted(true); setPlaying(false);
    async function load() {
      const { data: present } = await db.rpc('vero_has_intro', { p_owner: uid });
      if (!current || !present) return;
      const { data, error } = await db.storage.from('vero-intros').createSignedUrl(uid, 120);
      if (current && !error && data) setSrc(data.signedUrl);
    }
    void load();
    return () => { current = false; };
  }, [db, uid]);

  return <>
    {avatar ? <img className="vero-card-photo" src={avatar} alt=""/> : <div className="vero-card-fallback" aria-hidden="true"><UserRound size={76} strokeWidth={1}/></div>}
    {src && <>
      <video ref={video} className="vero-card-photo vero-intro-video" src={src} autoPlay loop muted={muted}
        playsInline preload="metadata" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)}
        onError={()=>{setSrc('');setPlaying(false);}} />
      <div className="vero-discover-tools">
        <span className="vero-intro-label"><Film size={16}/> {t("Apresentação")}</span>
        <button aria-label={playing? t("Pausar vídeo"): t("Reproduzir vídeo")} onClick={()=>{
          const el=video.current;
          if (!el) return;
          if (el.paused) void el.play().catch(()=>setPlaying(false)); else el.pause();
        }}>{playing?<Pause/>:<Play/>}</button>
        <button aria-label={muted? t("Ligar som"): t("Desligar som")} onClick={()=>{
          if (video.current) video.current.muted=!muted;
          setMuted(!muted);
        }}>{muted?<VolumeX/>:<Volume2/>}</button>
      </div>
    </>}
  </>;
}
