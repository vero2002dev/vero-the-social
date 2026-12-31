# VERO — prepare an isolated Deploy Preview on the existing Netlify project

Production: https://vero-the-social.netlify.app (main). Do not merge the development PR or deploy to production for QA. The test preview is the same app, not a second product or a separate production site.

## Variables for the Deploy Previews context only
In Netlify, open the VERO project > Project configuration > Environment variables. Select the Deploy Previews context and scopes needed for the build and functions. Do not edit the existing production environment variables. The new staging-only variable names are deliberately different.

| Key | Value | Scope/sensitivity |
| --- | --- | --- |
| VERO_STAGING_SUPABASE_URL | https://niyratbbfustnustjaqn.supabase.co | Build, public |
| VERO_STAGING_SUPABASE_ANON_KEY | Supabase staging publishable key | Build, public |
| VERO_STAGING_SERVICE_ROLE_KEY | Supabase staging secret/service-role key | Builds and Functions, secret |
| VERO_STAGING_CF_TURN_KEY_ID | Staging TURN key ID from Cloudflare | Functions |
| VERO_STAGING_CF_TURN_KEY_SECRET | Staging TURN key secret | Functions, secret |
| VERO_STAGING_ENABLE_VERIFICATION_UPLOADS | false initially | Functions |
| VERO_STAGING_VERIFICATION_PRIVACY_NOTICE_URL | HTTPS staging-specific privacy notice | Functions |

Do not paste any private token in chat or commit it to GitHub. Preview build checks the staging URL and legacy key roles/project claims and rejects missing staging values. Opaque keys cannot be matched to a project offline; ensure they are copied only from the staging dashboard. Runtime calls use the explicitly named staging server and TURN keys, never production fallback. The build will fail closed if staging credentials have not been set.

## Deploy
1. Confirm Deploy Previews are enabled for the existing Git-connected project. Open the development PR as ready for review only after staging variables are present; do not merge. If needed, use the Netlify dashboard to retry the preview build, not the production deploy.
2. Verify the resulting deployment reports context `deploy-preview`, branch `integrate-live-video`, and the reviewed commit. Do not publish a manual production deployment.
3. Add the precise resulting HTTPS preview callback URL to the staging Supabase Auth allowed redirect list (never change production Auth). Verify email signup and callback.
4. Restrict preview access where the Netlify plan supports it. A noindex header is not access control; do not share the preview widely until safety checks pass.
5. Verify the staging application with the two accounts and [release checklist](RELEASE_QA.md). Use only synthetic verification evidence and a staging-specific privacy notice; keep uploads disabled otherwise.
6. For video, follow [TURN_SETUP.md](TURN_SETUP.md). Do not activate billing without the owner's approval.

The guard applies to branch builds as well, but branch deployment is not required for this workflow. The Netlify project remains connected to its original production branch.

## Password recovery QA
Add the exact preview origin's `/auth/callback` and `/auth/recovery/callback` URLs to the **staging** Supabase Auth Redirect URLs allowlist. Use the stable Deploy Preview alias (not a per-build permalink) for email tests. Password recovery uses PKCE: request and open the email link in the same browser. Test registration, receipt, expired or reused links, confirmation mismatch, password update, old-password rejection and new-password login using a real authorized test mailbox. Do not send recovery mail to third-party addresses or reuse production credentials. Supabase's default email delivery may be restricted; custom SMTP is required before public launch.

## Cross-browser email confirmation (P0)
The built-in Supabase email service consumed a signup token and confirmed the email, but the PKCE exchange failed without the original browser cookie. The signup fallback now directs to password login without claiming confirmation and offers resend. It does not bypass email verification.
The secure cross-browser path is implemented at /auth/confirm, but requires custom email templates (custom SMTP or Send Email hook on this Free project). Configure only staging. Keep the existing callback allowlist for legacy emails. Set Site URL to the stable staging origin when configuring the templates; never use localhost or a production origin. Use these exact staging templates:
- Confirm sign up: <a href="https://deploy-preview-1--vero-the-social.netlify.app/auth/confirm?type=email#token_hash={{ .TokenHash }}">Confirmar email</a>
- Reset password: <a href="https://deploy-preview-1--vero-the-social.netlify.app/auth/confirm?type=recovery#token_hash={{ .TokenHash }}">Recuperar palavra-passe</a>
Fragment token is not sent to the web server; explicit confirmation invokes verifyOtp. Do not enable click tracking or send real account tokens to logs. After SMTP setup, test both links from Gmail/iPhone in a second browser, scanner/prefetch GET (must not consume), expiry/reuse, wrong type, recovery completion and old-password rejection. Until templates are activated, legacy password recovery still requires original browser. No real mail or provider cost is authorized by this change.

## Manual proof-of-life (connected schema)
The new challenge endpoint is enabled only with the existing staging upload/HTTPS notice gates. It issues a six-digit code bound to the account, valid ten minutes, consumed atomically with the verification request. The browser records seven seconds of camera and microphone, and compresses the three evidence images locally. The private video bucket permits only MP4/WebM up to 1.2 MB, and the total multipart limit remains 4 MB. A moderator must watch/hear the code and compare all faces and documents; this is manual challenge-response, not certified automated liveness/deepfake detection. No new approval without the challenge recording; older pending photo-only requests must be rejected and resubmitted. Video is removed with selfie/document after the decision; retry cleanup if the removal fails. Do not enable actual uploads until the notice, retention/deletion procedure, controller contact and test-only evidence protocol are approved. Test on iPhone Safari and Android Chrome using synthetic, authorized evidence only; test camera/microphone denial, clip playback, expired/used challenge, and removal. Never upload real identity documents to staging.
