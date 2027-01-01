'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useT } from '@/components/LocaleProvider';

export default function ResetPasswordForm() {
  const t = useT();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (password.length < 8) { setError('Usa pelo menos 8 caracteres.'); return; }
    if (password !== confirmation) { setError('As palavras-passe não coincidem.'); return; }
    setBusy(true);
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) { setError('O link é inválido ou expirou. Pede um novo link de recuperação.'); return; }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) { setError('Não foi possível atualizar a palavra-passe. Verifica os requisitos ou pede um novo link.'); return; }
      setPassword('');
      setConfirmation('');
      setDone(true);
      // Invalidate existing refresh tokens after a password recovery.
      await supabase.auth.signOut({ scope: 'global' });
    } catch {
      setError('Não foi possível concluir o pedido. Tenta novamente mais tarde.');
    } finally {
      setBusy(false);
    }
  }

  if (done) return <div role="status" className="space-y-4"><p className="text-gray-300">{t('Palavra-passe atualizada. Já podes entrar com a nova palavra-passe.')}</p><Link href="/auth/login" className="block rounded-lg bg-primary p-3.5 text-center font-bold">{t('Voltar ao login')}</Link></div>;

  const inputStyle = 'w-full rounded-lg bg-[#121212] border border-neutral-800 p-3.5 text-white focus:border-primary focus:outline-none';
  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-400">{t(error)}</p>}
      <p className="text-sm text-gray-400">{t('Usa pelo menos 8 caracteres.')}</p>
      <label htmlFor="new-password" className="block text-sm text-gray-300">{t('Nova palavra-passe')}</label>
      <input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e => setPassword(e.target.value)} className={inputStyle} />
      <label htmlFor="confirm-password" className="block text-sm text-gray-300">{t('Confirma a palavra-passe')}</label>
      <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={e => setConfirmation(e.target.value)} className={inputStyle} />
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-primary p-3.5 font-bold text-white disabled:opacity-50">{t(busy ? 'A guardar…' : 'Guardar palavra-passe')}</button>
      <Link href="/auth/forgot-password" className="block text-center text-sm text-gray-400">{t('Pedir novo link')}</Link>
    </form>
  );
}
