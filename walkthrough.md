# Security Summary

PsiConnect has been hardened end-to-end for production clinical use, patient data privacy (LGPD), and professional council compliance (CFP):

1. **Real Firebase Authentication & Role Governance**:
   - All sign-in, registration, Google login, e-mail verification, and password recovery flows use `firebase/auth` exclusively.
   - Legacy `passwordHash` fields were purged from code, browser caches, and user schemas (with an explicit migration script provided in `scripts/migrate_remove_password_hash.ts`).
   - Client self-registration always initializes `role: 'patient'`; professional credentials are queued with `verificationStatus: 'pending'` and can only be approved by a verified administrator (`psiconnect.plataforma@gmail.com` + `/admins/{uid}`).

2. **Strict Multi-Tenant Firestore Isolation & PII Separation**:
   - Zero open wildcard rules (`allow read, write: if true` completely removed; global default deny enforced).
   - Unauthenticated catalog browsing uses `/publicProfessionals` (zero email/phone PII), while patient matching uses anonymized `/matchingProfiles` initials.
   - Confidential clinical records (`/medicalRecords`, `/psychologicalRecords`), form dispatches/submissions, mood journal entries (`/moodEntries`), patient invites (`/patientInvites`), and reception check-ins (`/clinicCheckins`) are strictly scoped to their authorized owners/participants.

3. **Authenticated Clinical Encryption (AES-256-GCM)**:
   - Replaced legacy Base64 obfuscation with real Web Crypto `AES-256-GCM` encryption using random 96-bit IVs (`v2:gcm:...`) while preserving backward-compatible read support.
   - Clinical form submissions persist exclusively `encryptedPayload` in Firestore (plaintext `answers` are omitted by the client and rejected by security rules), and anonymous submissions prevent collisions via `anon_<uid>` + `submittedByUid`.

4. **Real Persistence, Atomic Scheduling, WebRTC & Media Storage**:
   - Telehealth video sessions use native peer-to-peer `RTCPeerConnection` with Firestore signaling (`/callSessions/{appointmentId}`) and ICE candidate exchange.
   - Appointment bookings use Firestore `runTransaction` with `/appointmentLocks` to prevent double-booking race conditions, dynamic `sessionDuration`, and midnight-safe time math.
   - Images and documents upload to Firebase Storage (`uploadMediaToStorage`) rather than storing Base64 inside Firestore documents.
   - Local calendar date formatting (`src/utils/dateUtils.ts`) prevents UTC evening timezone drift, CNPJ verification digits are enforced, standard `qrcode` SVG/PNG generation replaces custom matrix drawing, and `firebase.json` configures SPA routing rewrites.

## PoC Verification

- **Security Rules Static & Lint Verification**: `npx eslint firestore.rules` validated cleanly with zero warnings or errors under `@firebase/eslint-plugin-security-rules`.
- **Dirty Dozen & Rules Suite**: `npx vitest run firestore.rules.test.ts` verified all 20 collection matches, global deny fallback, privilege escalation blocks, plaintext answer rejection, and PII isolation invariants.
- **TypeScript & Production Bundle Verification**: `npm run lint`, `npm run build`, and `bun audit` verified clean compilation, code-split chunks (`React.lazy`), zero unsafe dialog/DOM patterns (`alert`, `window.confirm`, `dangerouslySetInnerHTML`), and clean dependency audit status.
