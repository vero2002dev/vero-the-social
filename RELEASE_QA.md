# VERO — release acceptance checklist

This is the single release gate for the integrated VERO app (not a new demo). Nothing in this checklist is marked as a completed device test merely because a build or database test passes. Run on a staging deployment and test accounts only. Keep the public branch unchanged until all critical checks pass and the owner authorizes deployment.

## Automated regression (run on every candidate)

```sh
npm run test:regression
npm run build
```

Use the staging database schema configuration and environment variables for the build. Do not copy production keys into logs, screenshots or the frontend. The regression command checks both supported schema fixtures, verification/permissions, storage privacy, Discover, filters, Live queue, Chemistry, Premium quota TURN authorization/credential generation and TypeScript. It does not simulate a real camera, microphone, payment or production Supabase network.

Record exact commit, staging deployment URL, browser/OS versions and results. Every issue gets reproduction steps, expected vs actual, severity, and a retest after the fix.

## Manual acceptance — two verified adult test accounts

Device A: iPhone Safari. Device B: Android Chrome or another independent phone/browser. Repeat with desktop Chrome and Safari if available. Use ordinary non-sensitive test media.

| Area | Acceptance test | Status |
| --- | --- | --- |
| Access | Register, confirm email, sign in/out, recover password; unverified and underage accounts cannot access protected features | Pending |
| Verification | Submit allowed ID/selfie/liveness evidence with authorized test material, approve/reject in admin, reject invalid files; no public access to evidence; approved avatar cannot be unexpectedly replaced | Pending |
| Discover | Profile intro uploads, plays, pauses, mutes; missing video fallback; vertical navigation; correct layout on small screen | Pending |
| Filters | Age, gender, country, city, individual/couple and reciprocal Live filters; unknown restricted fields excluded; settings survive reload | Pending |
| Live | Two separate sessions enter, both accept, reject, skip, expire, reconnect; neither user opens a stranger's camera without consent; no duplicate pairing | Pending |
| Camera/audio | Both directions of video and audio, mute, camera off/on, rotation, denied permissions, background/foreground, poor network, disconnection and recovery | Pending |
| Cross-network | One phone on Wi-Fi, one on cellular; repeat on two different Wi-Fi networks. Confirm the staging ICE diagnostic displays relay → relay on both devices, including a restrictive network; no secret in client payload | Pending |
| Safety | Block/report during waiting, offer and active call; camera stops locally immediately; other peer disconnects; blocked users cannot rematch, message or access protected media | Pending |
| Consent | Private call only in eligible conversation; reject/end at any moment. Any future sensitive-media flow defaults off, requires explicit mutual opt-in and supports revocation | Pending |
| Chemistry | Mutual positive decision creates one persistent match after required duration; decline/one-sided decision creates none; duplicate requests idempotent | Pending |
| Chat | Same match visible to both; messages persist; outsider cannot read/submit; blocking cuts off access | Pending |
| Free/Premium | 50 Free encounters; Premium has no encounter cap; same-day downgrade applies Free cap; reset UTC; no extra count from polling/acceptance; other features remain free | Pending |
| Premium extras | Rewind and invisible mode actually work without overriding blocks, consent or discovery preferences | Pending implementation |
| Billing | Test-mode purchase, cancellation, renewal, expiry, failed payment, duplicate/mismatched webhook, receipt and entitlement; no real charge during QA | Pending implementation |
| Moderation | Report queue, reviewer role, evidence minimization and retention, appeal/review, account suspension; no admin access by ordinary account | Pending |
| Settings | Language PT/EN/ES/FR, privacy, logout, blocked accounts, support and deletion | Pending |
| Responsive | iPhone safe areas, Android navigation, desktop widths, keyboard and accessibility, empty/loading/error states | Pending |
| Load | Concurrent queue joins; signaling latency and bandwidth, TURN and storage costs; agreed load and error-rate targets before launch | Pending |
| Publishing | Staging URL on HTTPS, runtime env values, production migration order and backup/rollback plan, smoke test after controlled deployment | Pending |

## Release decision

- No critical or high-severity security/consent/verification issues.
- No unresolved failures in login, video, matches, chat, reporting or quota enforcement.
- Cross-network video verified on physical devices with working TURN.
- Any unavailable feature clearly disabled and omitted from marketing.
- Owner explicitly approves the launch and commercial activation; no live payment or production data migration merely as a test.

See [TURN_SETUP.md](TURN_SETUP.md) for staging server activation and physical-device procedures.

For the existing Netlify project's preview environment, see [NETLIFY_STAGING.md](NETLIFY_STAGING.md).
