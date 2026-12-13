import { PERMISSIONS, type PermissionCode } from "@/lib/auth/permissions";

export type ErpIconName =
  | "LayoutDashboard"
  | "Users"
  | "HeartHandshake"
  | "GraduationCap"
  | "UserCog"
  | "BookOpen"
  | "Layers"
  | "CalendarCheck"
  | "ClipboardCheck"
  | "IndianRupee"
  | "BarChart3"
  | "Settings";

export interface ErpNavItem {
  label: string;
  href: string;
  icon: ErpIconName;
  requiredPermission: PermissionCode;
  requiredAllPermissions?: PermissionCode[];
  excludePortalOnly?: boolean;
  group: "Core" | "Academics & Operations" | "Administration";
}

export const ERP_NAV_ITEMS: ErpNavItem[] = [
  {
    label: "Dashboard",
    href: "/erp/dashboard",
    icon: "LayoutDashboard",
    requiredPermission: PERMISSIONS.DASHBOARD_VIEW,
    group: "Core",
  },
  {
    label: "Students",
    href: "/erp/students",
    icon: "Users",
    requiredPermission: PERMISSIONS.STUDENTS_VIEW,
    group: "Core",
  },
  {
    label: "Guardians",
    href: "/erp/guardians",
    icon: "HeartHandshake",
    requiredPermission: PERMISSIONS.GUARDIANS_VIEW,
    group: "Core",
  },
  {
    label: "Faculty",
    href: "/erp/faculty",
    icon: "GraduationCap",
    requiredPermission: PERMISSIONS.FACULTY_VIEW,
    group: "Core",
  },
  {
    label: "Staff",
    href: "/erp/staff",
    icon: "UserCog",
    requiredPermission: PERMISSIONS.STAFF_VIEW,
    group: "Core",
  },
  {
    label: "Courses",
    href: "/erp/courses",
    icon: "BookOpen",
    requiredPermission: PERMISSIONS.COURSES_VIEW,
    group: "Academics & Operations",
  },
  {
    label: "Batches",
    href: "/erp/batches",
    icon: "Layers",
    requiredPermission: PERMISSIONS.BATCHES_VIEW,
    group: "Academics & Operations",
  },
  {
    label: "Enrollments",
    href: "/erp/enrollments",
    icon: "Layers",
    requiredPermission: PERMISSIONS.STUDENTS_VIEW,
    requiredAllPermissions: [PERMISSIONS.STUDENTS_VIEW, PERMISSIONS.BATCHES_VIEW],
    excludePortalOnly: true,
    group: "Academics & Operations",
  },
  {
    label: "Attendance",
    href: "/erp/attendance",
    icon: "CalendarCheck",
    requiredPermission: PERMISSIONS.ATTENDANCE_VIEW,
    group: "Academics & Operations",
  },
  {
    label: "Examinations",
    href: "/erp/exams",
    icon: "ClipboardCheck",
    requiredPermission: PERMISSIONS.EXAMINATIONS_VIEW,
    group: "Academics & Operations",
  },
  {
    label: "Fees",
    href: "/erp/fees",
    icon: "IndianRupee",
    requiredPermission: PERMISSIONS.FEES_VIEW,
    group: "Administration",
  },
  {
    label: "Reports",
    href: "/erp/reports",
    icon: "BarChart3",
    requiredPermission: PERMISSIONS.REPORTS_VIEW,
    group: "Administration",
  },
  {
    label: "Settings",
    href: "/erp/settings",
    icon: "Settings",
    requiredPermission: PERMISSIONS.SETTINGS_VIEW,
    group: "Administration",
  },
];
