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
  const pending = supabase.from('verification_requests')
    .select('id, user_id, submitted_name, submitted_profile_type, profile_photo_path')
    .eq('status', 'pending');
  if (usesConnectedSchema()) pending.not('profile_photo_path', 'is', null);
  const { data: requests, error } = await pending.order('created_at', { ascending: true });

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
      {error && <p role="alert">Não foi possível carregar os pedidos.</p>}
      {requests?.length === 0 && <div className="va-empty"><h2>Não há pedidos pendentes.</h2></div>}
      {requests?.map(review => (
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
          <form action="/api/admin/verify" method="POST" className="space-y-3">
            <input type="hidden" name="id" value={review.id} />
            {review.profile_photo_path && (
              <label className="flex items-start gap-2">
                <input type="checkbox" name="confirmed" value="yes" required />
                <span>Comparei as fotografias e confirmei a identidade e a maioridade de todas as pessoas do perfil.</span>
              </label>
            )}
            <div className="flex gap-4">
              {review.profile_photo_path && <button type="submit" name="action" value="approve" className="va-primary">Aprovar</button>}
              <button type="submit" name="action" value="reject" formNoValidate className="va-secondary">Rejeitar</button>
            </div>
          </form>
        </article>
      ))}
    </section>
  );
}
