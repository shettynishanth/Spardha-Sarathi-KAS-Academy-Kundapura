# User Roles & Permission Architecture

> **Principle:** Principle of Least Privilege (PoLP) enforced exclusively on the server side (`Server Actions`, `Route Handlers`, `Server Components`, and `Storage Policies`). Frontend navigation/UI hiding is strictly a UX convenience, never a security boundary.

---

## 1. Canonical Roles & Scoping Model

Every authenticated user receives one or more rows in `user_role_assignments`, combining a `role` with an optional `branch_id`:

| Role Code | Display Title | Scope Boundary | Primary Interface |
| :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` | Super Administrator | Institute-wide (All branches + System config) | Internal ERP |
| `INSTITUTE_ADMIN` | Institute Administrator | Institute-wide (Operational & CMS across branches) | Internal ERP |
| `PRINCIPAL_DIRECTOR` | Principal / Academic Director | Institute-wide (Academic, Faculty, Approvals, Reports) | Internal ERP |
| `BRANCH_MANAGER` | Branch Manager | Assigned `branch_id` only | Internal ERP |
| `ACCOUNTANT` | Finance & Accounts Officer | Assigned `branch_id` (or HQ multi-branch if explicitly assigned) | Internal ERP |
| `ADMISSION_STAFF` | Admission & Front-Desk Counselor | Assigned `branch_id` only | Internal ERP |
| `FACULTY` | Teaching Faculty / Mentor | Assigned `batches` & `subjects` within `branch_id` | Faculty Portal |
| `STUDENT` | Enrolled Student | Self (`student.user_id = current_user.id`) | Student Portal |
| `PARENT` | Parent / Guardian | Linked wards via `student_parents` (`is_active`) | Parent Portal |

---

## 2. Granular Permission Matrix

**Legend:**
- **V** = View / Read
- **C** = Create
- **E** = Edit / Update
- **A** = Approve / Finalize / Publish / Lock
- **D** = Soft-Delete / Archive / Void (Hard deletion is prohibited for operational records)
- **Self** = Only own profile/records
- **Ward** = Only linked student(s)
- **Assigned** = Only assigned batches/subjects/branches
- **—** = Denied (HTTP `403 Forbidden`)

### 2.1 System, Branch & User Access Administration

| Resource / Action | Super Admin | Institute Admin | Principal / Director | Branch Manager | Accountant | Admission Staff | Faculty | Student | Parent |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Branches (Create/Configure) | V, C, E, A, D | V, E | V | V (Own) | — | — | — | — | — |
| Roles & Permission Policies | V, C, E, A, D | V | V | — | — | — | — | — | — |
| Staff/Admin User Accounts | V, C, E, A, D | V, C, E, A | V | V, C, E (Branch) | — | — | V (Self) | — | — |
| Student/Parent Portal Accounts | V, C, E, A, D | V, C, E, A | V | V, C, E (Branch) | — | V, C | — | V (Self) | V (Self) |
| Audit Logs & Security Trails | V | V (Ops) | V (Academic) | V (Branch) | — | — | — | — | — |

### 2.2 Public Website & CMS Management

| Resource / Action | Super Admin | Institute Admin | Principal / Director | Branch Manager | Accountant | Admission Staff | Faculty | Student | Parent |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| CMS Announcements & News | V, C, E, A, D | V, C, E, A, D | V, C, E, A | V, C (Branch draft) | — | — | — | V (Pub) | V (Pub) |
| Courses & Syllabus (Public) | V, C, E, A, D | V, C, E, A, D | V, C, E, A | V | — | V (Pub) | V (Pub) | V (Pub) | V (Pub) |
| Toppers & Achievements | V, C, E, A, D | V, C, E, A, D | V, C, E, A | V, C (Draft) | — | — | — | V (Pub) | V (Pub) |
| Events & Photo Gallery | V, C, E, A, D | V, C, E, A, D | V, A | V, C, E (Branch) | — | — | — | V (Pub) | V (Pub) |
| Public Website Contact/Enquiry Leads | V, C, E, D | V, C, E, D | V | V, E (Branch) | — | V, C, E (Branch) | — | — | — |

### 2.3 Admissions & Student Management

| Resource / Action | Super Admin | Institute Admin | Principal / Director | Branch Manager | Accountant | Admission Staff | Faculty | Student | Parent |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Enquiries & Counseling Follow-ups | V, C, E, D | V, C, E, D | V | V, C, E, D | — | V, C, E | — | — | — |
| Student Profile & Admission | V, C, E, A, D | V, C, E, A, D | V, A | V, C, E, A | V (Billing fields) | V, C, E | V (Assigned) | V (Self) | V (Ward) |
| Student KYC Documents | V, C, E, A, D | V, C, E, A, D | V | V, C, E, A | — | V, C | — | V, C (Self) | V (Ward) |
| Enrolment & Batch Assignment | V, C, E, A, D | V, C, E, A, D | V, A | V, C, E, A | V | V, C | V (Roster) | V (Self) | V (Ward) |
| Batch Transfers & Withdrawals | V, C, E, A | V, C, E, A | V, A | V, C, A | V | V, C (Req) | — | — | — |

### 2.4 Academics, Timetable & Staff Management

| Resource / Action | Super Admin | Institute Admin | Principal / Director | Branch Manager | Accountant | Admission Staff | Faculty | Student | Parent |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Courses, Subjects & Syllabus | V, C, E, A, D | V, C, E, A, D | V, C, E, A | V | — | V | V, E (Topic progress) | V (Enrolled) | V (Ward) |
| Batches & Classrooms | V, C, E, A, D | V, C, E, A, D | V, A | V, C, E, A | — | V | V (Assigned) | V (Enrolled) | V (Ward) |
| Timetable Slots & Class Sessions | V, C, E, A, D | V, C, E, A, D | V, A | V, C, E, A | — | V | V (Assigned) | V (Enrolled) | V (Ward) |
| Faculty Profiles & Allocations | V, C, E, A, D | V, C, E, A, D | V, C, E, A | V, E (Branch) | — | V (Basic) | V, E (Bio Self) | V (Public) | V (Public) |
| Staff Attendance | V, C, E, A, D | V, C, E, A | V | V, C, E, A | — | — | V (Self) | — | — |
| Staff Leave Requests | V, C, E, A, D | V, C, E, A | V, A | V, A (Branch) | — | — | V, C (Self) | — | — |

### 2.5 Student Attendance & Leave

| Resource / Action | Super Admin | Institute Admin | Principal / Director | Branch Manager | Accountant | Admission Staff | Faculty | Student | Parent |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Mark Daily/Subject Attendance | V, C, E, A | V, C, E, A | V | V, C, E, A | — | — | V, C, E (Assigned, pre-lock) | — | — |
| View Student Attendance | V | V | V | V (Branch) | — | V (Summary) | V (Assigned) | V (Self) | V (Ward) |
| Request Attendance Correction | V, C | V, C | V, C | V, C | — | — | V, C (Assigned) | — | — |
| Approve Attendance Correction | V, A | V, A | V, A | V, A (Branch) | — | — | — | — | — |
| Student Leave Requests | V, C, E, A | V, C, E, A | V, A | V, A (Branch) | — | — | V, A (Batch Mentor) | V, C (Self) | V, C (Ward) |

### 2.6 Examinations, Assignments & Results

| Resource / Action | Super Admin | Institute Admin | Principal / Director | Branch Manager | Accountant | Admission Staff | Faculty | Student | Parent |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Exam Definitions & Schedules | V, C, E, A, D | V, C, E, A, D | V, C, E, A | V, C, E (Branch) | — | V | V, C, E (Assigned) | V (Enrolled) | V (Ward) |
| Marks Entry & Evaluation | V, C, E | V, C, E | V | V, C, E | — | — | V, C, E (Assigned, pre-publish) | — | — |
| Publish Official Exam Results | V, A | V, A | V, A | V, A (Branch) | — | — | — | V (Published) | V (Published) |
| Assignments & Submissions | V, C, E, D | V, C, E, D | V | V | — | — | V, C, E, A (Assigned) | V, C (Submit Self) | V (Ward) |

### 2.7 Finance, Fees & Reports

| Resource / Action | Super Admin | Institute Admin | Principal / Director | Branch Manager | Accountant | Admission Staff | Faculty | Student | Parent |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Fee Structures & Plans | V, C, E, A, D | V, C, E, A, D | V, A | V | V, C, E | V | — | — | — |
| Student Fee Accounts & Installments | V, C, E, A | V, C, E, A | V | V | V, C, E | V (During Admission) | — | V (Self) | V (Ward) |
| Collect Fee Payment & Issue Receipt | V, C | V, C | — | V (View) | V, C | V, C (Initial Reg only, configurable) | — | V (Online self) | V (Online ward) |
| Fee Discounts / Waivers (Request) | V, C | V, C | V, C | V, C | V, C | V, C | — | — | — |
| Fee Discounts / Waivers (Approve) | V, A | V, A | V, A | V, A (Up to cap) | — | — | — | — | — |
| Void / Reverse / Refund Payment | V, C, A | V, C, A | V, A | V (Req) | V, C (Req) | — | — | — | — |
| Financial Reports & Ledgers | V | V | V | V (Branch) | V (Branch) | — | — | — | — |
| Academic & Attendance Reports | V | V | V | V (Branch) | — | V (Admissions) | V (Assigned) | V (Self) | V (Ward) |

---

## 3. Sensitive Policy Rules & Guardrails

1. **Separation of Duties in Finance:** The person who requests a fee waiver or payment reversal (`created_by`) **cannot** be the approver (`approved_by`) for the same record (except `SUPER_ADMIN` emergency override logged with mandatory reason).
2. **Post-Publication Exam Lock:** Once an exam's status transitions to `RESULTS_PUBLISHED`, faculty cannot silently alter marks; edits require unlocking or a logged moderation entry by `PRINCIPAL_DIRECTOR` or `INSTITUTE_ADMIN`.
3. **Parent-Student Binding:** A `PARENT` user can only view ward data where `student_parents.student_id` matches and the student's `academic_status` is active/completed (not deleted).
4. **Cross-Branch Isolation:** `BRANCH_MANAGER`, `ACCOUNTANT`, `ADMISSION_STAFF`, and `FACULTY` queries automatically inject `WHERE branch_id IN (user.assignedBranchIds)` in the server repository/service layer.
