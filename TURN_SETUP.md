# VERO — secure video relay setup (staging first)

## Managed option: Cloudflare Realtime TURN
- Provider documentation: https://developers.cloudflare.com/realtime/turn/generate-credentials/
- Pricing: https://developers.cloudflare.com/realtime/turn/faq/ and https://developers.cloudflare.com/realtime/sfu/platform/pricing/
- The published allowance is 1,000 GB/month shared by Realtime TURN/SFU. Beyond that pricing is $0.05/GB of outbound relay traffic. Review provider terms, privacy, billing/usage alerts and a budget limit before activation. This allowance is not a guaranteed hard spending cap.

1. In the account owner's Cloudflare Dashboard, select Realtime > TURN Server, create a **staging** TURN key, and save the key ID and secret directly in the hosting dashboard. Do not send the secret through chat, Git, screenshots, or frontend variables.
2. On the existing VERO staging deployment, set server-side runtime environment variables:
   - `VERO_TURN_PROVIDER=cloudflare`
   - `VERO_CF_TURN_KEY_ID`
   - `VERO_CF_TURN_KEY_SECRET`
   - `VERO_DATABASE_SCHEMA=connected` (for the existing staging schema)
   - `NEXT_PUBLIC_VERO_VIDEO_DIAGNOSTICS=true` (staging only, requires rebuild)
3. Apply the TURN access migration and deploy the reviewed branch to staging, not production. Use staging Supabase URL/key and never expose the service-role key.
4. Sign in with two verified test accounts. Join Live, accept both invitations, then start/accept video.
5. Confirm both users see `ICE: relay → relay` and both audio/video streams. Repeat Wi-Fi vs cellular, then independent Wi-Fi networks. Test TCP/TLS 443 access on restrictive networks, denied camera permissions, reconnect, leaving, reporting and blocking.
6. Confirm the ICE API rejects unauthenticated, unverified, blocked and unrelated room callers; provider outages must show a safe error rather than falling back to direct media.
7. Monitor actual billed usage and errors; disable diagnostics in production. Keep production credentials and billing separate until the owner signs off.

## Alternative: existing coturn host
Set `VERO_TURN_PROVIDER=coturn`, `VERO_TURN_URLS` to approved UDP/TCP/TLS TURN URLs and `VERO_TURN_SECRET` to the host's REST shared secret. Configure relay port ranges, firewall, TLS certificate, bandwidth and allocation quotas on the host. A Netlify function cannot itself act as a persistent TURN relay.

## Local development
An explicitly opted-in local dev environment can set `VERO_ALLOW_DIRECT_VIDEO_IN_DEV=true` without a relay provider. This path is disallowed in a production build and is not sufficient to validate cross-network calls.

## Security and cost
The relay policy is mandatory on deployed calls; it avoids direct IP candidate exchange. The provider receives only short-lived credential requests, not user account IDs. The browser receives expiring ICE credentials and uses fresh credentials for longer calls. Keys never enter client bundles. The database authorizes the room and limits credential issuance to eight per user per minute; this limits issuance, not bandwidth, and does not replace provider-side usage monitoring or network testing.
