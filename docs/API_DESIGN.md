# API & Server Action Design

> **Pattern:** Next.js App Router hybrid interface — **Server Actions** for authenticated form/UI mutations in ERP & Portals, and **REST Route Handlers (`/api/v1/*`)** for external webhooks, scheduled cron jobs, signed file downloads, PDF generation, and public lead intake.

---

## 1. Architectural Conventions

1. **Standardized Response Envelope (Route Handlers & Server Actions):**
   ```typescript
   type ActionResult<T> =
     | { ok: true; data: T; message?: string }
     | {
         ok: false;
         error: {
           code:
             | "UNAUTHORIZED"
             | "FORBIDDEN"
             | "VALIDATION_ERROR"
             | "NOT_FOUND"
             | "CONFLICT"
             | "RATE_LIMITED"
             | "INTERNAL_ERROR";
           message: string;
           fieldErrors?: Record<string, string[]>;
         };
       };
   ```
2. **Idempotency:** Payment recording, admission conversion, and webhook handlers accept/enforce idempotency keys or unique natural constraints so network retries never duplicate records.
3. **Pagination, Filtering & Sorting Standard:**
   All ERP list queries (`GET` or Server Component searchParams) use uniform cursor/offset pagination:
   - Query params: `page` (default `1`), `pageSize` (default `25`, max `100`), `search`, `branchId`, `sortBy`, `sortOrder` (`asc` | `desc`).
   - Return shape: `{ items: T[], totalCount: number, page: number, pageSize: number, totalPages: number }`.
4. **Timezone & Date Serialization:**
   - Store all timestamps in UTC (`TIMESTAMPTZ`), render in `Asia/Kolkata` (IST).
   - Pure calendar dates (`session_date`, `due_date`, `date_of_birth`, `exam_date`) use ISO `YYYY-MM-DD` strings to avoid midnight timezone drift.

---

## 2. Public Endpoints (`/api/v1/public/*`)

| Endpoint | Method | Auth | Rate Limit | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `/api/v1/public/enquiries` | `POST` | Public (Turnstile + Honeypot) | 5 / 10 min / IP | Submit admission enquiry / callback request |
| `/api/v1/public/events/register` | `POST` | Public | 5 / 10 min / IP | Register for open seminar / scholarship mock test |
| `/api/v1/public/courses` | `GET` | Public (Cached) | 60 / min / IP | Public course & batch intake catalog filter |

*Note:* Public pages (`Home`, `About`, `Courses`, `Faculty`, `Results`, `Achievements`, `News`, `Gallery`) query Prisma directly inside cached React Server Components (`revalidateTag`) rather than making client-side API calls.

---

## 3. Authenticated ERP & Portal Endpoints & Server Actions

### 3.1 Admissions & Student Management
- `createEnquiryAction(input)` — `ADMISSION_STAFF+`
- `updateEnquiryStatusAction(enquiryId, status, notes)` — `ADMISSION_STAFF+`
- `admitStudentAction(input)` — `ADMISSION_STAFF+` (Transactional: creates `User` in Supabase Auth + `users` + `students` + `student_parents` + initial `student_enrollments` + `student_fee_accounts` + `fee_installments` + optional initial `payment_transactions` & `fee_receipts`)
- `updateStudentProfileAction(studentId, input)` — `ADMISSION_STAFF+` / `BRANCH_MANAGER+`
- `transferStudentBatchAction(input)` — `BRANCH_MANAGER+` / `PRINCIPAL_DIRECTOR+` (Closes prior `student_enrollments`, creates new enrolment, logs `batch_transfer_logs`)
- `changeStudentStatusAction(studentId, newStatus, reason)` — `BRANCH_MANAGER+` / `PRINCIPAL_DIRECTOR+`
- `POST /api/v1/students/[id]/documents/upload-url` — Returns signed upload path/token after verifying MIME & quota.
- `GET /api/v1/files/signed-url?docId=...` — Verifies RBAC + branch/self/ward ownership, returns 120-second signed Supabase Storage URL.

### 3.2 Academics, Batches & Timetable
- `upsertCourseAction`, `upsertSubjectAction`, `upsertSyllabusTopicAction` — `PRINCIPAL_DIRECTOR+` / `INSTITUTE_ADMIN+`
- `createBatchAction`, `updateBatchAction` — `BRANCH_MANAGER+` / `INSTITUTE_ADMIN+`
- `assignBatchFacultyAction(batchId, subjectId, staffId)` — `BRANCH_MANAGER+` / `PRINCIPAL_DIRECTOR+`
- `createTimetableSlotAction(input)` — Checks **classroom** and **faculty** double-booking conflicts before insert.
- `generateClassSessionsAction(batchId, fromDate, toDate)` — Materializes `class_sessions` from active `timetable_slots`.
- `markTopicCompletedAction(classSessionId, syllabusTopicId, notes)` — `FACULTY` (assigned) / `BRANCH_MANAGER+`

### 3.3 Attendance & Leave
- `getBatchAttendanceRoster(batchId, date, type, subjectId?)` — Returns enrolled active students + pre-approved leaves for the date.
- `submitAttendanceAction(input)` — `FACULTY` (assigned) / `BRANCH_MANAGER+`. Upserts `attendance_sessions` & `attendance_records` atomically if `!is_locked`. Triggers parent absent alert queue for `ABSENT` rows.
- `requestAttendanceCorrectionAction(recordId, requestedStatus, reason)` — `FACULTY` / `BRANCH_MANAGER+`
- `reviewAttendanceCorrectionAction(correctionId, decision, notes)` — `BRANCH_MANAGER+` / `PRINCIPAL_DIRECTOR+`. On `APPROVED`, updates `attendance_records` and writes `audit_logs`.
- `submitStudentLeaveAction(input)` — `STUDENT` (self) / `PARENT` (ward)
- `reviewStudentLeaveAction(leaveId, decision)` — `FACULTY` (mentor) / `BRANCH_MANAGER+`
- `markStaffAttendanceAction(branchId, date, entries[])` — `BRANCH_MANAGER+` / `INSTITUTE_ADMIN+`
- `submitStaffLeaveAction` & `reviewStaffLeaveAction`

### 3.4 Examinations, Assignments & Results
- `createExamAction(input)` & `assignExamBatchesAction` — `FACULTY` / `BRANCH_MANAGER+` / `PRINCIPAL_DIRECTOR+`
- `bulkUpsertExamMarksAction(examId, marks[])` — `FACULTY` (assigned, while status != `RESULTS_PUBLISHED`) / `BRANCH_MANAGER+`
- `publishExamResultsAction(examId)` — `BRANCH_MANAGER+` / `PRINCIPAL_DIRECTOR+` (Computes percentage, `batch_rank`, `institute_rank`, `is_passed`, sets `RESULTS_PUBLISHED`, triggers result notifications).
- `createAssignmentAction` / `submitAssignmentAction` / `gradeAssignmentAction`

### 3.5 Finance, Fees & Receipts
- `createFeeStructureAction` — `ACCOUNTANT+` / `INSTITUTE_ADMIN+`
- `requestFeeDiscountAction(feeAccountId, input)` — `ADMISSION_STAFF+` / `ACCOUNTANT+`
- `reviewFeeDiscountAction(discountId, decision)` — `BRANCH_MANAGER+` (within branch cap) / `PRINCIPAL_DIRECTOR+` / `INSTITUTE_ADMIN+` (Enforces separation of duties: requester != approver).
- `recordFeePaymentAction(input)` — `ACCOUNTANT+` (or `ADMISSION_STAFF` for registration fee). Transactional: inserts `payment_transactions`, allocates across oldest unpaid `fee_installments` via `payment_installment_allocations`, updates `student_fee_accounts.paid_amount` & `balance_amount`, generates atomic `fee_receipts.receipt_number`.
- `createOnlinePaymentOrderAction(feeAccountId, installmentIds[])` — `STUDENT` (self) / `PARENT` (ward). Computes payable amount strictly on the server, creates `INITIATED` `payment_transactions` row + gateway order ID.
- `voidOrRefundPaymentAction(transactionId, type, reason)` — `INSTITUTE_ADMIN+` / `SUPER_ADMIN` / `PRINCIPAL_DIRECTOR` (Enforces approval & appends compensating `REVERSAL`/`REFUND` ledger row).
- `GET /api/v1/finance/receipts/[receiptId]/pdf` — Streams generated PDF receipt after RBAC & ownership check.

### 3.6 CMS, Reports & System
- `upsertAnnouncementAction`, `upsertAchievementAction`, `upsertEventAction`, `upsertGalleryItemAction` — Triggers `revalidateTag(...)` for instant public site refresh.
- `GET /api/v1/reports/export?type=attendance|finance|admissions|results&format=csv` — Streaming CSV export with strict server RBAC, branch filter, and audit log entry.

---

## 4. Webhooks & Scheduled Cron Routes

| Endpoint | Security Mechanism | Trigger / Schedule | Behavior |
| :--- | :--- | :--- | :--- |
| `POST /api/webhooks/razorpay` | HMAC-SHA256 (`X-Razorpay-Signature`) | Payment gateway event | Idempotently marks online `payment_transactions` `SUCCESS`, allocates installments, issues receipt |
| `GET /api/cron/absent-alerts` | `Authorization: Bearer ${CRON_SECRET}` | Daily 11:30 AM & 05:30 PM IST | Sends SMS/WhatsApp/In-App absent alerts for unnotified `ABSENT` records |
| `GET /api/cron/fee-reminders` | `Authorization: Bearer ${CRON_SECRET}` | Daily 09:00 AM IST | Marks past-due installments `OVERDUE` and dispatches due reminders |
| `GET /api/cron/attendance-lock` | `Authorization: Bearer ${CRON_SECRET}` | Daily 01:00 AM IST | Locks `attendance_sessions` older than configured edit window (e.g., 48h) |

---

## 5. Error Handling & Observability Standards

- Never leak stack traces, Prisma schema names, or SQL constraints to API responses.
- Map Prisma errors centrally (`P2002` -> `409 CONFLICT`, `P2025` -> `404 NOT_FOUND`).
- Log structured JSON errors with `requestId`, `userId`, `route`, `errorCode` to Sentry / Vercel Logs while keeping PII masked.
