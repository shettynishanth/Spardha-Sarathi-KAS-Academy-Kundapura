# Module Specifications

> **Domain Context:** Government Competitive Examination Coaching Institute (UPSC CSE, State PSC, SSC CGL/CHSL, Banking IBPS/SBI, Railways RRB, Defence CDS/NDA) + Multi-Branch Institute Management ERP.

---

## Module A: Public Institutional Website & CMS

### Purpose
Serve as the high-trust public face of the institute—converting prospective aspirants and parents into enquiries while showcasing academic rigor, faculty pedigree, verified exam results, and campus life.

### Pages & Functional Requirements
1. **Homepage (`/`)**:
   - Top utility bar: Branch selector/Helpline, Student/Parent Portal Login, ERP Staff Login, Admission Enquiry CTA.
   - Sticky institutional header + Mega Menu (`About`, `Courses`, `Faculty`, `Admissions`, `Results & Achievers`, `Happenings`, `Contact`).
   - Hero section: High-impact institutional banner/carousel with headline, target exam tracks, and primary CTAs (`Explore Courses`, `Book Free Counseling`).
   - Quick Highlights / Trust Metrics Strip: Selections count, active branches, years of mentorship, mock test participants.
   - Exam Categories & Featured Programs grid (UPSC, State PSC, SSC, Banking, Defence).
   - Latest News, Exam Notifications & Circulars ticker/cards (linked to `cms_announcements`).
   - Hall of Fame / Toppers & Selections showcase (`cms_achievements`).
   - Distinguished Faculty spotlight (`staff_profiles` where `is_featured_public = true`).
   - Campus Life & Gallery preview (`cms_gallery_items`).
   - Comprehensive multi-column Institutional Footer (campuses, helpline, quick links, legal/DPDP policy, grievance link).
2. **About (`/about`)**: Vision, mission, Director's message, pedagogy (Prelims-Mains-Interview mentorship model), infrastructure, branch locations.
3. **Courses (`/courses` & `/courses/[slug]`)**: Filterable by Exam Category, Mode (`Offline`/`Online`/`Hybrid`), and Branch; displays syllabus breakdown, duration, batch timings, faculty highlights, and enquiry form.
4. **Faculty (`/faculty`)**: Filterable by subject/exam vertical; shows academic credentials, teaching experience, subject specialization, and optional research/mentorship bio.
5. **Admissions (`/admissions`)**: Step-by-step admission process, scholarship/entrance test schedule, document checklist, fee overview/FAQs, and embedded **Online Admission Enquiry Form**.
6. **Results & Achievements (`/results`, `/achievements`)**: Year-wise and exam-wise verified selections, rank cards, topper testimonials, and historical selection trends.
7. **News, Events & Gallery (`/news-events`, `/gallery`)**: Exam notifications (UPSC/SSC/PSC calendar alerts), seminars/toppers talks with RSVP, and categorized photo/video albums.
8. **Contact (`/contact`)**: Branch-wise addresses, interactive maps, office timings, direct contact numbers, and general enquiry form.
9. **SEO & CMS**: Dynamic `metadata`, OpenGraph tags, `sitemap.xml`, `robots.txt`, JSON-LD `EducationalOrganization` schema, and ERP CMS editor with Draft -> Published workflow.

---

## Module B: Admissions & Enquiry CRM

### Capabilities
- **Lead Capture:** Sources from Public Website, Walk-in Front Desk, Phone Calls, and Referrals (`enquiries`).
- **Counseling Pipeline:** Status workflow `NEW` -> `CONTACTED` -> `COUNSELLED` -> `CONVERTED` | `DROPPED` with next follow-up reminders.
- **One-Click Admission Conversion:** Converts a counselled lead into an enrolled student—auto-generating a unique branch-scoped Admission Number, provisioning Student & Parent portal accounts (optional immediate invite), assigning Course + Batch + Fee Structure, and collecting initial registration/tuition payment.

---

## Module C: Student Management System

### Capabilities
- **Master Student Profile:** Personal details, guardian/parent links (`student_parents`), educational background, target competitive exam, photo, and masked Aadhaar (`aadhaar_last4`).
- **Document Vault:** Upload, preview, verify, or reject KYC & academic documents (`student_documents`) stored in private Supabase Storage.
- **Enrolment Lifecycle & History:** Tracks `ACTIVE`, `ON_LEAVE`, `SUSPENDED`, `COMPLETED`, `DROPPED`. Supports **Course Upgrades** and **Batch Transfers** (`batch_transfer_logs`) without mutating historical batch records.
- **Student Directory:** Fast server-side search by Admission Number, Name, Phone, Batch, Course, or Fee Status.

---

## Module D: Daily & Subject-Wise Attendance Management

### Capabilities
- **Dual Attendance Modes:**
  1. `DAILY_BATCH` roll-call (overall daily presence for foundation batches).
  2. `SUBJECT_LECTURE` attendance (tied to specific `class_sessions` / faculty lecture).
- **Fast Roll-Call UI:** Keyboard-friendly / one-tap `Present (Default)` toggle to mark exceptions (`Absent`, `Late`) in under 30 seconds for 100+ student halls; auto-marks pre-approved leaves as `EXCUSED_LEAVE`.
- **Attendance Percentage Engine:** Computes overall %, monthly %, and subject-wise % per student, flagging students below configurable institutional threshold (e.g., `< 75%`).
- **Absent Alerts:** Automatically queues In-App + SMS/WhatsApp/Email notifications to parents when a student is marked `ABSENT`.
- **Attendance Lock & Corrections:** Sessions lock after configurable window (e.g., 48 hours). Post-lock edits require an `attendance_corrections` request approved by `BRANCH_MANAGER` or `PRINCIPAL_DIRECTOR`.
- **Leave Workflow:** Students/Parents submit leave requests with optional medical notes; Batch Mentors or Branch Managers approve/reject.

---

## Module E: Academic, Course, Batch & Timetable Management

### Capabilities
- **Academic Catalog:** `exam_categories` -> `courses` -> `subjects` -> `syllabus_topics`.
- **Syllabus Progress Tracking:** Faculty mark `syllabus_topics` covered during `class_sessions`, giving Directors & Students real-time % syllabus completion per batch.
- **Batch Management:** Cohort capacity caps, shift tagging (`MORNING`, `AFTERNOON`, `EVENING`, `WEEKEND`), batch status lifecycle, and faculty subject allocation.
- **Classrooms & Timetable:** Weekly timetable builder with automated **double-booking conflict prevention** for both `classroom_id` and `staff_id`. Materializes daily `class_sessions` supporting ad-hoc rescheduling or substitutions.

---

## Module F: Staff & Faculty Management

### Capabilities
- **Faculty & Staff Directory:** Employee codes, employment type (`FULL_TIME`, `PART_TIME`, `VISITING`), qualifications, public visibility toggle (`is_featured_public`), and branch assignment.
- **Teaching Load & Schedule:** View weekly lecture hours assigned vs. delivered per faculty member.
- **Staff Attendance & Leave:** Daily check-in/status marking by Branch Manager/Admin and leave request approval workflow (`CASUAL`, `SICK`, `EARNED`, `UNPAID`).

---

## Module G: Examination, Assignments & Results

### Capabilities
- **Exam Engine:** Supports `WEEKLY_TEST`, `MOCK_PRELIMS`, `MOCK_MAINS`, `FULL_LENGTH`, and `SCHOLARSHIP` tests with configurable max marks, passing threshold, and negative marking ratio (e.g., `-1/3` for UPSC/SSC).
- **Bulk Marks Entry & CSV Import:** Spreadsheet-like entry grid or validated CSV upload keyed by Admission Number; computes `percentage`, `is_passed`, `batch_rank`, and cross-branch `institute_rank` automatically upon publication.
- **Answer Writing & Assignments:** Faculty publish subjective/Mains practice questions or problem sheets with due dates; students upload PDFs; faculty return marks and annotated/text feedback.
- **Result Publication Gate:** Marks remain `DRAFT` until `BRANCH_MANAGER` or `PRINCIPAL_DIRECTOR` publishes results, triggering portal visibility and parent/student notifications.

---

## Module H: Finance & Fee Management

### Capabilities
- **Fee Structures:** Configurable fee components (Tuition, Registration, Study Material, Test Series, GST/Tax) per course, academic session, and optional branch override.
- **Installment Plans:** Auto-generate standard installment schedules (Lump-sum, 2-part, Monthly/Quarterly) or custom negotiated schedules at admission.
- **Discounts & Scholarships:** Structured discount request & approval workflow with separation of duties and audit trail.
- **Payment Recording & Receipts:** Support `CASH`, `UPI`, `CARD`, `NEFT_RTGS`, `CHEQUE` (with `PENDING`/`CLEARED`/`BOUNCED` tracking), and optional online gateway (`RAZORPAY`). Generates sequential, downloadable **PDF Fee Receipts**.
- **Ledger Integrity:** Zero deletion; mistakes/refunds handled via `VOID`/`REVERSAL`/`REFUND` compensating entries. Live Aging & Defaulter tracking (`UPCOMING`, `DUE`, `OVERDUE`).

---

## Module I: Dedicated Role Portals (`/portal/*`)

1. **Student Portal (`/portal/student`):**
   - Today's timetable & upcoming classes
   - Attendance % gauge + subject-wise calendar
   - Syllabus progress tracker
   - Exam schedule, rank cards, performance trend charts & assignment submission center
   - Fee summary, installment schedule & downloadable PDF receipts
   - Leave applications & institute announcements
2. **Faculty Portal (`/portal/faculty`):**
   - Today's lecture schedule & classroom assignments
   - One-click attendance marking for assigned sessions
   - Syllabus topic completion log
   - Assignment publishing & evaluation queue
   - Exam marks entry for assigned batches
   - Self attendance & leave application
3. **Parent Portal (`/portal/parent`):**
   - Multi-ward switcher (if multiple children enrolled)
   - Real-time attendance status & absent alerts history
   - Ward exam performance, rank trends & faculty remarks
   - Upcoming fee installments, payment history & PDF receipt downloads
   - Leave request submission & direct notice board

---

## Module J: Notifications & Analytics Reporting

### Notifications
- Unified `notification_logs` dispatcher supporting **In-App** (bell inbox), **Email** (Resend), and **SMS/WhatsApp** (DLT-ready Indian provider interface).
- Event triggers: Admission Welcome, Absent Alert, Fee Due/Overdue Reminder, Payment Receipt, Exam Result Published, Timetable Reschedule.

### Reporting Suite (Recharts + CSV Export)
1. **Admission Reports:** Enquiry-to-admission conversion funnel, counselor performance, source ROI, batch fill rates.
2. **Attendance Analytics:** Batch-wise daily trends, chronic absenteeism list (`< 75%`), subject-wise attendance comparison.
3. **Academic Performance:** Batch average trends, topper progression, pass/fail distribution, syllabus completion vs. schedule.
4. **Financial Reports:** Daily collection register (mode-wise: Cash/UPI/Bank), branch revenue summary, outstanding/overdue aging buckets (`0-30`, `31-60`, `60+` days), discount/waiver register.
