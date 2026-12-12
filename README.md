# Government Competitive Exam Coaching Institute Platform & ERP

A unified, production-grade **Public Institutional Website** and **Multi-Branch Institute Management ERP** built with **Next.js App Router**, **TypeScript**, **PostgreSQL (Prisma)**, **Supabase Auth & Storage**, **Tailwind CSS**, and **shadcn/ui**.

> **Current Project Stage:** Step 1 — Architecture, Discovery & Technical Planning Documentation.  
> Implementation will begin only after formal review and approval of the planning specifications in `/docs`.

---

## Platform Scope

- **Public Institutional Website:** Editorial university-grade design covering Home, About, Courses (UPSC, State PSC, SSC, Banking, Defence), Faculty, Admissions, Verified Results & Toppers, News/Events, Gallery, and Contact, powered by an integrated CMS.
- **Internal Admin ERP:** Admissions CRM, Student Management & KYC Vault, Daily & Subject-Wise Attendance, Course/Batch/Timetable Scheduling, Faculty & Staff Operations, Examinations & Rank Publishing, Ledger-Grade Fee Management & PDF Receipts, Notifications, and Analytics Reports.
- **Role-Specific Portals:** Dedicated dashboards for **Students**, **Parents**, and **Faculty** alongside 6 administrative/management roles under strict server-side RBAC.
- **Multi-Branch Ready:** Branch-scoped entities, branch switcher for central leadership, and branch-isolated numbering sequences from Day 1.

---

## Technology Stack

- **Frontend & Backend:** Next.js (App Router), TypeScript, React Hook Form, Zod, Framer Motion, Recharts
- **Styling:** Tailwind CSS, shadcn/ui (separate Public Institutional & Internal ERP design systems)
- **Database & ORM:** PostgreSQL + Prisma ORM (Modular Monolith)
- **Auth & File Storage:** Supabase Auth (`@supabase/ssr`) + Supabase Storage (Public CMS & Private signed-URL buckets)
- **Deployment:** GitHub + Vercel + Supabase

---

## Documentation Index

| Document | Description |
| :--- | :--- |
| [Product Requirements (PRD)](./docs/PRD.md) | Vision, personas, business objectives, functional & non-functional requirements |
| [System Architecture](./docs/SYSTEM_ARCHITECTURE.md) | Stack evaluation, modular monolith boundaries, route groups, caching & cron jobs |
| [Database Design](./docs/DATABASE_DESIGN.md) | Relational schema, constraints, indexes, enrolment history, attendance & finance ledgers |
| [ER Diagram](./docs/ER_DIAGRAM.md) | Mermaid entity-relationship diagrams across all system domains |
| [User Roles & Permissions](./docs/USER_ROLES_AND_PERMISSIONS.md) | 9-role RBAC matrix (View/Create/Edit/Approve/Delete), scoping & separation of duties |
| [UI/UX Guidelines](./docs/UI_UX_GUIDELINES.md) | Dual design systems (Public Institutional vs. ERP SaaS), palette, typography & layouts |
| [Module Specifications](./docs/MODULE_SPECIFICATIONS.md) | Detailed functional specifications for Modules A–J |
| [API Design](./docs/API_DESIGN.md) | Server Actions, REST routes, webhooks, cron jobs, envelopes & pagination standards |
| [Security Architecture](./docs/SECURITY_ARCHITECTURE.md) | Auth, server RBAC, IDOR prevention, storage validation, rate limits, DPDP compliance |
| [Development Roadmap](./docs/DEVELOPMENT_ROADMAP.md) | Phase 0–8 execution plan, dependencies, testing & completion criteria |

---

## Environment Setup (For Upcoming Implementation Phases)

1. Copy `.env.example` to `.env.local` and configure PostgreSQL, Supabase, and provider credentials.
2. Never commit `.env` or `.env.local` files.
3. Database schema creation and application scaffolding begin in **Phase 0** after architectural sign-off.
