export type ExamVertical =
  | "UPSC CSE"
  | "State PSC"
  | "SSC & Railways"
  | "Banking & Insurance"
  | "Defence";

export interface CourseItem {
  slug: string;
  code: string;
  title: string;
  vertical: ExamVertical;
  mode: "Offline" | "Online" | "Hybrid";
  duration: string;
  nextBatchDate: string;
  batchTiming: string;
  branchAvailability: string[];
  feeDisplay: string;
  eligibility: string;
  summary: string;
  highlights: string[];
  syllabusModules: {
    moduleTitle: string;
    hours: number;
    topics: string[];
  }[];
  featured?: boolean;
}

export interface FacultyMember {
  id: string;
  name: string;
  designation: string;
  department: string;
  subjects: string[];
  qualifications: string;
  experienceYears: number;
  bio: string;
  featuredOnHome?: boolean;
}

export interface AchievementItem {
  id: string;
  aspirantName: string;
  examName: string;
  examYear: number;
  rankOrResult: string;
  serviceOrPost: string;
  programme: string;
  quote: string;
  isIllustrativeSample: boolean;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  category: "Exam Alert" | "Admissions" | "Academic Notice" | "Test Series";
  date: string;
  summary: string;
  slug: string;
  isPinned?: boolean;
  fullContent: string[];
}

export interface EventItem {
  id: string;
  title: string;
  date: string;
  time: string;
  venue: string;
  mode: "In-Campus" | "Live Online" | "Hybrid";
  category: "Topper Seminar" | "Scholarship Test" | "Orientation" | "Workshop";
  description: string;
}

export interface GalleryItem {
  id: string;
  title: string;
  album: "Campus & Lecture Halls" | "Library & Reading Room" | "Seminars & Mentorship" | "Felicitation";
  caption: string;
  imageSrc: string;
}

export const EXAM_VERTICALS: {
  vertical: ExamVertical;
  subtitle: string;
  tracks: { title: string; slug: string; duration: string }[];
}[] = [
  {
    vertical: "UPSC CSE",
    subtitle: "Prelims, Mains, Optional & Personality Test",
    tracks: [
      {
        title: "GS Prelims-cum-Mains Integrated (12 Months)",
        slug: "upsc-cse-gs-prelims-cum-mains-integrated",
        duration: "12 Months",
      },
      {
        title: "CSAT & Prelims Test Series Intensive",
        slug: "upsc-prelims-csat-test-series",
        duration: "4 Months",
      },
      {
        title: "Mains Answer Writing & Ethics Mentorship",
        slug: "upsc-mains-answer-writing-mentorship",
        duration: "5 Months",
      },
    ],
  },
  {
    vertical: "State PSC",
    subtitle: "KAS / UPPSC / MPSC / State Civil Services",
    tracks: [
      {
        title: "State PSC Integrated Foundation Batch",
        slug: "state-psc-integrated-foundation",
        duration: "10 Months",
      },
      {
        title: "State-Specific History, Polity & Economy Module",
        slug: "state-psc-integrated-foundation",
        duration: "3 Months",
      },
    ],
  },
  {
    vertical: "SSC & Railways",
    subtitle: "SSC CGL, CHSL, CPO & RRB NTPC / ALP",
    tracks: [
      {
        title: "SSC CGL & CHSL Tier I + II Comprehensive",
        slug: "ssc-cgl-chsl-comprehensive-batch",
        duration: "6 Months",
      },
      {
        title: "Railway RRB NTPC & Technical Foundation",
        slug: "ssc-cgl-chsl-comprehensive-batch",
        duration: "5 Months",
      },
    ],
  },
  {
    vertical: "Banking & Insurance",
    subtitle: "IBPS PO/Clerk, SBI PO & RBI Assistant",
    tracks: [
      {
        title: "Banking IBPS / SBI PO & Clerk Integrated",
        slug: "banking-ibps-sbi-po-clerk-batch",
        duration: "5 Months",
      },
    ],
  },
  {
    vertical: "Defence",
    subtitle: "CDS, NDA, AFCAT Written + SSB Orientation",
    tracks: [
      {
        title: "Defence CDS / NDA / AFCAT Officer Batch",
        slug: "defence-cds-nda-foundation",
        duration: "6 Months",
      },
    ],
  },
];

export const COURSES: CourseItem[] = [
  {
    slug: "upsc-cse-gs-prelims-cum-mains-integrated",
    code: "UPSC-GS-2027",
    title: "UPSC CSE GS Prelims-cum-Mains Integrated",
    vertical: "UPSC CSE",
    mode: "Hybrid",
    duration: "12 Months",
    nextBatchDate: "15 December 2026",
    batchTiming: "Morning (8:00 AM – 11:30 AM) / Evening (5:30 PM – 8:30 PM)",
    branchAvailability: ["Bengaluru HQ", "New Delhi", "Hyderabad", "Live Online"],
    feeDisplay: "₹1,15,000 (Installments Available)",
    eligibility: "Graduates & Final-Year Undergraduates",
    summary:
      "End-to-end General Studies (GS I–IV), CSAT, Essay, and Current Affairs preparation backed by daily MCQ drills, weekly Mains answer evaluation, and 1-on-1 faculty mentorship.",
    highlights: [
      "950+ hours of structured classroom & live-hybrid instruction",
      "Daily Prelims practice sheets + 40 full-length Prelims & Mains mock tests",
      "48-hour turnaround on evaluated Mains answer scripts",
      "Printed module booklets & monthly current affairs compendiums",
    ],
    syllabusModules: [
      {
        moduleTitle: "GS Paper I – History, Heritage & Geography",
        hours: 220,
        topics: [
          "Ancient, Medieval & Modern Indian History",
          "Indian Art, Architecture & Freedom Struggle",
          "Physical, Indian & Economic Geography",
          "Indian Society & Social Empowerment",
        ],
      },
      {
        moduleTitle: "GS Paper II – Polity, Governance & International Relations",
        hours: 210,
        topics: [
          "Constitutional Framework & Parliament",
          "Federalism, Judiciary & Constitutional Bodies",
          "Public Policy, Welfare Schemes & Governance",
          "India & Neighbours, Bilateral & Global Groupings",
        ],
      },
      {
        moduleTitle: "GS Paper III – Economy, Science, Environment & Security",
        hours: 230,
        topics: [
          "Macroeconomics, Budgeting & Inclusive Growth",
          "Agriculture, Infrastructure & Supply Chains",
          "Biodiversity, Climate Policy & Disaster Management",
          "Internal Security, Cyber & Border Challenges",
        ],
      },
      {
        moduleTitle: "GS Paper IV, Essay & CSAT",
        hours: 180,
        topics: [
          "Ethics, Integrity & Case Studies",
          "Philosophical & Policy Essay Workshops",
          "CSAT Comprehension, Numeracy & Logical Reasoning",
        ],
      },
    ],
    featured: true,
  },
  {
    slug: "state-psc-integrated-foundation",
    code: "PSC-FND-2027",
    title: "State PSC (KAS / PCS) Integrated Foundation",
    vertical: "State PSC",
    mode: "Offline",
    duration: "10 Months",
    nextBatchDate: "05 January 2027",
    batchTiming: "Morning (8:30 AM – 11:30 AM)",
    branchAvailability: ["Bengaluru HQ", "Hyderabad"],
    feeDisplay: "₹68,000 (Installments Available)",
    eligibility: "Graduates in Any Discipline",
    summary:
      "Dedicated State Civil Services coaching integrating NCERT/core GS fundamentals with in-depth State History, State Economy, Administrative Reforms, and bilingual writing practice.",
    highlights: [
      "Complete coverage of State Gazetteers, Budgets & Economic Surveys",
      "28 Prelims & Mains test series papers aligned to latest PSC pattern",
      "Small cohort size (max 45) for personalized answer feedback",
    ],
    syllabusModules: [
      {
        moduleTitle: "Core General Studies & Constitutional Law",
        hours: 260,
        topics: [
          "Indian Polity & Local Self-Government",
          "Modern History & National Movement",
          "Indian Economy & Fiscal Policy",
        ],
      },
      {
        moduleTitle: "State-Specific Studies & Administrative Aptitude",
        hours: 190,
        topics: [
          "Regional History, Culture & Literature",
          "State Geography, Irrigation & Resources",
          "State Budget, Schemes & Governance Case Studies",
        ],
      },
    ],
    featured: true,
  },
  {
    slug: "ssc-cgl-chsl-comprehensive-batch",
    code: "SSC-CGL-2027",
    title: "SSC CGL & CHSL Tier I + II Comprehensive",
    vertical: "SSC & Railways",
    mode: "Hybrid",
    duration: "6 Months",
    nextBatchDate: "12 December 2026",
    batchTiming: "Afternoon (2:00 PM – 5:00 PM) / Weekend",
    branchAvailability: ["Bengaluru HQ", "New Delhi", "Hyderabad", "Live Online"],
    feeDisplay: "₹28,500",
    eligibility: "10+2 (CHSL) / Graduates (CGL)",
    summary:
      "High-velocity Quantitative Aptitude, Advanced Maths, General Intelligence, English Grammar/Comprehension, Computer Proficiency, and Static + Current GK for Tier I and Tier II.",
    highlights: [
      "Concept-to-speed transition with Vedic & shortcut calculation labs",
      "60 Computer-Based Test (CBT) simulations with percentile analytics",
      "Dedicated Tier-II Computer Knowledge & Typing readiness guidance",
    ],
    syllabusModules: [
      {
        moduleTitle: "Quantitative Aptitude & Advanced Mathematics",
        hours: 140,
        topics: [
          "Arithmetic (Percentages, Ratio, Profit & Loss, Time & Work)",
          "Trigonometry, Geometry, Mensuration & Algebra",
          "Statistics & Probability for Tier II",
        ],
      },
      {
        moduleTitle: "Reasoning, English & General Awareness",
        hours: 160,
        topics: [
          "Verbal & Non-Verbal Analytical Reasoning",
          "Error Spotting, Cloze Tests & Reading Comprehension",
          "NCERT Science, Polity, History & Current Affairs",
        ],
      },
    ],
    featured: true,
  },
  {
    slug: "banking-ibps-sbi-po-clerk-batch",
    code: "BNK-PO-2027",
    title: "Banking (IBPS / SBI PO & Clerk) Mastery",
    vertical: "Banking & Insurance",
    mode: "Offline",
    duration: "5 Months",
    nextBatchDate: "20 December 2026",
    batchTiming: "Morning (10:00 AM – 1:00 PM)",
    branchAvailability: ["Bengaluru HQ", "Hyderabad"],
    feeDisplay: "₹24,000",
    eligibility: "Graduates",
    summary:
      "Precision training for IBPS PO/Clerk, SBI PO, and RRB Officer exams with intense focus on Data Interpretation, Seating Arrangement/Puzzles, Banking Awareness, and Descriptive Letters.",
    highlights: [
      "Daily 45-minute sectional speed drills",
      "Weekly Banking & Financial Awareness briefings",
      "Mock interview & Group Discussion training for PO qualifiers",
    ],
    syllabusModules: [
      {
        moduleTitle: "Data Interpretation & Quantitative Speed",
        hours: 110,
        topics: ["Caselet DI & Missing Graphs", "Approximation & Quadratic Equations", "Arithmetic Word Problems"],
      },
      {
        moduleTitle: "Logical Puzzles, English & Banking Awareness",
        hours: 130,
        topics: ["Multi-variable Puzzles & Syllogisms", "RBI Policy, Basel Norms & Financial Markets", "Descriptive Essay & Letter Writing"],
      },
    ],
    featured: true,
  },
  {
    slug: "upsc-prelims-csat-test-series",
    code: "UPSC-PTS-2027",
    title: "UPSC Prelims & CSAT Test Series Intensive",
    vertical: "UPSC CSE",
    mode: "Hybrid",
    duration: "4 Months",
    nextBatchDate: "10 January 2027",
    batchTiming: "Sundays (9:30 AM – 4:00 PM) + Midweek Doubt Clinic",
    branchAvailability: ["Bengaluru HQ", "New Delhi", "Hyderabad", "Live Online"],
    feeDisplay: "₹14,500",
    eligibility: "UPSC 2027 Aspirants",
    summary:
      "35 structured tests (Sectional NCERT, Standard Reference, CSAT, and All-India Simulators) with elimination-logic review sessions and performance tracking.",
    highlights: [
      "25 GS + 10 CSAT papers modeled on UPSC trend shifts",
      "Detailed post-test video & faculty explanation sessions",
      "Topic-wise accuracy & negative-marking diagnostics",
    ],
    syllabusModules: [
      {
        moduleTitle: "Phase I – Sectional & NCERT Consolidation",
        hours: 40,
        topics: ["Polity & Economy Fundamental Tests", "History & Geography Concept Checks"],
      },
      {
        moduleTitle: "Phase II – Full-Length & CSAT Simulators",
        hours: 45,
        topics: ["Current Affairs 18-Month Revision", "CSAT Qualifying Strategy Drills"],
      },
    ],
  },
  {
    slug: "upsc-mains-answer-writing-mentorship",
    code: "UPSC-MAINS-2027",
    title: "Mains Answer Writing & Ethics Mentorship",
    vertical: "UPSC CSE",
    mode: "Hybrid",
    duration: "5 Months",
    nextBatchDate: "18 January 2027",
    batchTiming: "Weekends + Scheduled 1-on-1 Mentor Slots",
    branchAvailability: ["Bengaluru HQ", "New Delhi", "Live Online"],
    feeDisplay: "₹22,000",
    eligibility: "Prelims Appearing / Mains Repeaters",
    summary:
      "Structured daily 3-question answer writing + weekend full-length Mains simulations with line-by-line evaluation, structural rubrics, and value-addition data sheets.",
    highlights: [
      "Evaluated copies returned within 48 hours",
      "12 full-length GS + Essay papers under exam conditions",
      "Dedicated GS IV Case Study & Ethics workshop",
    ],
    syllabusModules: [
      {
        moduleTitle: "Answer Structuring & Directive Keywords",
        hours: 50,
        topics: ["Intro-Body-Conclusion Frameworks", "Diagrams, Committees & Constitutional Articles"],
      },
      {
        moduleTitle: "GS I–IV & Essay Simulation Cycle",
        hours: 70,
        topics: ["Timed 3-Hour Writing Endurance", "Personal Mentor Debrief Sessions"],
      },
    ],
  },
  {
    slug: "defence-cds-nda-foundation",
    code: "DEF-CDS-2027",
    title: "Defence CDS / NDA / AFCAT Officer Batch",
    vertical: "Defence",
    mode: "Offline",
    duration: "6 Months",
    nextBatchDate: "08 January 2027",
    batchTiming: "Morning (7:30 AM – 11:00 AM)",
    branchAvailability: ["Bengaluru HQ", "New Delhi"],
    feeDisplay: "₹36,000",
    eligibility: "10+2 (NDA) / Graduates (CDS & AFCAT)",
    summary:
      "Written exam mastery across Mathematics, English, and General Knowledge paired with weekend SSB Psychological, GTO awareness, and Officer-Like Qualities (OLQ) orientation.",
    highlights: [
      "Dedicated Elementary & Higher Mathematics coaching",
      "Weekly current affairs & defence updates",
      "Introductory SSB interview & PPDT orientation workshops",
    ],
    syllabusModules: [
      {
        moduleTitle: "Written Examination Core",
        hours: 210,
        topics: ["Mathematics & Trigonometry", "General Science, Geography & Polity", "English Vocabulary & Grammar"],
      },
      {
        moduleTitle: "SSB Orientation Module",
        hours: 40,
        topics: ["OIR & PPDT Basics", "Group Discussion & Personal Interview Briefing"],
      },
    ],
  },
];

export const WHY_CHOOSE_PILLARS = [
  {
    number: "01",
    title: "Small Mentor-Led Cohorts",
    description:
      "Classroom strength is deliberately capped so subject faculty know every aspirant's strengths, answer structure, and test-series trajectory.",
  },
  {
    number: "02",
    title: "48-Hour Answer Evaluation",
    description:
      "Mains answer sheets and weekly essays are evaluated with actionable rubric notes—not generic checkmarks—within 48 hours of submission.",
  },
  {
    number: "03",
    title: "NCERT-to-Advanced Pedagogy",
    description:
      "Every foundation batch bridges foundational conceptual clarity with multi-disciplinary analytical application required in recent exam cycles.",
  },
  {
    number: "04",
    title: "Integrated Attendance & Performance Tracking",
    description:
      "Regular attendance monitoring, sectional score diagnostics, and transparent parent/mentor review cycles prevent mid-year burnout.",
  },
  {
    number: "05",
    title: "24×7 Reading Rooms & Curated Library",
    description:
      "Quiet, distraction-free study halls equipped with standard reference texts, economic journals, and newspaper archives at every centre.",
  },
  {
    number: "06",
    title: "Hybrid Continuity Without Compromises",
    description:
      "Enrolled classroom aspirants receive recorded lecture backups and digital test analytics so missed sessions never derail syllabus momentum.",
  },
];

export const FACULTY: FacultyMember[] = [
  {
    id: "fac-1",
    name: "Dr. Raghavendra Kulkarni",
    designation: "Academic Director & Lead Polity Mentor",
    department: "Constitutional Law & Governance",
    subjects: ["Indian Polity", "Governance", "Constitutional Ethics"],
    qualifications: "Ph.D. (Political Science), Former University Lecturer",
    experienceYears: 18,
    bio: "Over 18 years mentoring Civil Services and State PSC aspirants on constitutional interpretation, parliamentary procedure, and Mains GS Paper II structuring.",
    featuredOnHome: true,
  },
  {
    id: "fac-2",
    name: "Prof. Meenakshi Deshmukh",
    designation: "Senior Faculty – Indian Economy & Public Finance",
    department: "Economics & Development",
    subjects: ["Macroeconomics", "Budget & Economic Survey", "Banking Awareness"],
    qualifications: "M.A. Economics (Delhi School of Economics), UGC-NET",
    experienceYears: 14,
    bio: "Specializes in simplifying RBI monetary policy, fiscal frameworks, and agricultural supply chains into crisp, exam-ready analytical notes.",
    featuredOnHome: true,
  },
  {
    id: "fac-3",
    name: "Col. Vikramaditya Nair (Retd.)",
    designation: "Head of Defence & International Relations",
    department: "Strategic Studies & SSB Orientation",
    subjects: ["International Relations", "Internal Security", "SSB Guidance"],
    qualifications: "M.Sc. Defence Studies, Former SSB Interviewing Officer",
    experienceYears: 16,
    bio: "Guides UPSC GS Paper II/III aspirants on geopolitics and border security, and leads the institute's CDS/NDA SSB orientation programme.",
    featuredOnHome: true,
  },
  {
    id: "fac-4",
    name: "Arvind Subramanian",
    designation: "Principal Faculty – Quantitative Aptitude & CSAT",
    department: "Aptitude & Analytical Reasoning",
    subjects: ["CSAT", "SSC Advanced Maths", "Banking Data Interpretation"],
    qualifications: "B.Tech (NIT Surathkal), MBA",
    experienceYears: 12,
    bio: "Known for building rock-solid speed and accuracy in CSAT comprehension-numeracy, SSC Tier-II Mathematics, and high-difficulty Banking DI.",
    featuredOnHome: true,
  },
  {
    id: "fac-5",
    name: "Dr. Ananya Chatterjee",
    designation: "Senior Faculty – History, Culture & Essay",
    department: "Humanities & Essay",
    subjects: ["Modern Indian History", "Art & Culture", "Essay Writing"],
    qualifications: "Ph.D. (Modern History), JNU",
    experienceYears: 11,
    bio: "Conducts intensive primary-source history modules and philosophical essay workshops designed to elevate Mains scores consistently.",
  },
  {
    id: "fac-6",
    name: "Siddharth Verma",
    designation: "Lead Faculty – Geography, Environment & Science",
    department: "Sciences & Ecology",
    subjects: ["Geography", "Environment & Ecology", "Science & Tech"],
    qualifications: "M.Sc. Environmental Studies, 3× UPSC Interview Appeared",
    experienceYears: 9,
    bio: "Integrates map-work, climate conventions, and emerging technology developments with crisp Prelims elimination frameworks.",
  },
];

export const ACHIEVEMENTS: AchievementItem[] = [
  {
    id: "ach-1",
    aspirantName: "Aarav Sharma (Sample Profile)",
    examName: "UPSC Civil Services (Illustrative)",
    examYear: 2025,
    rankOrResult: "Top 100 Cohort",
    serviceOrPost: "GS Integrated + Mains Mentorship",
    programme: "UPSC CSE Integrated Batch",
    quote:
      "The 48-hour Mains answer evaluation discipline and weekly mentor reviews helped me cut filler content and present sharper policy arguments.",
    isIllustrativeSample: true,
  },
  {
    id: "ach-2",
    aspirantName: "Nandini Rao (Sample Profile)",
    examName: "State PSC Gazetted Probationers (Illustrative)",
    examYear: 2025,
    rankOrResult: "Merit List Qualifier",
    serviceOrPost: "State Administrative Track",
    programme: "State PSC Integrated Foundation",
    quote:
      "Dedicated State Budget and Gazetteer modules saved months of scattered self-study and gave my Mains answers distinct regional depth.",
    isIllustrativeSample: true,
  },
  {
    id: "ach-3",
    aspirantName: "Karthikeya Reddy (Sample Profile)",
    examName: "SSC CGL Tier-II (Illustrative)",
    examYear: 2025,
    rankOrResult: "99.4 Percentile (Mock & CBT)",
    serviceOrPost: "Central Secretariat / Inspector Track",
    programme: "SSC CGL Comprehensive Batch",
    quote:
      "Daily sectional timed drills and error-log notebooks transformed my Tier-II Mathematics accuracy under clock pressure.",
    isIllustrativeSample: true,
  },
  {
    id: "ach-4",
    aspirantName: "Priyanka Nair (Sample Profile)",
    examName: "IBPS / SBI PO (Illustrative)",
    examYear: 2025,
    rankOrResult: "Final Interview Qualifier",
    serviceOrPost: "Probationary Officer Track",
    programme: "Banking PO Mastery Batch",
    quote:
      "From struggling with seating-arrangement puzzles to clearing sectional cutoffs with 15 marks to spare, the structured speed drills made all the difference.",
    isIllustrativeSample: true,
  },
];

export const ANNOUNCEMENTS: AnnouncementItem[] = [
  {
    id: "ann-1",
    title: "Admissions Open for UPSC CSE 2027 Integrated Morning & Evening Batches",
    category: "Admissions",
    date: "28 Nov 2026",
    summary:
      "Fresh foundation cohorts commence 15 December 2026 across Bengaluru HQ, New Delhi, Hyderabad, and Live Hybrid mode.",
    slug: "admissions-open-upsc-cse-2027-batches",
    isPinned: true,
    fullContent: [
      "Applications are now open for the 12-month UPSC Civil Services Prelims-cum-Mains Integrated Foundation Programme starting 15 December 2026.",
      "Aspirants may opt for Morning (8:00 AM), Evening (5:30 PM), or Live Hybrid cohorts. Each cohort is strictly capped to ensure personalized Mains answer evaluation.",
      "Prospective students can book a complimentary 1-on-1 academic counseling session via the Admissions page before finalizing their batch.",
    ],
  },
  {
    id: "ann-2",
    title: "All-India Open Scholarship & Diagnostic Test – 06 December 2026",
    category: "Test Series",
    date: "24 Nov 2026",
    summary:
      "Merit scholarships up to 50% on tuition fees for eligible UPSC, State PSC, and SSC aspirants appearing at our campus centres.",
    slug: "all-india-scholarship-diagnostic-test-dec-2026",
    isPinned: true,
    fullContent: [
      "The institute is conducting a 90-minute offline/online diagnostic scholarship test covering General Awareness, Analytical Reasoning, and Comprehension.",
      "Top performers are eligible for merit tuition waivers alongside a detailed subject-readiness diagnostic report.",
    ],
  },
  {
    id: "ann-3",
    title: "Updated UPSC & State PSC Current Affairs Compendium (Nov 2026 Edition) Released",
    category: "Academic Notice",
    date: "20 Nov 2026",
    summary:
      "Monthly consolidated compilation covering Constitutional Judgments, Monetary Policy updates, and COP environmental briefings.",
    slug: "november-2026-current-affairs-compendium",
    fullContent: [
      "Enrolled students may collect printed copies from the branch library desk or access the annotated edition during weekend revision clinics.",
    ],
  },
  {
    id: "ann-4",
    title: "SSC CGL & Banking Speed-Accuracy Bootcamp Registration",
    category: "Exam Alert",
    date: "15 Nov 2026",
    summary:
      "Intensive 3-week Quantitative & DI workshop beginning 12 December for upcoming Tier-II and PO Mains aspirants.",
    slug: "ssc-banking-speed-accuracy-bootcamp",
    fullContent: [
      "Open to both existing enrolled students and external aspirants preparing for upcoming SSC and IBPS Mains schedules.",
    ],
  },
];

export const EVENTS: EventItem[] = [
  {
    id: "evt-1",
    title: "UPSC 2027 Foundation Orientation & Strategy Conclave",
    date: "07 Dec 2026",
    time: "10:30 AM – 1:00 PM IST",
    venue: "Bengaluru Central Campus Auditorium & Live Stream",
    mode: "Hybrid",
    category: "Orientation",
    description:
      "Comprehensive roadmap on NCERT sequencing, newspaper reading without time-sink, and balancing Optional subjects alongside GS.",
  },
  {
    id: "evt-2",
    title: "All-India Scholarship & Aptitude Screening Test",
    date: "06 Dec 2026",
    time: "10:00 AM – 11:30 AM IST",
    venue: "All Campus Centres (Bengaluru, New Delhi, Hyderabad)",
    mode: "In-Campus",
    category: "Scholarship Test",
    description:
      "Objective screening test assessing conceptual baseline for UPSC, State PSC, SSC, and Banking tracks with merit scholarship awards.",
  },
  {
    id: "evt-3",
    title: "Mains Answer Writing & Ethics Case Study Workshop",
    date: "13 Dec 2026",
    time: "2:30 PM – 5:30 PM IST",
    venue: "New Delhi Academic Centre & Online",
    mode: "Hybrid",
    category: "Workshop",
    description:
      "Live deconstruction of high-scoring GS Paper IV case studies and structural frameworks led by Dr. Raghavendra Kulkarni.",
  },
  {
    id: "evt-4",
    title: "Quant & Data Interpretation Speed Clinic for SSC / Banking",
    date: "19 Dec 2026",
    time: "11:00 AM – 1:30 PM IST",
    venue: "Hyderabad Study Centre",
    mode: "In-Campus",
    category: "Topper Seminar",
    description:
      "Practical techniques to cut calculation time by 40% in Tier-II Arithmetic and multi-graph Banking DI sets.",
  },
];

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: "gal-1",
    title: "Main Lecture Theatre – Morning GS Cohort",
    album: "Campus & Lecture Halls",
    caption: "Ergonomic tiered lecture hall designed for clear sightlines and focused academic sessions.",
    imageSrc: "/images/hero-academy.svg",
  },
  {
    id: "gal-2",
    title: "Quiet Academic Reading Hall & Reference Library",
    album: "Library & Reading Room",
    caption: "Dedicated individual study cubicles with standard reference texts and power-backed desks.",
    imageSrc: "/images/library-study.svg",
  },
  {
    id: "gal-3",
    title: "Small-Group Mains Answer Review Clinic",
    album: "Seminars & Mentorship",
    caption: "Faculty conducting interactive post-test debriefs and answer structuring workshops.",
    imageSrc: "/images/classroom-mentorship.svg",
  },
  {
    id: "gal-4",
    title: "Academic Orientation & Strategy Conclave",
    album: "Seminars & Mentorship",
    caption: "New batch orientation introducing aspirants to the annual test-series calendar.",
    imageSrc: "/images/hero-academy.svg",
  },
  {
    id: "gal-5",
    title: "Newspaper & Policy Archive Corner",
    album: "Library & Reading Room",
    caption: "Curated periodicals, Economic Surveys, and Yojana/Kurukshetra archives for GS preparation.",
    imageSrc: "/images/library-study.svg",
  },
  {
    id: "gal-6",
    title: "Interactive Doubt-Resolution Session",
    album: "Felicitation",
    caption: "Faculty mentoring aspirants on interview readiness and current affairs analysis.",
    imageSrc: "/images/classroom-mentorship.svg",
  },
];
