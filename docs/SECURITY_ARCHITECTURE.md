# Security Architecture

> **Core Mandate:** Defense-in-depth across Identity, Transport, Application Logic, Database, Storage, and Operations. Frontend visibility is never an access control mechanism.

---

## 1. Threat Model & Attack Surface

The platform serves two distinct exposure zones:
1. **Public Zone (Unauthenticated):** Public institutional website, enquiry/lead submission forms, newsletter/event registrations, and public CMS content. High exposure to spam bots, scraping, XSS, and DDoS.
2. **Authenticated ERP & Portals:** Student PII (Aadhaar last-4, phone, address, academic certificates), financial ledgers, fee receipts, attendance, and exam results. High sensitivity under India's **Digital Personal Data Protection (DPDP) Act, 2023**.

---

## 2. Authentication & Session Security

1. **Identity Provider:** **Supabase Auth** (`@supabase/ssr`) with HTTP-only, `Secure`, `SameSite=Lax` cookies managed exclusively through Next.js Middleware and Server Components/Actions.
2. **Credential Policies:**
   - Passwords: Minimum 10 characters, complexity enforcement, breached-password rejection where supported.
   - MFA (TOTP): **Mandatory** for `SUPER_ADMIN`, `INSTITUTE_ADMIN`, `PRINCIPAL_DIRECTOR`, `BRANCH_MANAGER`, and `ACCOUNTANT`. Optional/recommended for `FACULTY` and `ADMISSION_STAFF`.
   - Login Protection: Exponential backoff + account lockout / CAPTCHA (Turnstile) challenge after 5 consecutive failed logins; brute-force rate limiting per IP and per account.
3. **Session Lifecycle:**
   - Short-lived JWT access tokens (15–60 min) with rotating refresh tokens stored in HTTP-only cookies (never `localStorage` or `sessionStorage`).
   - Account suspension (`users.status = 'SUSPENDED'`) revokes active Supabase refresh sessions via Admin API (`auth.admin.signOut(userId, 'global')`) and is re-checked on every privileged request via DB lookup or short-TTL session cache.
4. **Public Registration Restriction:** ERP staff, faculty, student, and parent accounts are **provisioned internally** by authorized staff (`ADMISSION_STAFF`, `BRANCH_MANAGER`, `INSTITUTE_ADMIN`, `SUPER_ADMIN`)—never open self-signup into ERP roles.

---

## 3. Authorization & Server-Side RBAC

Every Next.js **Server Action**, **API Route Handler**, and **Protected Server Component** executes a mandatory authorization guard before touching any business logic or Prisma query:

```text
Request -> Next.js Middleware (Session Refresh + Route Gate)
        -> Server Action / Route Handler
        -> requireAuth()            [Verifies Supabase JWT & loads active User + Roles + Branch IDs]
        -> requirePermission(perm)  [Checks Role -> Permission capability]
        -> resolveBranchScope()     [Enforces branch_id / assigned_batch / self / ward filter]
        -> Zod Input Validation     [Strict schema parsing, stripping unknown keys]
        -> Domain Service + Prisma  [Transactional DB op + Audit Log]
```

**Non-Negotiable Rules:**
- **IDOR Prevention:** Never trust client-supplied `studentId`, `branchId`, `feeAccountId`, or `receiptId` without verifying ownership/branch scope on the server (e.g., for `PARENT`, assert `EXISTS(student_parents WHERE parent_id = actorParentId AND student_id = targetStudentId)`).
- **No Raw Client Filtering:** Server Actions must derive `actorUserId` and `allowedBranchIds` from the verified session context, never from request body parameters.

---

## 4. Database Access Restrictions & Data Integrity

1. **Least-Privilege DB Connection:**
   - Runtime app connects via `DATABASE_URL` (PgBouncer pooler) with application-layer RBAC + optional PostgreSQL RLS defense-in-depth on Supabase tables.
   - `SUPABASE_SERVICE_ROLE_KEY` is strictly server-only (never prefixed with `NEXT_PUBLIC_`, verified via CI/build lint rules and Next.js `server-only` package imports).
2. **SQL Injection Prevention:** All queries use Prisma's parameterized query builder. Raw SQL (`$queryRaw`) is forbidden unless explicitly reviewed and strictly using tagged template parameterization (`Prisma.sql`), never `$queryRawUnsafe`.
3. **PII & Sensitive Data Protection:**
   - Store only **last 4 digits** of Aadhaar/government IDs (`aadhaar_last4`), never full Aadhaar numbers, in compliance with UIDAI & DPDP guidelines.
   - Mask phone numbers and emails in logs; strip sensitive fields (`passwordHash`, internal notes, `before_data` PII diffs) from API error payloads.
4. **Immutable Ledgers:** Database triggers / service rules prohibit `DELETE` on `payment_transactions`, `fee_receipts`, `attendance_records`, and `audit_logs`.

---

## 5. File Upload Validation & Storage Security

1. **Bucket Segregation:**
   - `public-cms-media`: Only non-sensitive CMS banners, event posters, gallery photos, faculty public portraits.
   - `private-institute-docs`: Student KYC documents, mark sheets, fee receipts, exam question papers, assignment submissions. **Private by default—zero public URLs.**
2. **Upload Validation Pipeline:**
   - Enforce strict allowlist by MIME type **and** magic-byte inspection (e.g., `image/jpeg`, `image/png`, `image/webp`, `application/pdf`; block `.svg`, `.html`, `.exe`, scripts to prevent stored XSS).
   - Enforce maximum file sizes (e.g., 2 MB for photos, 5 MB for KYC PDFs, 10 MB for assignment/study material PDFs).
   - Rename uploaded files to UUID keys (`branches/{branchId}/students/{studentId}/{uuid}.pdf`) to eliminate path traversal and filename collisions.
3. **Download Access:** Private files are served exclusively via short-lived **signed URLs** (60–300 seconds TTL) generated on the server *only after* verifying RBAC + branch/self/ward ownership.

---

## 6. API Security, Rate Limiting & Abuse Prevention

1. **Input Validation:** Every Route Handler and Server Action validates payloads with **Zod** (`strict()` mode) before processing.
2. **Rate Limiting (Upstash Redis / Edge Middleware):**
   - Public enquiry / contact forms: 5 requests / 10 min per IP + honeypot + optional Cloudflare Turnstile verification.
   - Auth endpoints (login / password reset / OTP): 5 attempts / 15 min per IP & identifier.
   - Authenticated ERP APIs: 120 requests / min per user; bulk exports / PDF generation: 10 requests / min per user.
3. **Security Headers (`next.config.ts`):**
   - `Content-Security-Policy` (strict `script-src`, `frame-ancestors 'none'`)
   - `Strict-Transport-Security` (`max-age=63072000; includeSubDomains; preload`)
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy` (disable unused camera/mic/geolocation)
4. **CSRF Protection:** Next.js Server Actions verify `Origin`/`Host` headers automatically; custom REST route handlers enforce `SameSite=Lax` cookies + `Origin` validation for state-changing verbs (`POST`, `PUT`, `PATCH`, `DELETE`).

---

## 7. Payment Verification & Financial Controls

1. **Webhook Signature Verification:** Online payment callbacks (e.g., Razorpay) must validate the `X-Razorpay-Signature` header using HMAC-SHA256 (`crypto.timingSafeEqual`) against the raw request body before marking any payment `SUCCESS`.
2. **Idempotency:** `payment_transactions` enforces unique `gateway_payment_id` and idempotency keys on checkout creation so duplicate webhooks or double-clicks never double-credit a student's balance.
3. **Server-Computed Totals:** Fee amounts, taxes, discounts, and installment due amounts are computed exclusively on the server from DB records; client-submitted amounts are ignored or cross-checked against server installment balances.

---

## 8. Audit Logging, Backups & DPDP Compliance

1. **Audit Trail (`audit_logs`):** Every security-sensitive and financial/academic mutation logs `actor_user_id`, `actor_role`, `branch_id`, `action`, `entity_type`, `entity_id`, `before_data`, `after_data`, `ip_address`, `user_agent`, and UTC timestamp.
   - Audited events include: role changes, login failures, student admission/withdrawal, batch transfers, attendance corrections, exam result publication/edits, discount approvals, payment receipts, payment voids/refunds, and document verification.
2. **Automated Backups & Disaster Recovery:**
   - Daily automated PostgreSQL backups + Point-in-Time Recovery (PITR) enabled on Supabase Pro / production tier.
   - Monthly backup restoration drills to a staging DB to verify RPO (< 1 hour with PITR) and RTO (< 2 hours).
3. **Data Privacy & Retention (DPDP Act 2023):**
   - Explicit consent capture on admission & public enquiry forms with clear privacy notice.
   - Data retention policy: Financial ledgers retained per statutory Indian tax/accounting rules (8 years); inactive enquiry leads anonymized after 24 months; alumni student records archived with restricted access.
