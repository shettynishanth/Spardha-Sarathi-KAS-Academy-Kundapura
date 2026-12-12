# System Architecture

> **Architecture Style:** Modular Monolith (Next.js App Router + TypeScript + PostgreSQL/Prisma)  
> **Deployment Target:** Vercel (Web/API/Cron) + Supabase (PostgreSQL, Auth, Storage)

---

## 1. Technology Stack Evaluation & Decisions

| Layer | Selected Technology | Evaluation & Rationale | Caveats / Guardrails |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router, TypeScript) | Ideal for unified Public SSR/ISR Website (SEO-critical) + Authenticated ERP/Portals under one codebase, shared types, and React Server Components. | Strictly enforce `import 'server-only'` in service/DB modules so server code never leaks into Client Components. |
| **Styling & UI** | Tailwind CSS + shadcn/ui + Framer Motion | `shadcn/ui` provides accessible Radix primitives owned in-repo; Tailwind enables separate design tokens for Public Institutional vs. ERP SaaS themes; Framer Motion handles subtle UX transitions. | Restrict Framer Motion to lightweight GPU-composited transforms; avoid heavy JS animations on public SEO pages. |
| **Database & ORM** | PostgreSQL + Prisma ORM | Relational integrity (foreign keys, `DECIMAL`, partial unique indexes, transactions) is essential for attendance, enrolment history, and financial ledgers. | Use PgBouncer transaction pooler (`DATABASE_URL`) at runtime and `DIRECT_URL` for migrations. |
| **Auth & Storage** | Supabase Auth + Supabase Storage | Eliminates custom auth/token/reset infrastructure and provides signed URL private buckets for KYC docs & receipts. | Because Prisma connects directly to Postgres, **server-side RBAC in Next.js services** is mandatory (do not rely solely on PostgREST RLS). |
| **Forms & Validation** | React Hook Form + Zod | Shared Zod schemas validate both browser forms and Server Actions/API handlers with zero duplication. | Strip unknown keys (`.strict()`) and re-validate business constraints on the server. |
| **Charts** | Recharts | Declarative React charts well-suited for ERP attendance, revenue, and exam analytics dashboards. | Lazy-load chart components in Client Components (`dynamic(..., { ssr: false })` where needed) to keep initial bundles lean. |
| **CI/CD & Hosting** | GitHub + Vercel | Zero-ops preview deployments, environment isolation, GitHub Actions CI (typecheck, lint, test, Prisma check), and Vercel Cron. | Long-running PDF bulk exports or SMS bursts must be chunked or offloaded asynchronously to avoid serverless timeouts. |

**Recommendation on Stack:** Keep the proposed stack **unchanged**. No microservices are justified at this stage. Two targeted additions fit cleanly inside the modular monolith:
1. **PDF Generation (`@react-pdf/renderer` or Playwright/PDFKit):** Needed for official fee receipts, admission letters, admit cards, and scorecards. Recommend `@react-pdf/renderer` (pure JS, serverless-compatible on Vercel without headless Chromium overhead).
2. **Distributed Rate Limiting (`@upstash/ratelimit` + Upstash Redis):** Optional/recommended before production launch so rate limiting works across stateless Vercel serverless instances.

---

## 2. High-Level Modular Monolith Architecture

```mermaid
flowchart TB
    subgraph Clients["Client Surfaces"]
        Public["Public Website (SSR / ISR)"]
        ERP["Internal Admin ERP (/erp/*)"]
        Portals["Student / Faculty / Parent Portals (/portal/*)"]
    end

    subgraph NextApp["Next.js App Router (Modular Monolith on Vercel)"]
        MW["Edge Middleware (Session Refresh, Route Protection, Security Headers)"]
        AppRoutes["Route Groups: (public), (auth), (erp), (portal), /api/*"]
        
        subgraph CorePlatform["Shared Platform Kernel"]
            AuthCtx["Auth & RBAC Guard (requirePermission + Branch Scope)"]
            AuditSvc["Audit Logger"]
            ValSvc["Zod Schemas & Error Formatter"]
            SeqSvc["Atomic Number Sequences"]
        end

        subgraph DomainModules["Domain Modules (src/modules/*)"]
            CMS["cms"]
            Admissions["admissions"]
            Students["students"]
            Academics["academics"]
            Attendance["attendance"]
            Exams["exams"]
            Finance["finance"]
            Staff["staff"]
            Notifications["notifications"]
            Reports["reports"]
        end
    end

    subgraph DataInfra["Managed Data & Infrastructure"]
        PG[("PostgreSQL (Supabase) via Prisma")]
        SupaAuth["Supabase Auth"]
        SupaStore["Supabase Storage (Public & Private Buckets)"]
        ExtProviders["Email (Resend) / SMS (DLT) / Payment Webhook"]
    end

    Clients --> MW --> AppRoutes
    AppRoutes --> AuthCtx --> DomainModules
    DomainModules --> AuditSvc
    DomainModules --> SeqSvc
    DomainModules --> PG
    AuthCtx --> SupaAuth
    DomainModules --> SupaStore
    Notifications --> ExtProviders
    Finance --> ExtProviders
```

---

## 3. Application Route & Folder Topology

Using Next.js Route Groups cleanly separates the two UI/UX systems (Public Institutional vs. Internal SaaS ERP) while sharing domain logic:

```text
src/
├── app/
│   ├── (public)/                  # Public institutional website (navy/gold/white editorial layout)
│   │   ├── page.tsx               # Homepage (ISR cached)
│   │   ├── about/
│   │   ├── courses/
│   │   ├── faculty/
│   │   ├── admissions/
│   │   ├── results/
│   │   ├── achievements/
│   │   ├── news-events/
│   │   ├── gallery/
│   │   └── contact/
│   ├── (auth)/                    # Login, Forgot Password, MFA Challenge
│   ├── (erp)/                     # Internal Staff & Admin ERP (SaaS workspace layout)
│   │   └── erp/
│   │       ├── dashboard/
│   │       ├── branches/
│   │       ├── enquiries/
│   │       ├── students/
│   │       ├── attendance/
│   │       ├── academics/
│   │       ├── timetable/
│   │       ├── exams/
│   │       ├── finance/
│   │       ├── staff/
│   │       ├── cms/
│   │       ├── reports/
│   │       └── settings/
│   ├── (portal)/                  # Dedicated Student, Faculty & Parent portals
│   │   └── portal/
│   │       ├── student/
│   │       ├── faculty/
│   │       └── parent/
│   └── api/
│       ├── health/
│       ├── cron/                  # Scheduled absent alerts, fee reminders
│       ├── webhooks/              # Payment gateway webhooks
│       └── files/                 # Signed URL download proxy/issuer
├── modules/                       # Domain-driven modular monolith boundaries
│   ├── identity-rbac/
│   ├── branches/
│   ├── cms/
│   ├── admissions/
│   ├── students/
│   ├── academics/
│   ├── attendance/
│   ├── exams/
│   ├── finance/
│   ├── staff/
│   ├── notifications/
│   └── reports/
├── lib/
│   ├── db/                        # Prisma singleton client
│   ├── auth/                      # Supabase server/browser clients & RBAC helpers
│   ├── storage/                   # Upload validation & signed URL helpers
│   ├── pdf/                       # Receipt & scorecard templates
│   └── audit/                     # Centralized audit logger
└── components/
    ├── ui/                        # shadcn/ui base primitives
    ├── public/                    # Institutional header, mega-menu, hero, footer
    └── erp/                       # Data tables, KPI cards, branch switcher, filters
```

---

## 4. Module Boundary Rules & Dependency Direction

1. **Strict Module Encapsulation:** Each module under `src/modules/<domain>/` exposes a clean public API (`service.ts`, `schemas.ts`, `types.ts`). Modules **must not** import internal repository/Prisma queries from another module directly; cross-module calls go through the target module's service interface.
2. **Dependency Hierarchy (Acyclic):**
   - `identity-rbac`, `branches` -> Foundation (no domain dependencies)
   - `academics`, `staff` -> depend on `branches`, `identity-rbac`
   - `students`, `admissions` -> depend on `academics`, `branches`, `identity-rbac`
   - `attendance`, `exams`, `finance` -> depend on `students`, `academics`, `staff`, `branches`
   - `notifications`, `reports` -> cross-cutting consumers reading from domain services/views
3. **No Premature Microservices:** All cross-module workflows (e.g., *Student Admission -> Create Enrolment -> Create Fee Account -> Record Initial Payment -> Issue Receipt -> Queue Welcome Notification*) execute inside **one ACID Prisma transaction** (with outbox notification queued after commit).

---

## 5. Multi-Branch Architecture Strategy

- **Data Isolation:** Branch-level entities carry `branch_id`. Global admins (`SUPER_ADMIN`, `INSTITUTE_ADMIN`, `PRINCIPAL_DIRECTOR`) get a **Branch Switcher** (`All Branches` vs. specific branch) persisted in URL/session filter. Branch-restricted roles (`BRANCH_MANAGER`, `ACCOUNTANT`, `ADMISSION_STAFF`) are locked to their `user_role_assignments.branch_id` on the server.
- **Numbering & Financial Year Isolation:** Receipt numbers (`RCPT/{FY}/{BRANCH_CODE}/{SEQ}`) and admission numbers (`{INST}/{YEAR}/{BRANCH_CODE}/{SEQ}`) prevent collisions across branches.
- **Public Website Multi-Branch Support:** Public Courses, News, Events, and Contact pages support an optional branch/center selector so students can view batches and campus addresses for a specific city branch.

---

## 6. Caching, Performance & Scheduled Jobs

1. **Public Website Rendering:** Use Next.js **ISR (`revalidate`) + On-Demand `revalidateTag`** whenever an admin publishes/updates CMS announcements, toppers, courses, faculty profiles, or gallery items. This gives sub-100ms TTFB and strong SEO without stale content.
2. **ERP & Portals:** Force dynamic rendering (`no-store` / per-request auth) for all authenticated ERP and portal routes to prevent cross-user data leakage in CDN caches.
3. **Background & Scheduled Tasks (Vercel Cron -> `/api/cron/*` protected by `CRON_SECRET`):**
   - Daily 11:30 AM IST: Dispatch batch absent alerts to parents for finalized morning sessions.
   - Daily 09:00 AM IST: Mark overdue installments and send upcoming/overdue fee reminders (`T-3 days`, `Due day`, `T+7 days`).
   - Nightly 01:00 AM IST: Lock attendance sessions older than configured edit window (e.g., 48 hours) and refresh reporting summary snapshots if needed.
