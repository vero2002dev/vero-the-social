'use client';

import { useT } from '@/components/LocaleProvider';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

async function checkClip(file: File) {
  if (!['video/mp4','video/webm','video/quicktime'].includes(file.type) || file.size > 25 * 1024 * 1024)
    throw Error('Escolhe um vídeo MP4, MOV ou WebM até 25 MB.');
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(Error('Não foi possível ler o vídeo.')), 12000);
      video.onloadedmetadata = () => { clearTimeout(timeout); resolve(); };
      video.onerror = () => { clearTimeout(timeout); reject(Error('Formato de vídeo indisponível.')); };
      video.preload = 'metadata';
      video.src = url;
    });
    if (!(video.duration > 0 && video.duration <= 30)) throw Error('O vídeo deve ter até 30 segundos.');
  } finally { URL.revokeObjectURL(url); }
}

export default function ProfileVideo({ uid, edit = false }: { uid: string; edit?: boolean }) {
  const t=useT();
  const db = createClient();
  const bucket = db.storage.from('vero-intros');
  const [present, setPresent] = useState(false);
  const [src, setSrc] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setSrc(''); setPresent(false); setError('');
    db.rpc('vero_has_intro', { p_owner: uid }).then(({ data, error }) => {
      if (current) { setPresent(data === true); if (error && edit) setError('Vídeo temporariamente indisponível.'); }
    });
    return () => { current = false; };
  }, [db, uid, edit]);
  async function change(file?: File) {
    setBusy(true); setError('');
    try {
      if (file) await checkClip(file);
      const result = file ? await bucket.upload(uid, file, { upsert: true, cacheControl: '0' }) : await bucket.remove([uid]);
      if (result.error) throw Error('Não foi possível guardar a alteração.');
      setPresent(Boolean(file)); setSrc('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Erro no vídeo.'); }
    finally { setBusy(false); }
  }
  async function play() {
    const { data, error } = await bucket.createSignedUrl(uid, 120);
    if (error) setError('Não foi possível abrir o vídeo.'); else { setError(''); setSrc(data.signedUrl); }
  }
  if (!edit && !present) return null;
  return <section className="my-3 w-full space-y-2 rounded-xl bg-black/70 p-3 text-white">
    {edit && <h2 className="font-semibold">{t("Vídeo de apresentação")}</h2>}
    {src ? <video className="max-h-48 w-full" controls playsInline src={src} onError={() => { setSrc(''); setError('Abre o vídeo novamente.'); }} /> :
      present && <button className="underline" onClick={play}>{t("Ver apresentação")}</button>}
    {edit && <><label className="block text-sm">{present ? t("Substituir vídeo · até 30 s") : t("Adicionar vídeo · até 30 s")}
      <input className="block max-w-full" type="file" accept="video/mp4,video/webm,video/quicktime" disabled={busy}
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void change(file); }} /></label>
      {present && <button disabled={busy} className="underline" onClick={() => change()}>{t("Remover vídeo")}</button>}</>}
    {busy && <p role="status">{t("A guardar…")}</p>}{error && <p role="alert">{t(error)}</p>}
  </section>;
}
