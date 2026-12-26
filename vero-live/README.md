# VERO Live · True human interactions

A versão 4 do site foi importada para esta pasta a partir de e5a9cfe. A aplicação Next.js original continua na raiz. Não há publicação automática configurada por esta importação.

## Testar localmente

Usa Node 24 e corre estes comandos dentro de vero-live.

    npm ci
    npm test
    python3 -m http.server 8080 --bind 127.0.0.1 --directory dist

Abre http://localhost:8080/?lang=pt no navegador. A demo usa perfis fictícios e guarda interações no dispositivo. O teste de conta simula a API em PT, EN e ES. O build de teste usa vero.invalid e impede o login real.

Para testar com um projeto de desenvolvimento, exporta VERO_URL e VERO_KEY (apenas chave pública sb_publishable_) e corre npm run build depois dos testes. Não publiques dist após npm test. As duas migrações em supabase/migrations dependem do esquema anterior e já foram aplicadas no serviço original. Não as reapliques em produção.

## Próximos passos por ordem

1. Validar registo, recuperação, expiração da sessão e permissões em ambiente isolado. Testar administrador, conta bloqueada e conta normal. A administração não concede acesso ao dating.
2. Implementar verificação de identidade e maioridade. Impedir chamadas pelo servidor até aprovação de ambas as contas.
3. Integrar o protótipo WebRTC privado após revisão. Testar TURN, troca de Wi-Fi para 4G, câmara recusada e saída imediata em dois telemóveis.
4. Substituir likes e mensagens simulados por match mútuo, bloqueio, denúncia e moderação. Confirmar que bloquear termina a chamada e impede novo contacto.
5. Validar no Safari do iPhone e Android. Medir tempo até à primeira conversa, falhas e regresso em sete dias.
6. Fazer um piloto em horário anunciado em Lisboa. Divulgar com vídeos encenados e participantes que autorizaram a publicação. Medir inscrições, presenças e matches antes de expandir. Testar limites Premium só depois de validar a retenção.
