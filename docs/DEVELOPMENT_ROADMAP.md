# Development Roadmap & Implementation Sequence

> **Approach:** Phased, dependency-driven delivery inside a Modular Monolith. Each phase ends with a verifiable, tested, production-grade milestone before advancing.

---

## Module Dependency Map

```mermaid
flowchart LR
    P0["Phase 0: Foundation & UI System"] --> P1["Phase 1: Public Website & CMS"]
    P0 --> P2["Phase 2: Identity, Branches & Academics"]
    P2 --> P3["Phase 3: Admissions & Student Management"]
    P2 --> P4["Phase 4: Timetable, Attendance & Staff Ops"]
    P3 --> P4
    P3 --> P5["Phase 5: Finance, Fees & Receipts"]
    P3 --> P6["Phase 6: Exams, Results & Assignments"]
    P4 --> P7["Phase 7: Student, Faculty & Parent Portals"]
    P5 --> P7
    P6 --> P7
    P4 --> P8["Phase 8: Notifications, Reports & Hardening"]
    P5 --> P8
    P6 --> P8
    P7 --> P8
```

---

## Phase 0: Project Foundation, Tooling & UI/UX Design System
- **Objectives:** Establish repository tooling, database connection, auth plumbing, design tokens, and shared layout shells.
- **Modules:** Platform Kernel (`lib/db`, `lib/auth`, `lib/audit`), UI Design System (`Public` & `ERP` themes).
- **Dependencies:** Approved Step 1 documentation.
- **Technical Tasks:**
  - Initialize Next.js (App Router, TypeScript strict), Tailwind CSS, shadcn/ui, Framer Motion, Zod, React Hook Form.
  - Configure ESLint, Prettier, Vitest, Playwright, GitHub Actions CI pipeline.
  - Set up `prisma/schema.prisma` (core tables) & Supabase project/env wiring (without bypassing security checks).
  - Build Public UI shell (Header, Mega Menu, Footer) and ERP SaaS shell (Sidebar, Topbar, Branch Switcher, DataTable primitives).
- **Deliverables:** Runnable app skeleton, verified CI checks, living UI component showcase/theme tokens.
- **Testing Requirements:** Unit tests for RBAC helper & Zod validators; responsive visual check across mobile/tablet/desktop.
- **Completion Criteria:** CI passes, auth session refresh middleware works, UI design system approved.

## Phase 1: Public Institutional Website & Core CMS
- **Objectives:** Deliver the complete public-facing institutional website for student acquisition and brand credibility.
- **Modules:** Public Website (`(public)/*`), CMS (`cms` module + ERP CMS admin screens).
- **Dependencies:** Phase 0.
- **Technical Tasks:**
  - Build Homepage, About, Courses, Faculty directory, Admissions, Results, Achievements, News/Events, Gallery, Contact pages.
  - Build ERP CMS CRUD for Announcements, Achievements/Toppers, Events, Gallery, and Course public metadata with `revalidateTag`.
  - Implement public Enquiry & Event Registration forms with rate limiting + Turnstile/honeypot.
  - Add SEO metadata, OpenGraph, `sitemap.xml`, `robots.txt`, JSON-LD schema.
- **Deliverables:** Live public website backed by real PostgreSQL CMS records.
- **Testing Requirements:** Playwright E2E for enquiry submission & mega-menu navigation; Lighthouse SEO/Accessibility audit >= 90.
- **Completion Criteria:** Zero hardcoded placeholder copy in CMS-managed sections; enquiries persist to DB.

## Phase 2: Identity, RBAC, Branches, Academics & Staff Foundation
- **Objectives:** Establish multi-branch administration, internal user provisioning, academic catalog, and staff/faculty records.
- **Modules:** `identity-rbac`, `branches`, `academics` (courses, subjects, syllabus, classrooms, batches), `staff`.
- **Dependencies:** Phase 0.
- **Technical Tasks:**
  - Implement 9-role RBAC seeding, `user_role_assignments` UI, and server-side permission guards.
  - Build Branch Management, Academic Session, Course/Subject/Syllabus builder, Classroom, and Batch CRUD.
  - Build Staff & Faculty profile management and batch-subject-faculty allocation.
- **Deliverables:** Admin ERP foundation capable of configuring branches, courses, batches, and faculty.
- **Testing Requirements:** RBAC integration tests verifying `403` for unauthorized roles & cross-branch isolation; unit tests for atomic sequence generation.
- **Completion Criteria:** All master data configurable via ERP with full audit logging.

## Phase 3: Admissions Pipeline & Student Management System
- **Objectives:** Digitize enquiry follow-up, admission conversion, student records, KYC documents, and enrolment history.
- **Modules:** `admissions`, `students`.
- **Dependencies:** Phase 2.
- **Technical Tasks:**
  - Build Enquiry CRM Kanban/Table with counselor assignment and follow-up tracking.
  - Build transactional `admitStudentAction` (Student + Parent + User provisioning + Admission Number + initial Enrolment).
  - Build Student Profile, KYC document upload/verification (private Supabase Storage signed URLs), and Batch Transfer workflow.
- **Deliverables:** End-to-end student lifecycle from walk-in/web lead to enrolled batch student.
- **Testing Requirements:** Integration tests for transactional admission rollback, partial unique index on `is_current` enrolment, and private file signed URL access control.
- **Completion Criteria:** Zero orphaned user/student records on failure; parents linked cleanly.

## Phase 4: Timetable, Daily Attendance & Staff Operations
- **Objectives:** Enable daily academic operations—conflict-free scheduling, fast attendance marking, corrections, and leave management.
- **Modules:** `timetable` (`academics` extension), `attendance`, `staff` attendance/leave.
- **Dependencies:** Phase 2, Phase 3.
- **Technical Tasks:**
  - Build Timetable slot scheduler with classroom & faculty overlap detection + daily `class_sessions` materializer.
  - Build Daily Batch & Subject-wise Attendance marking UI, attendance percentage calculator, and 48h lock cron.
  - Build Attendance Correction request/approval workflow & Student/Staff Leave workflows.
- **Deliverables:** Complete attendance and scheduling engine with immutable correction trails.
- **Testing Requirements:** Conflict detection unit tests; E2E roll-call + post-lock correction approval tests.
- **Completion Criteria:** Locked attendance cannot be modified directly; percentages match database counts accurately.

## Phase 5: Finance, Fee Management & PDF Receipts
- **Objectives:** Deliver ledger-grade fee management, installment tracking, discounts, payment collection, and receipts.
- **Modules:** `finance`.
- **Dependencies:** Phase 2, Phase 3.
- **Technical Tasks:**
  - Build Fee Structure templates and auto-installment generator during admission.
  - Build Discount/Scholarship request & separation-of-duties approval workflow.
  - Build Payment collection screen (Cash/UPI/Card/Cheque/NEFT), sequential PDF Receipt generator (`@react-pdf/renderer`), and Reversal/Refund ledger flow.
  - Optional online payment gateway checkout + HMAC webhook handler (if enabled by institute).
- **Deliverables:** Complete fee accounting & printable/downloadable receipts.
- **Testing Requirements:** Financial precision & invariant tests (`gross - discount = net`, `net - paid + refunded = balance`), concurrency/idempotency tests, separation-of-duties RBAC tests.
- **Completion Criteria:** Zero floating-point math; every successful payment produces a unique sequential receipt.

## Phase 6: Examinations, Assignments & Results
- **Objectives:** Digitize competitive exam test series, Mains answer writing assignments, evaluation, and rank generation.
- **Modules:** `exams`.
- **Dependencies:** Phase 2, Phase 3.
- **Technical Tasks:**
  - Build Exam definition & batch mapping (`WEEKLY_TEST`, `MOCK_PRELIMS`, `MOCK_MAINS`, etc.) with negative marking config.
  - Build Bulk Marks entry grid + validated CSV marks importer + Rank computation (`batch_rank`, `institute_rank`).
  - Build Assignment publishing, PDF submission upload, and faculty grading workspace.
- **Deliverables:** End-to-end testing & evaluation suite.
- **Testing Requirements:** Unit tests for negative marking & tie-breaking rank calculation; authorization tests ensuring unpublished results stay hidden from students/parents.
- **Completion Criteria:** Draft results invisible to portals until explicitly published by authorized role.

## Phase 7: Student, Faculty & Parent Portals
- **Objectives:** Deliver role-tailored self-service dashboards for Students, Parents, and Faculty.
- **Modules:** `(portal)/portal/student`, `(portal)/portal/faculty`, `(portal)/portal/parent`.
- **Dependencies:** Phases 4, 5, 6.
- **Technical Tasks:**
  - Build Student Portal (schedule, attendance %, syllabus progress, exam rank cards, assignments, fee receipts, leave).
  - Build Faculty Portal (my classes, quick roll-call, syllabus update, assignment grading, marks entry, leave).
  - Build Parent Portal (multi-ward switcher, attendance alerts, exam progress, fee due/receipts, leave submission).
- **Deliverables:** 3 dedicated, mobile-responsive self-service portals.
- **Testing Requirements:** Strict IDOR E2E tests (Parent A cannot view Student B; Student A cannot view Student B's receipt).
- **Completion Criteria:** Every portal strictly scoped to authenticated actor's self/ward/assigned batches.

## Phase 8: Notifications, Analytics Reports & Production Hardening
- **Objectives:** Automate parent/student alerts, build executive analytics dashboards, and harden for production launch.
- **Modules:** `notifications`, `reports`, Security & Ops Hardening.
- **Dependencies:** Phases 4, 5, 6, 7.
- **Technical Tasks:**
  - Wire multi-channel notifications (In-App inbox + Resend Email + DLT SMS/WhatsApp provider adapter) and Cron jobs.
  - Build Recharts dashboards & CSV exports for Admissions, Attendance, Academic Performance, and Financial Aging/Collections.
  - Perform security audit, rate-limiting verification, PITR backup drill, and load/performance testing.
- **Deliverables:** Production-ready platform deployed on Vercel + Supabase.
- **Testing Requirements:** Full Playwright regression suite across all 9 roles, cron endpoint auth tests, webhook signature verification tests.
- **Completion Criteria:** Security checklist 100% signed off; backup restore verified; production monitoring active.
