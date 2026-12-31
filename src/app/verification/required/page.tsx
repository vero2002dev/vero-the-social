import { appHome, usesConnectedSchema, verifiedProfileStatus } from '@/lib/supabase/schema-mode';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import LivenessForm from './LivenessForm';
import { verificationNoticeUrl } from '@/lib/supabase/identity-verification';

const fieldClass = 'mt-1 block w-full rounded-lg border border-white/20 bg-black p-2';
const messages = {
  challenge: 'O vídeo ou código não é válido ou expirou. Gera um novo código e grava novamente.',
  invalid: 'Confirma os campos e escolhe três imagens JPG, PNG ou WebP, cada uma até 1,3 MB.',
  unavailable: 'O envio não foi confirmado. Atualiza esta página antes de tentares novamente.',
};

async function signOut() {
  'use server';
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/auth/login');
}

export default async function VerificationRequiredPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  const { result } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/auth/login');

  const connected = usesConnectedSchema();
  const pendingRequest = supabase.from('verification_requests').select('id').eq('user_id', user.id).eq('status', 'pending');
  if (connected) pendingRequest.not('profile_photo_path', 'is', null);
  const profileRequest = connected
    ? supabase.from('profiles').select('verification_status, identity_verified_at, terms_accepted_at, profile_type, banned_at').eq('id', user.id).single()
    : supabase.from('profiles').select('verification_status, identity_verified_at, terms_accepted_at, profile_type').eq('id', user.id).single();
  const [profile, pending] = await Promise.all([
    profileRequest,
    pendingRequest.limit(1),
  ]);
  if (profile.data && !profile.data.terms_accepted_at) redirect('/onboarding/terms');
  const approved = profile.data?.identity_verified_at && profile.data.verification_status === verifiedProfileStatus();
  const verified = connected ? (await supabase.rpc('is_verified', { profile_id: user.id })).data === true : !!approved;
  if (verified && approved) redirect(appHome());
  const staging = process.env.NEXT_PUBLIC_VERO_DEPLOY_CHANNEL === 'staging' &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === 'https://niyratbbfustnustjaqn.supabase.co';
  if (staging && connected && verified && user.email_confirmed_at && profile.data?.terms_accepted_at &&
    profile.data.verification_status === 'pending') {
    const { data: admin, error } = await supabase.rpc('is_admin');
    if (!error && admin === true) redirect(appHome());
  }

  const notice = verificationNoticeUrl();
  let status: string | null = null;
  if (profile.error || pending.error) status = 'O teu perfil está indisponível. Tenta novamente mais tarde.';
  else if (!user.email_confirmed_at) status = 'Confirma primeiro o endereço de email.';
  else if (profile.data?.verification_status === 'banned' || (profile.data && 'banned_at' in profile.data && profile.data.banned_at)) status = 'Esta conta está suspensa.';
  else if (approved) status = 'O acesso está indisponível. Tenta novamente mais tarde.';
  else if (pending.data?.length) status = 'O teu pedido está em análise. Volta aqui para consultar o estado.';
  else if (!notice) status = 'O envio de pedidos de verificação está temporariamente indisponível.';

  const Form=connected?LivenessForm:LegacyForm;
  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-6 p-6 text-white">
      <h1 className="text-2xl font-bold">Verificação de identidade e maioridade</h1>
      {status ? <p>{status}</p> : (
        <>
          {profile.data?.verification_status === 'rejected' &&
            <p>O pedido anterior não foi aprovado. Podes enviar um novo pedido com imagens mais claras.</p>}
          <p>Um moderador compara a selfie, a foto de perfil e o documento para confirmar a identidade e a idade.</p>
          <p>Em perfis de casal, ambos devem aparecer na selfie e na foto de perfil. A imagem dos documentos deve mostrar os dois documentos.</p>
          <p>Cobre o número, o código QR e os restantes dados do documento. Deixa visíveis a fotografia, o nome e a data de nascimento.</p>
          {result && Object.hasOwn(messages, result) &&
            <p role="alert">{messages[result as keyof typeof messages]}</p>}
          <p className="text-sm text-slate-300">{connected?'Usa imagens JPG, PNG ou WebP legíveis. O tamanho será reduzido no teu dispositivo.':'Usa imagens JPG, PNG ou WebP, até 1,3 MB cada.'}</p>
          <Form>
            <label className="block">Nome a apresentar no VERO
              <input name="name" className={fieldClass} required minLength={2} maxLength={60} />
            </label>
            <label className="block">Tipo de perfil
              <select name="profileType" className={fieldClass} defaultValue={profile.data?.profile_type ?? 'single'}>
                <option value="single">Individual</option>
                <option value="couple">Casal</option>
              </select>
            </label>
            <label className="block">Selfie recente
              <input name="selfie" className={fieldClass} type="file" accept="image/jpeg,image/png,image/webp" required />
            </label>
            <label className="block">Fotografia do documento
              <input name="proof" className={fieldClass} type="file" accept="image/jpeg,image/png,image/webp" required />
            </label>
            <label className="block">Foto que ficará visível no teu perfil após aprovação
              <input name="profile" className={fieldClass} type="file" accept="image/jpeg,image/png,image/webp" required />
            </label>
            <label className="flex items-start gap-2">
              <input className="mt-1" type="checkbox" name="adult" value="yes" required />
              <span>Confirmo que todas as pessoas neste perfil têm pelo menos 18 anos e autorizaram o envio.</span>
            </label>
            {notice && <a className="underline" href={notice}>Consultar o aviso de privacidade da verificação</a>}
          </Form>
        </>
      )}
      <Link href={appHome()} className="block underline">Consultar acesso ao VERO</Link>
      <form action={signOut}>
        <button type="submit" className="underline">Terminar sessão</button>
      </form>
    </main>
  );
}

function LegacyForm({children}:{children:React.ReactNode}){
  return <form action="/api/verification/submit" method="POST" encType="multipart/form-data" className="space-y-4">{children}<button type="submit" className="block w-full rounded-lg bg-white py-3 font-semibold text-black">Enviar pedido</button></form>;
}
