import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import { requireAdmin } from '@/lib/supabase/admin-user';
import { isUuid } from '@/lib/supabase/identity-verification';

export default async function AdminVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ cleanup?: string; action?: string }>;
}) {
  const { cleanup, action } = await searchParams;
  const {db:supabase} = await requireAdmin();
  const connected=usesConnectedSchema();
  const pending = supabase.from('verification_requests')
    .select('id, user_id, submitted_name, submitted_profile_type, profile_photo_path')
    .eq('status', 'pending');
  if (connected) pending.not('profile_photo_path', 'is', null);
  const { data: requests, error } = await pending.order('created_at', { ascending: true });

  const liveDetails=connected&&requests?.length?await supabase.from('verification_requests').select('id,challenge_code,liveness_path').in('id',requests.map(r=>r.id)):null;
  const liveById=new Map(liveDetails?.data?.map(r=>[r.id,r])||[]);
  return (
    <section className="va-page va-verification">
      <header className="va-heading"><div><h1>Verificações</h1><p>Confirmação de identidade e maioridade.</p></div></header>
      {isUuid(cleanup) && (action === 'approve' || action === 'reject') && (
        <form action="/api/admin/verify" method="POST" className="space-y-2 rounded-lg border border-amber-400 p-4">
          <p>A decisão ficou registada. A eliminação dos ficheiros de prova falhou.</p>
          <input type="hidden" name="id" value={cleanup} />
          <input type="hidden" name="action" value={action} />
          <input type="hidden" name="confirmed" value="yes" />
          <button className="underline" type="submit">Repetir eliminação</button>
        </form>
      )}
      {(error||liveDetails?.error) && <p role="alert">Não foi possível carregar todos os pedidos ou provas.</p>}
      {requests?.length === 0 && <div className="va-empty"><h2>Não há pedidos pendentes.</h2></div>}
      {requests?.map(review => {const live=liveById.get(review.id);const canApprove=!!review.profile_photo_path&&(!connected||!!live?.liveness_path);return (
        <article key={review.id} className="va-report">
          <h2 className="font-semibold">{review.submitted_name ?? 'Pedido anterior'} · {review.submitted_profile_type === 'couple' ? 'Casal' : 'Individual'}</h2>
          {review.profile_photo_path ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {([['selfie', 'Selfie'], ['proof', 'Documento'], ['profile', 'Foto de perfil']] as const).map(([kind, label]) => {
                const url = `/api/verification/media/${review.id}/${kind}`;
                return (
                  <a key={kind} href={url} target="_blank" rel="noopener noreferrer" className="va-secondary">
                    
                    Abrir {label.toLowerCase()}
                  </a>
                );
              })}
            </div>
          ) : <p>Este pedido foi criado antes do novo formulário. Rejeita-o para a pessoa poder voltar a enviar as provas.</p>}
          {connected&&(live?.liveness_path?<div className="va-report"><h3 className="font-semibold">Prova de vida · código {live.challenge_code}</h3>
            <video controls playsInline preload="none" src={`/api/verification/media/${review.id}/liveness`} className="w-full max-h-64 bg-black rounded-lg"/>
            <p className="va-note">Confirma que todas as pessoas aparecem, dizem o código e correspondem aos documentos. Rejeita gravações duvidosas, não reproduzíveis ou incompatíveis.</p>
          </div>:<p className="va-alert">Sem prova de vida válida. Este pedido não pode ser aprovado.</p>)}
          <form action="/api/admin/verify" method="POST" className="space-y-3">
            <input type="hidden" name="id" value={review.id} />
            {canApprove && (
              <label className="flex items-start gap-2">
                <input type="checkbox" name="confirmed" value="yes" required />
                <span>Comparei as fotografias e confirmei a identidade e a maioridade de todas as pessoas do perfil.</span>
              </label>
            )}
            {connected&&canApprove&&<label className="flex items-start gap-2"><input type="checkbox" name="confirmed_liveness" value="yes" required/><span>Vi e ouvi a gravação e confirmei o código e todos os rostos.</span></label>}
            <div className="flex gap-4">
              {canApprove && <button type="submit" name="action" value="approve" className="va-primary">Aprovar</button>}
              <button type="submit" name="action" value="reject" formNoValidate className="va-secondary">Rejeitar</button>
            </div>
          </form>
        </article>
      );})}
    </section>
  );
}
