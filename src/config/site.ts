export interface BranchInfo {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  timings: string;
  isHeadquarters?: boolean;
}

export interface InstituteStat {
  id: string;
  label: string;
  value: string;
  note: string;
}

/**
 * Central replaceable configuration for the institute's brand, contacts,
 * campus branches, and illustrative public benchmarks.
 */
export const INSTITUTE_CONFIG = {
  name: "Takshashila Academy of Civil & Competitive Studies",
  shortName: "Takshashila Academy",
  tagline: "Disciplined Mentorship for Public Service & Competitive Excellence",
  establishedYear: 2011,
  admissionCycleLabel: "Admissions 2026–27",
  helplinePhone: "+91 80 4123 7890",
  admissionsEmail: "admissions@takshashila-academy.example",
  grievanceEmail: "grievance@takshashila-academy.example",
  websiteUrl: "https://takshashila-academy.example",
  socialLinks: {
    youtube: "https://youtube.com",
    instagram: "https://instagram.com",
    linkedin: "https://linkedin.com",
    telegram: "https://t.me",
  },
  disclaimerNote:
    "Sample institutional profile and illustrative benchmark data shown for Stage 1 preview. Update src/config/site.ts and src/data/institute.ts with verified institute records before production launch.",
  branches: [
    {
      id: "blr-main",
      code: "BLR-MAIN",
      name: "Bengaluru Central Campus (HQ)",
      city: "Bengaluru",
      address: "No. 42, Academic Enclave, Vijayanagar 2nd Stage, Bengaluru – 560040, Karnataka",
      phone: "+91 80 4123 7890",
      email: "bengaluru@takshashila-academy.example",
      timings: "Mon–Sat: 7:30 AM – 7:30 PM | Sun: 9:00 AM – 2:00 PM (Test Series)",
      isHeadquarters: true,
    },
    {
      id: "del-orn",
      code: "DEL-ORN",
      name: "New Delhi Academic Centre",
      city: "New Delhi",
      address: "Plot 18, Institutional Block, Old Rajinder Nagar, New Delhi – 110060",
      phone: "+91 11 4567 3210",
      email: "delhi@takshashila-academy.example",
      timings: "Mon–Sat: 8:00 AM – 7:00 PM",
    },
    {
      id: "hyd-ash",
      code: "HYD-ASH",
      name: "Hyderabad Study Centre",
      city: "Hyderabad",
      address: "3rd Floor, Vidya Bhavan, Ashok Nagar Crossroads, Hyderabad – 500020",
      phone: "+91 40 2765 4321",
      email: "hyderabad@takshashila-academy.example",
      timings: "Mon–Sat: 8:00 AM – 7:00 PM",
    },
  ] satisfies BranchInfo[],
  // Illustrative metrics stored in config so real audited figures can replace them cleanly
  illustrativeStats: [
    {
      id: "years",
      label: "Years of Academic Mentorship",
      value: "15+",
      note: "Sample institutional milestone (Est. 2011)",
    },
    {
      id: "tracks",
      label: "Exam Verticals Covered",
      value: "6",
      note: "UPSC, State PSC, SSC, Banking, Railways & Defence",
    },
    {
      id: "batches",
      label: "Structured Mock Tests / Year",
      value: "120+",
      note: "Prelims GS, CSAT, Mains & Speed Tests",
    },
    {
      id: "ratio",
      label: "Mentor-to-Aspirant Cohort Cap",
      value: "1 : 45",
      note: "Dedicated answer-evaluation cohorts",
    },
  ] satisfies InstituteStat[],
};

export interface NavItem {
  label: string;
  href: string;
  description?: string;
  children?: {
    label: string;
    href: string;
    description: string;
  }[];
}

export const MAIN_NAVIGATION: NavItem[] = [
  { label: "Home", href: "/" },
  {
    label: "About",
    href: "/about",
    children: [
      {
        label: "About the Institute",
        href: "/about",
        description: "Academic philosophy, governance, and 15-year mentorship legacy.",
      },
      {
        label: "Faculty & Mentors",
        href: "/faculty",
        description: "Subject specialists, former civil servants, and answer-writing mentors.",
      },
      {
        label: "Campus Gallery",
        href: "/gallery",
        description: "Lecture halls, 24×7 reading rooms, library, and felicitation events.",
      },
    ],
  },
  {
    label: "Courses",
    href: "/courses",
    children: [
      {
        label: "All Coaching Programmes",
        href: "/courses",
        description: "Browse UPSC CSE, State PSC, SSC CGL, Banking & Defence batches.",
      },
      {
        label: "UPSC CSE Integrated",
        href: "/courses/upsc-cse-gs-prelims-cum-mains-integrated",
        description: "12-month GS Foundation + CSAT + Mains Answer Writing & Interview.",
      },
      {
        label: "State PSC (KAS / PCS)",
        href: "/courses/state-psc-integrated-foundation",
        description: "Targeted Prelims, Mains & State-specific GK comprehensive batch.",
      },
      {
        label: "SSC CGL & Tier-II Mastery",
        href: "/courses/ssc-cgl-chsl-comprehensive-batch",
        description: "Quantitative Aptitude, Reasoning, English & General Awareness.",
      },
      {
        label: "Banking (IBPS / SBI PO)",
        href: "/courses/banking-ibps-sbi-po-clerk-batch",
        description: "Speed-accuracy drills, DI, Puzzles & Descriptive English.",
      },
    ],
  },
  {
    label: "Admissions",
    href: "/admissions",
    children: [
      {
        label: "Admission Process & Dates",
        href: "/admissions",
        description: "Step-by-step enrolment guide, eligibility, and document checklist.",
      },
      {
        label: "Apply / Book Counseling",
        href: "/admissions#enquiry",
        description: "Speak with an academic counselor for batch selection and guidance.",
      },
      {
        label: "Contact Campuses",
        href: "/contact",
        description: "Addresses, office timings, and helpline across all study centres.",
      },
    ],
  },
  { label: "Results", href: "/results" },
  {
    label: "Happenings",
    href: "/news",
    children: [
      {
        label: "News & Exam Notifications",
        href: "/news",
        description: "UPSC/SSC/PSC exam calendars, circulars, and institute notices.",
      },
      {
        label: "Seminars & Events",
        href: "/events",
        description: "Open workshops, topper strategy sessions, and scholarship tests.",
      },
    ],
  },
  { label: "Contact", href: "/contact" },
];
