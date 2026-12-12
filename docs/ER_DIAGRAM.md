# Entity-Relationship (ER) Diagram

> **Scope:** Complete relational data model covering Identity/RBAC, Multi-Branch Topology, Academics, Enrolment History, Attendance, Examinations, Ledger Finance, Staff, and Public CMS.

---

## 1. Core Platform & Academic ER Diagram

```mermaid
erDiagram
    BRANCHES ||--o{ USER_ROLE_ASSIGNMENTS : scopes
    BRANCHES ||--o{ CLASSROOMS : owns
    BRANCHES ||--o{ BATCHES : hosts
    BRANCHES ||--o{ STUDENTS : registers
    BRANCHES ||--o{ STAFF_PROFILES : employs
    BRANCHES ||--o{ ENQUIRIES : receives

    USERS ||--o{ USER_ROLE_ASSIGNMENTS : holds
    ROLES ||--o{ USER_ROLE_ASSIGNMENTS : defines
    USERS ||--o| STUDENTS : "maps to (1:1)"
    USERS ||--o| PARENTS : "maps to (1:1)"
    USERS ||--o| STAFF_PROFILES : "maps to (1:1)"
    USERS ||--o{ AUDIT_LOGS : performs

    EXAM_CATEGORIES ||--o{ COURSES : groups
    EXAM_CATEGORIES ||--o{ CMS_ACHIEVEMENTS : categorizes
    COURSES ||--o{ COURSE_SUBJECTS : includes
    SUBJECTS ||--o{ COURSE_SUBJECTS : belongs_to
    COURSE_SUBJECTS ||--o{ SYLLABUS_TOPICS : breaks_down
    COURSES ||--o{ BATCHES : instantiated_as
    ACADEMIC_SESSIONS ||--o{ BATCHES : bounds

    BATCHES ||--o{ BATCH_SUBJECT_ALLOCATIONS : assigns
    SUBJECTS ||--o{ BATCH_SUBJECT_ALLOCATIONS : taught_in
    STAFF_PROFILES ||--o{ BATCH_SUBJECT_ALLOCATIONS : teaches

    BATCHES ||--o{ TIMETABLE_SLOTS : schedules
    CLASSROOMS ||--o{ TIMETABLE_SLOTS : hosts
    TIMETABLE_SLOTS ||--o{ CLASS_SESSIONS : materializes

    STUDENTS ||--o{ STUDENT_PARENTS : linked_to
    PARENTS ||--o{ STUDENT_PARENTS : guardian_of
    STUDENTS ||--o{ STUDENT_DOCUMENTS : uploads
    STUDENTS ||--o{ STUDENT_ENROLLMENTS : has_history
    BATCHES ||--o{ STUDENT_ENROLLMENTS : contains
    STUDENT_ENROLLMENTS ||--o{ BATCH_TRANSFER_LOGS : tracks

    BRANCHES {
        uuid id PK
        string code UK
        string name
        string city
        boolean is_headquarters
        boolean is_active
    }

    USERS {
        uuid id PK
        uuid auth_user_id UK
        string email UK
        string phone UK
        string full_name
        string status
    }

    ROLES {
        uuid id PK
        string code UK
        string name
        int hierarchy_level
    }

    USER_ROLE_ASSIGNMENTS {
        uuid id PK
        uuid user_id FK
        uuid role_id FK
        uuid branch_id FK
        boolean is_active
    }

    STUDENTS {
        uuid id PK
        uuid user_id FK
        uuid branch_id FK
        string admission_number UK
        string academic_status
        date admission_date
    }

    STUDENT_ENROLLMENTS {
        uuid id PK
        uuid branch_id FK
        uuid student_id FK
        uuid course_id FK
        uuid batch_id FK
        string enrollment_number UK
        date effective_from
        date effective_to
        boolean is_current
        string status
    }
```

---

## 2. Attendance, Examination & Financial Ledger ER Diagram

```mermaid
erDiagram
    BATCHES ||--o{ ATTENDANCE_SESSIONS : conducts
    CLASS_SESSIONS ||--o| ATTENDANCE_SESSIONS : links
    ATTENDANCE_SESSIONS ||--o{ ATTENDANCE_RECORDS : records
    STUDENTS ||--o{ ATTENDANCE_RECORDS : has
    ATTENDANCE_RECORDS ||--o{ ATTENDANCE_CORRECTIONS : corrected_by
    STUDENTS ||--o{ STUDENT_LEAVE_REQUESTS : requests

    STAFF_PROFILES ||--o{ STAFF_ATTENDANCE : logs
    STAFF_PROFILES ||--o{ STAFF_LEAVE_REQUESTS : applies

    COURSES ||--o{ EXAMS : defines
    EXAMS ||--o{ EXAM_BATCHES : assigned_to
    BATCHES ||--o{ EXAM_BATCHES : takes
    EXAMS ||--o{ EXAM_RESULTS : produces
    STUDENTS ||--o{ EXAM_RESULTS : scores

    BATCHES ||--o{ ASSIGNMENTS : assigns
    ASSIGNMENTS ||--o{ ASSIGNMENT_SUBMISSIONS : receives
    STUDENTS ||--o{ ASSIGNMENT_SUBMISSIONS : submits

    COURSES ||--o{ FEE_STRUCTURES : prices
    STUDENT_ENROLLMENTS ||--|| STUDENT_FEE_ACCOUNTS : billed_under
    FEE_STRUCTURES ||--o{ STUDENT_FEE_ACCOUNTS : templates
    STUDENT_FEE_ACCOUNTS ||--o{ FEE_INSTALLMENTS : splits_into
    STUDENT_FEE_ACCOUNTS ||--o{ FEE_DISCOUNTS : reduced_by
    STUDENT_FEE_ACCOUNTS ||--o{ PAYMENT_TRANSACTIONS : settles_via
    PAYMENT_TRANSACTIONS ||--o{ PAYMENT_INSTALLMENT_ALLOCATIONS : allocates
    FEE_INSTALLMENTS ||--o{ PAYMENT_INSTALLMENT_ALLOCATIONS : settled_by
    PAYMENT_TRANSACTIONS ||--o| PAYMENT_TRANSACTIONS : reverses
    PAYMENT_TRANSACTIONS ||--o| FEE_RECEIPTS : issues

    ATTENDANCE_SESSIONS {
        uuid id PK
        uuid branch_id FK
        uuid batch_id FK
        uuid class_session_id FK
        string attendance_type
        date session_date
        boolean is_locked
    }

    ATTENDANCE_RECORDS {
        uuid id PK
        uuid attendance_session_id FK
        uuid student_id FK
        string status
        timestamp parent_notified_at
    }

    ATTENDANCE_CORRECTIONS {
        uuid id PK
        uuid attendance_record_id FK
        string previous_status
        string requested_status
        string approval_status
        uuid reviewed_by FK
    }

    STUDENT_FEE_ACCOUNTS {
        uuid id PK
        uuid branch_id FK
        uuid student_id FK
        uuid enrollment_id FK
        decimal gross_amount
        decimal discount_amount
        decimal net_payable_amount
        decimal paid_amount
        decimal balance_amount
        string status
    }

    PAYMENT_TRANSACTIONS {
        uuid id PK
        uuid branch_id FK
        uuid fee_account_id FK
        string transaction_type
        uuid parent_transaction_id FK
        decimal amount
        string payment_mode
        string status
        timestamp paid_at
    }

    FEE_RECEIPTS {
        uuid id PK
        uuid payment_transaction_id FK
        string receipt_number UK
        timestamp issued_at
        boolean is_cancelled
    }
```

---

## 3. Public CMS & Notification Entities

```mermaid
erDiagram
    BRANCHES ||--o{ CMS_ANNOUNCEMENTS : scopes
    BRANCHES ||--o{ CMS_EVENTS : hosts
    CMS_EVENTS ||--o{ CMS_EVENT_REGISTRATIONS : receives
    BRANCHES ||--o{ CMS_GALLERY_ITEMS : showcases
    EXAM_CATEGORIES ||--o{ CMS_ACHIEVEMENTS : classifies
    USERS ||--o{ NOTIFICATION_LOGS : receives

    CMS_ANNOUNCEMENTS {
        uuid id PK
        uuid branch_id FK
        string title
        string slug UK
        string category
        string status
        timestamp publish_at
    }

    CMS_ACHIEVEMENTS {
        uuid id PK
        uuid exam_category_id FK
        string student_name
        int exam_year
        string rank_or_result
        boolean is_featured
        string status
    }

    NOTIFICATION_LOGS {
        uuid id PK
        uuid branch_id FK
        uuid recipient_user_id FK
        string channel
        string event_type
        string status
        timestamp sent_at
    }
```
