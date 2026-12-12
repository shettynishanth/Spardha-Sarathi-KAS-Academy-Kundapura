# UI/UX Design Guidelines & Dual Design System

> **Mandate:** Two purposeful, distinct visual experiences sharing one unified Tailwind + shadcn/ui token architecture—**avoiding generic AI SaaS/landing-page templates**.
> 1. **Public Institutional Website:** Authoritative, editorial, trust-first university/academy aesthetic inspired by `https://nitte.edu.in/nmamit/`.
> 2. **Internal ERP & Portals:** Clean, high-density, keyboard-friendly SaaS workspace engineered for rapid daily operations.

---

## 1. Brand Color System

| Token Role | Hex | Usage |
| :--- | :--- | :--- |
| **Deep Navy (Primary Brand)** | `#0B1F3A` | Institutional headers, dark hero overlays, footers, primary ERP sidebar rail |
| **Midnight Navy** | `#071529` | Deep contrast sections, top utility strip, active nav states |
| **Royal Blue (Interactive Primary)** | `#1D4ED8` / `#1E40AF` | Primary buttons, active links, tabs, ERP primary actions, focus rings |
| **Soft Royal Tint** | `#EFF6FF` | Selected rows, active sidebar pill, subtle info banners |
| **Saffron Orange (CTA / Accent)** | `#EA580C` / `#F97316` | High-priority "Apply / Enquire Now" CTAs, live exam alert badges, overdue flags |
| **Academic Gold (Prestige Accent)** | `#D97706` / `#EAB308` | Topper rank badges (AIR / State Rank), Hall of Fame highlights, accreditation seals |
| **Pure White & Warm Off-White** | `#FFFFFF` / `#F8FAFC` | Public editorial alternating section backgrounds & ERP card surfaces |
| **Slate Border & Muted Text** | `#E2E8F0` / `#475569` | Clean 1px structural dividers, table hairlines, secondary metadata |
| **Semantic Status** | `#16A34A` / `#D97706` / `#DC2626` | Present/Paid (Green), Pending/Partial/Late (Amber), Absent/Overdue/Void (Red) |

**Contrast Rule:** All body text and interactive labels must meet **WCAG 2.1 AA** (`>= 4.5:1` normal text, `>= 3:1` large text/UI controls). Never place orange or gold text directly on white without darkening to `#C2410C` / `#B45309`.

---

## 2. Typography System

- **Display / Editorial Headings (Public Website):** `Plus Jakarta Sans` or `Outfit` paired with optional `Source Serif 4` accents for institutional quotes/Director's message. Tight tracking (`-0.02em`), crisp hierarchy (`48px` hero H1 on desktop -> `32px` mobile).
- **UI & Body Font (Public + ERP):** `Inter` for body copy, forms, tables, and ERP controls.
- **Tabular Numerals (Mandatory in ERP/Finance/Results):** Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) on all fee amounts (`₹1,25,000.00`), attendance percentages (`84.6%`), admission numbers, ranks, and timetable hours so columns align vertically.

---

## 3. Experience 1: Public Institutional Website (`(public)/*`)

### Design Inspiration Mapping (from `nitte.edu.in/nmamit/` adapted for Competitive Exam Coaching)

| Reference Structural Pattern | Competitive Exam Coaching Adaptation |
| :--- | :--- |
| **Transparent-to-Sticky Minimal Header** | Transparent header over the hero (white crest/wordmark left; `Admissions 2026-27` Saffron pill, `Portal Login`, circular search modal trigger, and mega-menu toggle right) transitioning on scroll to a solid white sticky bar with subtle shadow. |
| **3-Column Click-Triggered Full-Screen Mega Menu** | Desktop opens a crisp translucent white full-screen overlay (`rgba(255,255,255,0.97)`) with top utility links (`Admissions`, `Results`, `Student/Parent Login`, `Staff ERP Login`), **Col 1** main categories (`About`, `Courses`, `Faculty`, `Admissions`, `Results`, `Happenings`), **Col 2** nested exam/track links on selection, and **Col 3** campus/topper feature card with social links. Tablet/mobile uses a slide-out accordion drawer. |
| **Full-Width Hero Carousel + Quick Syllabus/Batch Link** | High-contrast navy-overlaid hero banner carousel highlighting latest UPSC/PSC selections and upcoming batch intakes, anchored below by a centered bold Royal Blue quick link (e.g., *UPSC & State PSC 2026-27 Integrated Batch Schedule & Brochure*). |
| **Floating Split Announcements Bar** | Elevated white rounded card below the hero split into a tinted left block (`Click here to view all ANNOUNCEMENTS`) and a right-side prev/next ticker for live Exam Notifications, Admit Card alerts, and Admission Circulars. |
| **2×2 Pill-Tabbed Programs Directory** | Left side features exam-vertical pill buttons (`UPSC CSE`, `State PSC`, `SSC & Railways`, `Banking & Defence`) separated by a vertical divider from a clean bulleted course & batch list on the right (stacking into full-width vertical pills on mobile). |
| **Featured Story + Secondary News/Achievements Carousel** | Oversized muted uppercase section watermark (`LATEST AT THE ACADEMY`) above a 2-column featured story, followed by a horizontal card carousel combining campus seminars and student competition/exam milestones. |
| **Video Tour & Institutional Recognition Strip** | Left column: rounded campus/orientation video carousel; right column: clean line-art recognition/milestone badges (e.g., *15+ Years Excellence*, *All-India Test Series*, *ISO Quality Mentorship*). |
| **Elevated Results & Outcomes Card** | Centered `SELECTIONS & IMPACT` heading over an elevated white rounded card featuring bold Navy/Royal Blue numeric KPIs (`1,200+ Selections`, `48 Top-100 Ranks`, `40,000+ Test Takers`). |
| **3-Card Staggered Institutional Pillars** | Three tall rounded vertical photo cards with the center card elevated higher and Saffron/Gold bottom accent bars (*Classroom Mentorship*, *Mains Answer Evaluation*, *24×7 Library & Reading Hall*). |
| **Circular-Portrait Toppers Testimonials Carousel** | Warm off-white background with white rounded cards, circular grayscale-to-color topper portraits overlapping the top card edge, rank/service allotted, and outlined Academic Gold `READ STORY` pill buttons. |
| **Faculty Spotlight & Gallery Preview (Added Beyond Reference)** | Unlike the reference homepage (which places Faculty and Gallery only inside the mega-menu), our homepage adds a compact **Distinguished Faculty Spotlight** and **Campus Gallery Preview** linking to `/faculty` and `/gallery`. |
| **Admissions Callout Banner & Deep Navy Footer** | Neutral-light horizontal banner with aspirant portrait and high-contrast Saffron `APPLY FOR ADMISSION 2026-27` pill above a 3-column Deep Navy (`#071529`) footer (`About`, `Quick Links`, `Branch Contacts`, `Privacy/DPDP & Grievance`). |

### Anti-Template Guidelines (Public)
- Avoid generic floating SaaS blobs, neon gradients, or 3-card generic icon-box rows everywhere.
- Use crisp 1px borders (`#E2E8F0`), subtle layered elevation, institutional crest/seal motifs, real photography placeholders with aspect-ratio locks, and restrained Framer Motion (`opacity` + `12px` translateY, `0.35s ease-out`, respecting `prefers-reduced-motion`).

---

## 4. Experience 2: Internal ERP & Portals (`(erp)/*`, `(portal)/*`)

### Workspace Layout Architecture
1. **Left Collapsible Rail (`256px` expanded / `72px` icon-only):** Deep Navy (`#0B1F3A`), role-filtered navigation grouped logically (*Overview, Admissions & Students, Academics & Timetable, Attendance, Examinations, Finance, Staff, CMS, Reports, System*).
2. **Sticky Top Utility Bar (`64px`):**
   - Global **Branch Switcher** (HQ roles can pick `All Branches` or specific branch; branch-scoped roles see locked branch badge).
   - Command Search (`Ctrl+K` quick jump to student by Admission No / Phone / Name).
   - Notification Bell (unread drawer) + User Profile menu (Role badge, MFA status, Sign Out).
3. **Dense, Scannable Workspace Canvas (`#F8FAFC`):**
   - Page Header with breadcrumb, concise title, and at most 1–2 primary action buttons.
   - **KPI Summary Strip:** 4 compact cards max per dashboard (`border-slate-200`, clear delta/subtitle).
   - **Standardized DataTable Pattern:** Sticky table header, column sorting, faceted filter pills (Batch, Status, Branch, Date Range), bulk action bar when rows selected, server-side pagination footer (`Showing 1–25 of 412`).
   - **Slide-Over Drawers vs. Modals:** Use right-side `Sheet` drawers for quick inspections (Student Quick-View, Receipt Preview, Attendance Correction Review) and full-page routes for multi-step workflows (New Student Admission, Bulk Marks Entry, Timetable Builder).

---

## 5. Responsive Breakpoints & Mobile Strategy

| Surface | Mobile (`< 768px`) | Tablet (`768px–1024px`) | Desktop (`>= 1024px`) |
| :--- | :--- | :--- | :--- |
| **Public Website** | Hamburger full-screen accordion menu; single-column stacked sections; sticky bottom `Enquire Now` CTA bar | 2-column grids; condensed header | Full Mega Menu; multi-column editorial grids (`max-w-7xl`) |
| **Student / Parent Portal** | Mobile-first cards + bottom navigation tab bar (Home, Attendance, Exams, Fees) | 2-column dashboard cards | Sidebar + clean split views |
| **Faculty Roll-Call** | Touch-optimized large `P / A / L` tap buttons per student row so faculty can mark attendance from a phone/tablet in class | Split roster + summary | Full tabular roll-call |
| **Admin / Finance ERP** | Collapsible drawer menu; horizontal scroll-safe tables with priority columns | Compact sidebar | Full multi-column tables & side-by-side analytics |

---

## 6. Animation & Accessibility Standards

- **Framer Motion Discipline:**
  - Mega menu panels: `150ms` crisp fade + slide.
  - ERP drawers & modals: Radix/shadcn CSS transitions (zero jank).
  - Public scroll reveals: `viewport={{ once: true, amount: 0.15 }}` — never hide critical above-the-fold hero content behind delayed animations.
- **Keyboard & Screen Reader Support:** All mega menus, ERP tables, date pickers, and attendance toggles must support `Tab`, `Enter`, `Space`, and `Escape` via Radix UI primitives.
