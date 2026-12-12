# Database Architecture Design

> **Status:** Planning Specification (Step 1)  
> **Database Engine:** PostgreSQL 15+ (Managed via Supabase Postgres)  
> **ORM:** Prisma ORM (Schema-first, strict migrations, transactional integrity)  
> **Scope:** Unified Relational Schema for Public CMS + Multi-Branch Institute Management ERP

---

## 1. Architectural Principles

1. **Multi-Branch Readiness from Day 1:** Every branch-scoped operational entity (`students`, `batches`, `staff_profiles`, `attendance_sessions`, `fee_accounts`, `payment_transactions`, `classrooms`, `exam_schedules`, `enquiries`) carries a non-null `branch_id` foreign key referencing `branches.id`. Global/shared master definitions (such as `courses`, `subjects`, `cms_pages`, `roles`) live at the institute level with optional branch overrides.
2. **Temporal & Historical Integrity:**
   - Student batch/course changes never overwrite history. `student_enrollments` and `batch_transfer_logs` preserve effective dates (`effective_from`, `effective_to`), status transitions, and transfer reasons.
   - Attendance records are never silently edited. Corrections create explicit `attendance_corrections` approval records linked to the original `attendance_records` row, preserving both the original state and corrected state.
   - Financial transactions are strictly **append-only**. Mistakes or refunds are recorded as compensating `VOID`, `REVERSAL`, or `REFUND` transactions linked via `parent_transaction_id`—never via `DELETE` or destructive `UPDATE`.
3. **Soft Delete vs. Hard Delete:**
   - Operational, academic, attendance, and financial records **must never be hard-deleted**. They use `deleted_at` (soft delete) or explicit status enums (`ARCHIVED`, `WITHDRAWN`, `CANCELLED`).
   - Only non-audited transient drafts (e.g., unsaved CMS drafts before publication) may be purged.
4. **Auth Decoupling:** `users` in the `public` schema stores `auth_user_id` (UUID from Supabase `auth.users`), avoiding cross-schema foreign keys that break Prisma migrations while maintaining a strict `1:1` unique mapping.
5. **Standard Audit Columns:** All core domain tables include:
   - `id` (`UUID` PK, `gen_random_uuid()`)
   - `created_at` (`TIMESTAMPTZ`, default `now()`)
   - `updated_at` (`TIMESTAMPTZ`, auto-updated)
   - `created_by` (`UUID`, nullable FK -> `users.id`)
   - `updated_by` (`UUID`, nullable FK -> `users.id`)

---

## 2. Domain Groupings & Table Specifications

### 2.1 Identity, Access & Branch Topology

| Table | Purpose | Key Columns & Constraints |
| :--- | :--- | :--- |
| `branches` | Physical coaching centers & future franchise/city branches | `id` (PK), `code` (UNIQUE, e.g., `BLR-MAIN`), `name`, `city`, `state`, `address`, `phone`, `email`, `is_headquarters` (BOOL), `is_active` (BOOL), `timezone` (default `Asia/Kolkata`) |
| `users` | Application user profile linked to Supabase Auth | `id` (PK), `auth_user_id` (UNIQUE UUID), `email` (UNIQUE), `phone` (UNIQUE nullable), `full_name`, `avatar_url`, `status` (`ACTIVE`, `SUSPENDED`, `INACTIVE`), `last_login_at` |
| `roles` | System RBAC roles (9 canonical roles) | `id` (PK), `code` (UNIQUE: `SUPER_ADMIN`, `INSTITUTE_ADMIN`, `PRINCIPAL_DIRECTOR`, `BRANCH_MANAGER`, `ACCOUNTANT`, `ADMISSION_STAFF`, `FACULTY`, `STUDENT`, `PARENT`), `name`, `hierarchy_level` (INT) |
| `user_role_assignments` | Assigns roles to users with optional branch scope | `id` (PK), `user_id` (FK -> `users`), `role_id` (FK -> `roles`), `branch_id` (nullable FK -> `branches`; NULL = institute-wide), `is_active`, `assigned_at`, `assigned_by`; UNIQUE `(user_id, role_id, branch_id)` |
| `audit_logs` | Immutable security & compliance trail | `id` (PK), `actor_user_id` (FK -> `users`), `actor_role`, `branch_id` (nullable), `action` (e.g., `PAYMENT_VOIDED`, `ATTENDANCE_CORRECTED`), `entity_type`, `entity_id`, `before_data` (JSONB), `after_data` (JSONB), `ip_address`, `user_agent`, `created_at` |

### 2.2 Academic Catalog & Scheduling

| Table | Purpose | Key Columns & Constraints |
| :--- | :--- | :--- |
| `exam_categories` | Competitive exam verticals (e.g., UPSC CSE, State PSC, SSC, Banking, Defence) | `id` (PK), `code` (UNIQUE), `name`, `slug` (UNIQUE), `display_order`, `is_active` |
| `courses` | Master course programs (e.g., UPSC Prelims+Mains Integrated 2027) | `id` (PK), `exam_category_id` (FK), `code` (UNIQUE), `title`, `slug` (UNIQUE), `duration_months`, `mode` (`OFFLINE`, `ONLINE`, `HYBRID`), `eligibility`, `description`, `is_published`, `is_active` |
| `subjects` | Subjects / modules (e.g., Indian Polity, Quantitative Aptitude) | `id` (PK), `code` (UNIQUE), `name`, `description`, `is_active` |
| `course_subjects` | Mapping of subjects to courses with syllabus weightage | `id` (PK), `course_id` (FK), `subject_id` (FK), `planned_hours`, `display_order`; UNIQUE `(course_id, subject_id)` |
| `syllabus_topics` | Granular syllabus units for progress & lecture tracking | `id` (PK), `course_subject_id` (FK), `title`, `unit_number`, `estimated_hours`, `display_order` |
| `academic_sessions` | Academic years / intake cycles (e.g., `2026-27`) | `id` (PK), `code` (UNIQUE), `name`, `start_date`, `end_date`, `is_current` |
| `classrooms` | Physical rooms / virtual rooms per branch | `id` (PK), `branch_id` (FK), `code`, `name`, `capacity` (INT), `room_type` (`LECTURE_HALL`, `SEMINAR`, `LAB`, `VIRTUAL`), `is_active`; UNIQUE `(branch_id, code)` |
| `batches` | Active student cohorts running a course at a branch | `id` (PK), `branch_id` (FK), `course_id` (FK), `academic_session_id` (FK), `batch_code` (UNIQUE), `name`, `start_date`, `end_date`, `max_capacity`, `shift` (`MORNING`, `AFTERNOON`, `EVENING`, `WEEKEND`), `status` (`UPCOMING`, `ONGOING`, `COMPLETED`, `CANCELLED`), `coordinator_staff_id` (nullable FK -> `staff_profiles`) |
| `batch_subject_allocations` | Assigns faculty to teach a subject in a specific batch | `id` (PK), `batch_id` (FK), `subject_id` (FK), `staff_id` (FK -> `staff_profiles`), `is_primary` (BOOL), `assigned_from`, `assigned_to`; UNIQUE `(batch_id, subject_id, staff_id)` |
| `timetable_slots` | Recurring weekly or date-specific lecture schedule | `id` (PK), `branch_id` (FK), `batch_id` (FK), `subject_id` (FK), `staff_id` (FK), `classroom_id` (FK), `day_of_week` (0-6), `start_time` (TIME), `end_time` (TIME), `effective_from` (DATE), `effective_to` (DATE nullable), `is_active` |
| `class_sessions` | Concrete materialized lecture instance on a given date | `id` (PK), `branch_id` (FK), `batch_id` (FK), `subject_id` (FK), `staff_id` (FK), `classroom_id` (nullable FK), `timetable_slot_id` (nullable FK), `session_date` (DATE), `start_time`, `end_time`, `topic_covered`, `syllabus_topic_id` (nullable FK), `status` (`SCHEDULED`, `COMPLETED`, `CANCELLED`, `RESCHEDULED`) |

**Integrity Rules for Scheduling:**
- Conflict validation at service layer + exclusion checks: a `classroom_id` or `staff_id` cannot have overlapping `ACTIVE` `timetable_slots` on the same `day_of_week` and overlapping `[start_time, end_time)` within overlapping `[effective_from, effective_to]`.

### 2.3 Student Management & Enrolment History

| Table | Purpose | Key Columns & Constraints |
| :--- | :--- | :--- |
| `enquiries` | Walk-in / web admission leads before conversion | `id` (PK), `branch_id` (FK), `full_name`, `phone`, `email`, `interested_course_id` (nullable FK), `source` (`WEBSITE`, `WALK_IN`, `REFERRAL`, `CAMPAIGN`), `counselor_staff_id` (nullable FK), `status` (`NEW`, `CONTACTED`, `COUNSELLED`, `CONVERTED`, `DROPPED`), `follow_up_date`, `notes` |
| `students` | Core student master record | `id` (PK), `user_id` (UNIQUE FK -> `users`), `branch_id` (FK), `admission_number` (UNIQUE, e.g., `INST-2026-BLR-0042`), `roll_number` (nullable), `date_of_birth`, `gender`, `category` (`GENERAL`, `OBC`, `SC`, `ST`, `EWS`), `aadhaar_last4` (encrypted/masked, never full plain Aadhaar), `address_line`, `city`, `state`, `pincode`, `highest_qualification`, `target_exam`, `academic_status` (`ACTIVE`, `ON_LEAVE`, `SUSPENDED`, `COMPLETED`, `DROPPED`), `admission_date`, `photo_url`, `deleted_at` |
| `parents` | Parent / Guardian profile | `id` (PK), `user_id` (UNIQUE FK -> `users`), `full_name`, `phone`, `email`, `occupation`, `address` |
| `student_parents` | M:N link between students and parents (supports siblings & multiple guardians) | `id` (PK), `student_id` (FK), `parent_id` (FK), `relationship` (`FATHER`, `MOTHER`, `GUARDIAN`), `is_primary_contact` (BOOL), `receives_alerts` (BOOL); UNIQUE `(student_id, parent_id)` |
| `student_documents` | KYC, mark sheets, category certificates, photos in private storage | `id` (PK), `student_id` (FK), `document_type` (`PHOTO`, `ID_PROOF`, `DEGREE_CERT`, `TENTH_MARKSHEET`, `TWELFTH_MARKSHEET`, `CATEGORY_CERT`), `storage_path` (private bucket path), `verification_status` (`PENDING`, `VERIFIED`, `REJECTED`), `verified_by` (nullable FK -> `users`), `verified_at`, `rejection_reason` |
| `student_enrollments` | Historical record of student course & batch enrolments | `id` (PK), `branch_id` (FK), `student_id` (FK), `course_id` (FK), `batch_id` (FK), `academic_session_id` (FK), `enrollment_number` (UNIQUE), `enrolled_on` (DATE), `effective_from` (DATE), `effective_to` (DATE nullable), `is_current` (BOOL), `status` (`ACTIVE`, `TRANSFERRED`, `COMPLETED`, `WITHDRAWN`, `SUSPENDED`), `enrolled_by` (FK -> `users`) |
| `batch_transfer_logs` | Explicit audit record when a student moves between batches/branches | `id` (PK), `student_id` (FK), `from_enrollment_id` (FK), `to_enrollment_id` (FK), `from_batch_id` (FK), `to_batch_id` (FK), `transfer_date`, `reason`, `approved_by` (FK -> `users`) |

**Integrity Rules for Enrolment History:**
- Partial unique index: `CREATE UNIQUE INDEX uq_student_current_enrollment ON student_enrollments (student_id, course_id) WHERE is_current = true;` ensures a student cannot simultaneously have two active current enrolments in the same course without transferring/closing the prior one.
- Admission numbers are generated atomically via a branch/year sequence table (`number_sequences`) inside a `SERIALIZABLE` / row-locked Prisma transaction.

### 2.4 Attendance Management (Student & Staff)

| Table | Purpose | Key Columns & Constraints |
| :--- | :--- | :--- |
| `attendance_sessions` | Represents a roll-call event (either daily batch roll-call or specific subject lecture) | `id` (PK), `branch_id` (FK), `batch_id` (FK), `class_session_id` (nullable FK -> `class_sessions`), `subject_id` (nullable FK -> `subjects`), `attendance_type` (`DAILY_BATCH`, `SUBJECT_LECTURE`), `session_date` (DATE), `marked_by` (FK -> `users`), `marked_at`, `is_locked` (BOOL), `locked_at` |
| `attendance_records` | Per-student status for an `attendance_sessions` row | `id` (PK), `attendance_session_id` (FK), `student_id` (FK), `status` (`PRESENT`, `ABSENT`, `LATE`, `EXCUSED_LEAVE`), `remarks`, `parent_notified_at`; UNIQUE `(attendance_session_id, student_id)` |
| `attendance_corrections` | Immutable correction workflow (never overwrites silently) | `id` (PK), `attendance_record_id` (FK), `previous_status`, `requested_status`, `reason`, `requested_by` (FK -> `users`), `requested_at`, `approval_status` (`PENDING`, `APPROVED`, `REJECTED`), `reviewed_by` (nullable FK -> `users`), `reviewed_at`, `review_notes` |
| `student_leave_requests` | Pre-approved or post-facto student leave applications | `id` (PK), `branch_id` (FK), `student_id` (FK), `from_date`, `to_date`, `reason`, `supporting_doc_path`, `submitted_by` (FK -> `users` - student or parent), `status` (`PENDING`, `APPROVED`, `REJECTED`), `reviewed_by` (nullable FK), `reviewed_at` |
| `staff_attendance` | Daily attendance for faculty and administrative staff | `id` (PK), `branch_id` (FK), `staff_id` (FK -> `staff_profiles`), `attendance_date` (DATE), `status` (`PRESENT`, `ABSENT`, `HALF_DAY`, `ON_LEAVE`, `HOLIDAY`), `check_in_at`, `check_out_at`, `marked_by` (FK -> `users`), `remarks`; UNIQUE `(staff_id, attendance_date)` |

**Integrity Rules for Attendance:**
- Unique constraint on `attendance_sessions` prevents duplicate marking for the same `(batch_id, session_date, attendance_type, subject_id)` (handling NULL `subject_id` via partial unique index for `DAILY_BATCH`).
- Once `is_locked = true` (e.g., 24 hours after session or end-of-day cutoff), direct edits to `attendance_records` are blocked by server policy; changes must go through `attendance_corrections` approved by `BRANCH_MANAGER` or `PRINCIPAL_DIRECTOR`.

### 2.5 Staff & Faculty Management

| Table | Purpose | Key Columns & Constraints |
| :--- | :--- | :--- |
| `staff_profiles` | Faculty & non-teaching ERP staff profile | `id` (PK), `user_id` (UNIQUE FK -> `users`), `branch_id` (FK), `employee_code` (UNIQUE), `staff_type` (`FACULTY`, `ADMIN`, `COUNSELOR`, `ACCOUNTS`, `MANAGEMENT`), `designation`, `department`, `qualifications`, `specialization`, `experience_years`, `joining_date`, `employment_type` (`FULL_TIME`, `PART_TIME`, `VISITING`), `bio_public` (TEXT), `is_featured_public` (BOOL), `status` (`ACTIVE`, `ON_LEAVE`, `RESIGNED`, `TERMINATED`) |
| `staff_leave_requests` | Leave requests for faculty & staff | `id` (PK), `branch_id` (FK), `staff_id` (FK), `leave_type` (`CASUAL`, `SICK`, `EARNED`, `UNPAID`), `from_date`, `to_date`, `total_days`, `reason`, `status` (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`), `approved_by` (nullable FK -> `users`), `approved_at` |

### 2.6 Examinations, Assignments & Results

| Table | Purpose | Key Columns & Constraints |
| :--- | :--- | :--- |
| `exams` | Test series, mock Prelims/Mains, weekly tests, scholarship tests | `id` (PK), `branch_id` (nullable FK; NULL = all-branch test series), `course_id` (FK), `subject_id` (nullable FK), `title`, `exam_type` (`WEEKLY_TEST`, `MOCK_PRELIMS`, `MOCK_MAINS`, `FULL_LENGTH`, `SCHOLARSHIP`), `max_marks` (DECIMAL(6,2)), `passing_marks` (DECIMAL(6,2)), `negative_marking_ratio` (DECIMAL(4,2), e.g., `0.33`), `duration_minutes` (INT), `exam_date` (DATE), `start_time` (TIME), `status` (`DRAFT`, `SCHEDULED`, `CONDUCTED`, `RESULTS_PUBLISHED`, `ARCHIVED`) |
| `exam_batches` | Assigns an exam to one or more batches | `id` (PK), `exam_id` (FK), `batch_id` (FK); UNIQUE `(exam_id, batch_id)` |
| `exam_results` | Student marks, attendance in exam, rank, and evaluation notes | `id` (PK), `exam_id` (FK), `student_id` (FK), `batch_id` (FK), `attendance_status` (`APPEARED`, `ABSENT`), `marks_obtained` (DECIMAL(6,2) nullable), `percentage` (DECIMAL(5,2) nullable), `batch_rank` (INT nullable), `institute_rank` (INT nullable), `is_passed` (BOOL nullable), `remarks`, `evaluated_by` (nullable FK -> `users`), `evaluated_at`, `published_at`; UNIQUE `(exam_id, student_id)` |
| `assignments` | Study tasks, answer writing practice, problem sets | `id` (PK), `branch_id` (FK), `batch_id` (FK), `subject_id` (FK), `created_by_staff_id` (FK -> `staff_profiles`), `title`, `description`, `attachment_path`, `due_at`, `max_marks`, `status` (`DRAFT`, `PUBLISHED`, `CLOSED`) |
| `assignment_submissions` | Student submission & faculty evaluation | `id` (PK), `assignment_id` (FK), `student_id` (FK), `submission_file_path`, `notes`, `submitted_at`, `marks_awarded`, `feedback`, `graded_by` (nullable FK -> `users`), `graded_at`, `status` (`SUBMITTED`, `LATE`, `GRADED`, `RESUBMIT_REQUESTED`); UNIQUE `(assignment_id, student_id)` |

### 2.7 Finance & Fee Management (Ledger-Grade)

| Table | Purpose | Key Columns & Constraints |
| :--- | :--- | :--- |
| `fee_structures` | Reusable fee templates per course, session, and optional branch | `id` (PK), `branch_id` (nullable FK), `course_id` (FK), `academic_session_id` (FK), `name`, `tuition_fee` (DECIMAL(12,2)), `registration_fee`, `study_material_fee`, `test_series_fee`, `tax_rate_percent` (DECIMAL(5,2)), `total_amount` (DECIMAL(12,2)), `max_installments` (INT), `is_active` |
| `student_fee_accounts` | Enrolment-level financial contract for a student | `id` (PK), `branch_id` (FK), `student_id` (FK), `enrollment_id` (UNIQUE FK -> `student_enrollments`), `fee_structure_id` (FK), `gross_amount` (DECIMAL(12,2)), `discount_amount` (DECIMAL(12,2), default 0), `net_payable_amount` (DECIMAL(12,2)), `paid_amount` (DECIMAL(12,2), default 0), `refunded_amount` (DECIMAL(12,2), default 0), `balance_amount` (DECIMAL(12,2)), `status` (`PENDING`, `PARTIAL`, `PAID`, `OVERDUE`, `WAIVED`, `CLOSED`) |
| `fee_installments` | Scheduled due dates and amounts per student fee account | `id` (PK), `fee_account_id` (FK), `installment_number` (INT), `title`, `due_date` (DATE), `due_amount` (DECIMAL(12,2)), `paid_amount` (DECIMAL(12,2), default 0), `status` (`UPCOMING`, `DUE`, `PARTIAL`, `PAID`, `OVERDUE`, `WAIVED`); UNIQUE `(fee_account_id, installment_number)` |
| `fee_discounts` | Scholarships, merit waivers, sibling/early-bird discounts with approval | `id` (PK), `fee_account_id` (FK), `discount_type` (`MERIT_SCHOLARSHIP`, `EARLY_BIRD`, `SIBLING`, `ECONOMIC_WEAKER`, `STAFF_WARD`, `OTHER`), `amount` (DECIMAL(12,2)), `reason`, `requested_by` (FK -> `users`), `approval_status` (`PENDING`, `APPROVED`, `REJECTED`), `approved_by` (nullable FK -> `users`), `approved_at` |
| `payment_transactions` | **Immutable** financial transaction ledger | `id` (PK), `branch_id` (FK), `fee_account_id` (FK), `student_id` (FK), `transaction_type` (`PAYMENT`, `REFUND`, `REVERSAL`), `parent_transaction_id` (nullable FK -> `payment_transactions`), `amount` (DECIMAL(12,2), strictly > 0), `payment_mode` (`CASH`, `UPI`, `CARD`, `NEFT_RTGS`, `CHEQUE`, `ONLINE_GATEWAY`), `gateway_order_id`, `gateway_payment_id` (UNIQUE nullable), `reference_number`, `cheque_status` (`PENDING`, `CLEARED`, `BOUNCED` nullable), `status` (`INITIATED`, `SUCCESS`, `FAILED`, `VOIDED`), `collected_by` (nullable FK -> `users`), `paid_at`, `notes` |
| `payment_installment_allocations` | Maps each payment/reversal accurately to installment rows | `id` (PK), `payment_transaction_id` (FK -> `payment_transactions`), `fee_installment_id` (FK -> `fee_installments`), `allocated_amount` (DECIMAL(12,2)); UNIQUE `(payment_transaction_id, fee_installment_id)` |
| `fee_receipts` | Tamper-evident receipt tied `1:1` to a successful `PAYMENT` transaction | `id` (PK), `branch_id` (FK), `payment_transaction_id` (UNIQUE FK -> `payment_transactions`), `receipt_number` (UNIQUE, e.g., `RCPT/26-27/BLR/000184`), `issued_at`, `issued_by` (FK -> `users`), `pdf_storage_path`, `is_cancelled` (BOOL), `cancelled_reason` |

**Financial Integrity Rules:**
- Monetary columns **always** use `DECIMAL(12, 2)` (never IEEE-754 `FLOAT` or `REAL`).
- `student_fee_accounts.net_payable_amount = gross_amount - discount_amount` (enforced via DB `CHECK` constraint and Prisma transaction).
- `balance_amount = net_payable_amount - paid_amount + refunded_amount` updated atomically inside a DB transaction whenever a `PAYMENT`, `REFUND`, or approved `fee_discounts` entry settles.
- Reversing a payment sets the original transaction's `status = 'VOIDED'` (and receipt `is_cancelled = true`) **only** alongside inserting a new `REVERSAL` row referencing `parent_transaction_id` and writing an `audit_logs` entry.

### 2.8 Notifications, Public CMS & System Sequences

| Table | Purpose | Key Columns & Constraints |
| :--- | :--- | :--- |
| `notification_logs` | Multi-channel alert dispatch & delivery audit | `id` (PK), `branch_id` (nullable FK), `recipient_user_id` (nullable FK), `recipient_contact`, `channel` (`IN_APP`, `EMAIL`, `SMS`, `WHATSAPP`), `event_type` (`ABSENT_ALERT`, `FEE_REMINDER`, `FEE_RECEIPT`, `EXAM_RESULT`, `ANNOUNCEMENT`), `title`, `body`, `payload` (JSONB), `status` (`QUEUED`, `SENT`, `FAILED`, `READ`), `provider_message_id`, `sent_at`, `read_at` |
| `cms_announcements` | News, notifications, exam alerts, admission circulars | `id` (PK), `branch_id` (nullable FK), `title`, `slug` (UNIQUE), `category` (`EXAM_ALERT`, `ADMISSION`, `NEWS`, `EVENT`, `CIRCULAR`), `summary`, `body_markdown`, `attachment_url`, `is_pinned`, `publish_at`, `expire_at`, `status` (`DRAFT`, `PUBLISHED`, `ARCHIVED`), `author_id` (FK -> `users`) |
| `cms_achievements` | Toppers, rank holders, selections (e.g., UPSC AIR / State PSC ranks) | `id` (PK), `student_name`, `roll_or_batch_label`, `exam_category_id` (FK), `exam_year` (INT), `rank_or_result`, `service_allotted`, `photo_url`, `testimonial`, `is_featured`, `display_order`, `status` (`DRAFT`, `PUBLISHED`, `ARCHIVED`) |
| `cms_events` | Seminars, workshops, toppers talks, open mock tests | `id` (PK), `branch_id` (nullable FK), `title`, `slug` (UNIQUE), `event_date`, `venue`, `registration_link`, `banner_url`, `description`, `status` |
| `cms_event_registrations` | Public attendee RSVPs for seminars & open mock tests | `id` (PK), `event_id` (FK -> `cms_events`), `full_name`, `phone`, `email`, `target_exam`, `registered_at`; UNIQUE `(event_id, phone)` |
| `cms_blocks` | Structured editable content blocks (Hero slides, About/Director's message, Highlights) | `id` (PK), `block_key` (UNIQUE, e.g., `HERO_SLIDE_1`, `DIRECTOR_MESSAGE`), `section_type`, `title`, `subtitle`, `body_markdown`, `media_url`, `cta_label`, `cta_href`, `display_order`, `is_published` |
| `cms_gallery_items` | Categorized photos/videos for campus, classrooms, felicitation ceremonies | `id` (PK), `branch_id` (nullable FK), `album_name`, `title`, `media_type` (`IMAGE`, `VIDEO`), `media_url`, `caption`, `display_order`, `is_published` |
| `number_sequences` | Atomic counter for admission numbers, receipt numbers, employee codes | `id` (PK), `scope_key` (UNIQUE, e.g., `ADM:2026:BLR`), `last_value` (INT), `updated_at` |

---

## 3. Indexing Strategy

High-frequency query patterns and their supporting indexes:

1. **Multi-Branch Filtering:** Composite indexes `(branch_id, academic_status)` on `students`, `(branch_id, status)` on `batches`, `(branch_id, paid_at DESC)` on `payment_transactions`.
2. **Attendance Heatmaps & Daily Roll-Calls:**
   - `idx_att_session_branch_date` on `attendance_sessions (branch_id, session_date DESC)`
   - `idx_att_record_student_status` on `attendance_records (student_id, status)`
3. **Fee Defaulter & Collection Reports:**
   - `idx_fee_acc_branch_status` on `student_fee_accounts (branch_id, status)`
   - `idx_installment_due_status` on `fee_installments (due_date, status)`
   - `idx_payment_tx_branch_date` on `payment_transactions (branch_id, status, paid_at DESC)`
4. **Student & Parent Portal Lookups:**
   - `idx_enrollment_student_current` on `student_enrollments (student_id, is_current)`
   - `idx_exam_result_student` on `exam_results (student_id, published_at DESC)`
   - `idx_notification_recipient_read` on `notification_logs (recipient_user_id, read_at, created_at DESC)`
5. **Security & Audit Investigations:**
   - `idx_audit_entity` on `audit_logs (entity_type, entity_id, created_at DESC)`
   - `idx_audit_actor` on `audit_logs (actor_user_id, created_at DESC)`
