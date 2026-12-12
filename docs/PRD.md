# Product Requirements Document (PRD)

> **Product:** Integrated Government Competitive Exam Coaching Institute Website & Multi-Branch ERP  
> **Version:** 1.0 (Discovery & Architecture Baseline)  
> **Target Domain:** Indian Competitive Examinations (UPSC CSE, State PSC, SSC CGL/CHSL, Banking IBPS/SBI, Railway RRB, Defence CDS/NDA)

---

## 1. Executive Summary & Product Vision

Coaching institutes preparing aspirants for high-stakes government competitive examinations often suffer from fragmented operations: a static brochure website disconnected from admissions, Excel-based attendance tracking, manual receipt books prone to revenue leakage, and zero real-time visibility for parents and mentors.

This platform unifies **one authoritative public institutional website** (designed with the credibility, structured mega-navigation, and academic prestige inspired by established universities) with **one multi-branch Institute Management ERP** and **dedicated Student, Parent, and Faculty portals** on a single PostgreSQL/Next.js codebase.

---

## 2. Business Goals & Success Metrics

| Goal | Measurable Outcome |
| :--- | :--- |
| **Increase Admission Conversion** | Unified online enquiry -> counseling CRM -> 1-click student admission with zero lead drop-off |
| **Eliminate Fee Leakage** | 100% receipted fee collection, automated installment reminders, immutable ledger with approval-gated waivers/refunds |
| **Improve Student Retention & Outcomes** | Daily & subject-wise attendance tracking with automated parent absent alerts + Mains/Prelims mock test analytics |
| **Support Multi-Branch Scale** | Clean branch isolation (`branch_id`), branch-specific classrooms/batches/fee registers, and HQ consolidated dashboards |
| **Ensure Auditability & Compliance** | Role-based least-privilege access across 9 user roles, immutable financial/attendance trails, and DPDP Act 2023 data hygiene |

---

## 3. Target Personas

1. **Prospective Aspirant & Parent (Public Web):** Evaluates institute credibility via verified results, faculty experience, batch schedules, and transparent admission counseling.
2. **Institute Leadership (`SUPER_ADMIN`, `INSTITUTE_ADMIN`, `PRINCIPAL_DIRECTOR`):** Monitors branch-level admissions, revenue collections, syllabus completion, faculty attendance, and test series outcomes.
3. **Branch Operations (`BRANCH_MANAGER`, `ACCOUNTANT`, `ADMISSION_STAFF`):** Executes daily lead follow-up, admissions, batch scheduling, fee collection, receipt generation, and attendance oversight.
4. **Teaching Faculty (`FACULTY`):** Marks lecture attendance, logs syllabus progress, evaluates answer-writing assignments, and enters mock exam marks.
5. **Enrolled Student (`STUDENT`) & Guardian (`PARENT`):** Tracks daily timetable, attendance %, syllabus coverage, exam ranks, fee installments, and downloads official receipts.

---

## 4. Scope of Systems (A–M)

| ID | System | Core Capabilities |
| :--- | :--- | :--- |
| **A** | Public Website | Institutional Home, About, Courses, Faculty, Admissions, Results, Achievements, News, Events, Gallery, Contact, SEO & CMS |
| **B** | Admin Management ERP | Branch management, RBAC role assignments, audit logs, CMS publishing, system settings |
| **C** | Student Management | Admission numbers, student/parent profiles, KYC document vault, enrolment history, batch transfers, status tracking |
| **D** | Daily Attendance | Daily batch & subject-lecture roll-call, attendance %, leave workflow, parent absent alerts, post-lock correction approvals |
| **E** | Course & Batch Mgmt | Exam categories, courses, subjects, syllabus topics, academic sessions, batch capacity & shift management |
| **F** | Faculty Management | Faculty profiles, public bio visibility, batch-subject allocations, staff attendance & leave management |
| **G** | Timetable Management | Classroom master, conflict-free weekly timetable slots, daily class session materialization & rescheduling |
| **H** | Examination & Results | Weekly/Prelims/Mains/Scholarship tests, negative marking, rank computation, assignment submission & evaluation |
| **I** | Fee Management | Fee structures, custom/standard installment plans, approval-gated discounts, multi-mode payments, PDF receipts, reversals |
| **J** | Student Portal | Schedule, attendance %, syllabus tracker, exam results & ranks, assignment uploads, fee ledger & receipts |
| **K** | Faculty Portal | Lecture calendar, rapid roll-call, syllabus completion, assignment grading, marks entry, self leave |
| **L** | Parent Portal | Multi-ward switcher, attendance & absent alerts, ward exam analytics, fee dues/receipts, leave application |
| **M** | Notifications & Reports | In-App, Email & DLT SMS/WhatsApp alerts + Admission, Attendance, Academic & Financial analytics + CSV exports |

---

## 5. Non-Functional Requirements

1. **Performance:**
   - Public pages served via Next.js SSR/ISR (`LCP < 2.5s` on 4G mobile networks).
   - ERP tables support server-side pagination, search, and filtering for 10,000+ student records per branch without client lag.
2. **Security & Privacy:**
   - Server-side RBAC on every Server Action, Route Handler, and File Download.
   - Masked Aadhaar (`last 4 digits only`), private signed URLs for KYC documents & receipts, mandatory MFA for admin/finance roles.
3. **Reliability & Data Integrity:**
   - ACID database transactions for admissions, batch transfers, and fee payments.
   - Zero destructive deletion of financial, attendance, or audit records.
4. **Timezone & Localization:**
   - Default timezone `Asia/Kolkata` (IST), currency `INR (₹)` with Indian numbering format (`1,25,000.00`).
5. **Accessibility & Responsiveness:**
   - WCAG 2.1 AA contrast compliance; mobile-first responsive Public Website and tablet/desktop-optimized ERP with responsive mobile views for portals and attendance roll-call.

---

## 6. Documented Institutional Policy Assumptions (Requiring Stakeholder Confirmation)

> Per execution rules, policy assumptions are explicitly surfaced here rather than silently hardcoded:

1. **Attendance Edit Lock Window:** Assumed **48 hours** after `session_date` before direct faculty edits lock and require `BRANCH_MANAGER` / `PRINCIPAL_DIRECTOR` approval via `attendance_corrections`. *(Configurable per institute setting.)*
2. **Minimum Attendance Threshold:** Assumed **75%** threshold for warning badges and parent alerts.
3. **Financial Year & Receipt Sequence:** Assumed Indian Financial Year (`April 1 – March 31`, e.g., `26-27`) with branch-prefixed sequential receipt numbers.
4. **Admission Fee & GST Treatment:** Tax rate (`tax_rate_percent`, e.g., 18% GST vs. exempt depending on institute registration/course classification) is modeled as configurable per `fee_structures` row.
5. **Discount Approval Cap:** Assumed `BRANCH_MANAGER` can approve discounts up to a configurable limit (e.g., 15% or ₹10,000), above which `PRINCIPAL_DIRECTOR` or `INSTITUTE_ADMIN` approval is required.
6. **Online Payment Gateway:** Designed with clean adapter support for Razorpay/Cashfree alongside offline Cash/UPI/Cheque/NEFT collection, pending merchant KYC onboarding.
7. **SMS DLT Compliance:** Automated Indian SMS alerts require institutional DLT Entity ID and approved message templates prior to Phase 8 activation.
