"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CalendarCheck, ClipboardList, LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/utils";

interface AttendanceSubNavProps {
  canMark: boolean;
}

export function AttendanceSubNav({ canMark }: AttendanceSubNavProps) {
  const pathname = usePathname();

  const links = [
    {
      href: "/erp/attendance",
      label: "Dashboard",
      icon: LayoutDashboard,
      active: pathname === "/erp/attendance",
    },
    ...(canMark
      ? [
          {
            href: "/erp/attendance/mark",
            label: "Mark Attendance",
            icon: CalendarCheck,
            active: pathname.startsWith("/erp/attendance/mark"),
          },
        ]
      : []),
    {
      href: "/erp/attendance/register",
      label: "Attendance Register",
      icon: ClipboardList,
      active:
        pathname.startsWith("/erp/attendance/register") ||
        (/^\/erp\/attendance\/[0-9a-f-]{36}$/i.test(pathname)),
    },
    {
      href: "/erp/attendance/reports",
      label: "Reports & Low Attendance",
      icon: BarChart3,
      active: pathname.startsWith("/erp/attendance/reports"),
    },
  ];

  return (
    <nav
      aria-label="Attendance sections"
      className="flex flex-wrap items-center gap-1.5 rounded-md border border-slate-200 bg-white p-1.5 shadow-sm"
    >
      {links.map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors",
              item.active
                ? "bg-navy-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-navy-900"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
