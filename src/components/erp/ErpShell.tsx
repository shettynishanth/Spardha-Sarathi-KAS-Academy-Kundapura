"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarCheck,
  ChevronDown,
  ClipboardCheck,
  ExternalLink,
  GraduationCap,
  HeartHandshake,
  IndianRupee,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  UserCog,
  Users,
  X,
  Check,
} from "lucide-react";
import { ERP_NAV_ITEMS, type ErpIconName } from "@/config/erp-nav";
import { PERMISSIONS, type PermissionCode, type RoleCodeType } from "@/lib/auth/permissions";
import { logoutAction } from "@/app/auth/actions";
import { markNotificationReadAction } from "@/app/erp/actions";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

const ICON_MAP: Record<ErpIconName, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Users,
  HeartHandshake,
  GraduationCap,
  UserCog,
  BookOpen,
  Layers,
  CalendarCheck,
  ClipboardCheck,
  IndianRupee,
  BarChart3,
  Settings,
};

export interface ErpNotificationItem {
  id: string;
  title: string;
  body: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export interface ErpBranchItem {
  id: string;
  code: string;
  name: string;
  isHeadquarters: boolean;
}

interface ErpShellProps {
  user: {
    fullName: string;
    email: string;
    roles: RoleCodeType[];
    permissions: PermissionCode[];
    instituteShortName: string;
    isGlobalScope: boolean;
  };
  branches: ErpBranchItem[];
  notifications: ErpNotificationItem[];
  children: React.ReactNode;
}

export function ErpShell({
  user,
  branches,
  notifications,
  children,
}: ErpShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [, startTransition] = useTransition();
  const notifContainerRef = useRef<HTMLDivElement | null>(null);
  const profileContainerRef = useRef<HTMLDivElement | null>(null);

  const currentBranchParam = searchParams.get("branchId") ?? "ALL";
  const canViewSettings =
    user.roles.includes("SUPER_ADMIN") ||
    user.permissions.includes(PERMISSIONS.SETTINGS_VIEW);

  const isPortalOnly =
    user.roles.length > 0 &&
    user.roles.every((role) => role === "STUDENT" || role === "PARENT");

  const visibleNav = ERP_NAV_ITEMS.filter((item) => {
    if (item.excludePortalOnly && isPortalOnly) {
      return false;
    }
    if (user.roles.includes("SUPER_ADMIN")) {
      return true;
    }
    if (item.requiredAllPermissions && item.requiredAllPermissions.length > 0) {
      return item.requiredAllPermissions.every((perm) =>
        user.permissions.includes(perm)
      );
    }
    return user.permissions.includes(item.requiredPermission);
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileNavOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifContainerRef.current && !notifContainerRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileContainerRef.current && !profileContainerRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, []);

  const handleBranchSwitch = (branchId: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (branchId === "ALL") {
      params.delete("branchId");
    } else {
      params.set("branchId", branchId);
    }
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };

  const handleMarkRead = (notificationId: string) => {
    startTransition(async () => {
      try {
        await markNotificationReadAction(notificationId);
        router.refresh();
      } catch {
        // Ignore transient failure; notification remains unread until persisted.
      }
    });
  };

  const navGroups: ("Core" | "Academics & Operations" | "Administration")[] = [
    "Core",
    "Academics & Operations",
    "Administration",
  ];

  const renderSidebarLinks = (onNavigate?: () => void) => (
    <div className="space-y-6 px-3 py-4">
      {navGroups.map((group) => {
        const items = visibleNav.filter((item) => item.group === group);
        if (items.length === 0) return null;

        return (
          <div key={group} className="space-y-1">
            <div className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {group}
            </div>
            {items.map((item) => {
              const Icon = ICON_MAP[item.icon];
              const isActive =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              const hrefWithBranch =
                currentBranchParam !== "ALL"
                  ? `${item.href}?branchId=${encodeURIComponent(currentBranchParam)}`
                  : item.href;

              return (
                <Link
                  key={item.href}
                  href={hrefWithBranch}
                  aria-current={isActive ? "page" : undefined}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-royal-600 text-white shadow-sm"
                      : "text-slate-300 hover:bg-white/10 hover:text-white"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive ? "text-white" : "text-saffron-500"
                    )}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-navy-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-navy-950 text-white border-r border-navy-800 z-30">
        <div className="h-16 px-4 flex items-center gap-3 border-b border-white/10 shrink-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-navy-900 border border-white/15">
            <GraduationCap className="h-5 w-5 text-saffron-500" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold truncate">
              {user.instituteShortName}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              ERP Console
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto" aria-label="ERP Sidebar Navigation">
          {renderSidebarLinks()}
        </nav>

        <div className="p-4 border-t border-white/10 text-xs text-slate-400">
          <Link
            href="/"
            className="flex items-center justify-between rounded-md bg-white/5 px-3 py-2 text-slate-200 hover:bg-white/10 transition-colors"
          >
            <span>Public Website</span>
            <ExternalLink className="h-3.5 w-3.5 text-saffron-500" />
          </Link>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="ERP navigation drawer"
        >
          <div
            className="fixed inset-0 bg-navy-950/60"
            aria-hidden="true"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-navy-950 text-white flex flex-col h-full z-10 shadow-2xl">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <span className="font-display text-sm font-bold">
                {user.instituteShortName} ERP
              </span>
              <button
                type="button"
                aria-label="Close ERP menu"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 rounded-md hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto" aria-label="Mobile ERP Navigation">
              {renderSidebarLinks(() => setMobileNavOpen(false))}
            </nav>
            <div className="p-4 border-t border-white/10 text-xs text-slate-400">
              <Link
                href="/"
                onClick={() => setMobileNavOpen(false)}
                className="flex items-center justify-between rounded-md bg-white/5 px-3 py-2 text-slate-200 hover:bg-white/10 transition-colors"
              >
                <span>Public Website</span>
                <ExternalLink className="h-3.5 w-3.5 text-saffron-500" />
              </Link>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open ERP navigation"
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 text-navy-900 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Multi-Branch Switcher */}
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="h-4 w-4 text-saffron-600 shrink-0 hidden sm:block" />
              {user.isGlobalScope || branches.length > 1 ? (
                <select
                  aria-label="Filter by institute branch"
                  value={currentBranchParam}
                  onChange={(e) => handleBranchSwitch(e.target.value)}
                  className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs sm:text-sm font-medium text-navy-900 focus:outline-none focus:ring-2 focus:ring-royal-600 max-w-[210px] sm:max-w-xs truncate"
                >
                  {(user.isGlobalScope || branches.length > 1) && (
                    <option value="ALL">
                      {user.isGlobalScope ? "All Branches" : "All Assigned Branches"} ({branches.length})
                    </option>
                  )}
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.code} — {branch.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs sm:text-sm font-semibold text-navy-900 truncate">
                  {branches[0] ? `${branches[0].code} — ${branches[0].name}` : "Assigned Scope"}
                </span>
              )}
            </div>
          </div>

          {/* Right Controls: Notifications & Profile Menu */}
          <div className="flex items-center gap-2 sm:gap-3 relative">
            {/* Notifications Trigger */}
            <div ref={notifContainerRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setProfileOpen(false);
                }}
                aria-label="Open notifications"
                aria-expanded={notifOpen}
                aria-haspopup="dialog"
                className="relative flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-navy-900 hover:bg-slate-50"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-saffron-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="Notifications"
                  className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[calc(100vw-2rem)] rounded-md border border-slate-200 bg-white shadow-xl z-40"
                >
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-navy-900">
                      Notifications
                    </span>
                    <Badge variant="royal" className="tabular-nums">
                      {unreadCount} Unread
                    </Badge>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No notifications at this moment.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={cn(
                            "p-3.5 text-xs space-y-1",
                            !n.isRead && "bg-royal-50/50"
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-navy-900">
                              {n.title}
                            </span>
                            {!n.isRead && (
                              <button
                                type="button"
                                onClick={() => handleMarkRead(n.id)}
                                title="Mark as read"
                                aria-label="Mark notification as read"
                                className="text-royal-600 hover:text-navy-900 shrink-0"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <p className="text-slate-600 leading-relaxed">{n.body}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div ref={profileContainerRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                aria-label="Account menu"
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:bg-slate-50"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-sm bg-navy-900 text-xs font-bold text-white">
                  {user.fullName.slice(0, 2).toUpperCase()}
                </div>
                <div className="hidden sm:block max-w-[140px]">
                  <div className="text-xs font-semibold text-navy-900 truncate">
                    {user.fullName}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {user.roles[0]?.replace(/_/g, " ") ?? "USER"}
                  </div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
              </button>

              {profileOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-md border border-slate-200 bg-white shadow-xl z-40 p-2 space-y-2"
                >
                  <div className="px-3 py-2 border-b border-slate-100">
                    <div className="text-sm font-bold text-navy-900 truncate">
                      {user.fullName}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{user.email}</div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {user.roles.map((r) => (
                        <Badge key={r} variant="navyOutline" className="text-[10px]">
                          {r.replace(/_/g, " ")}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {canViewSettings && (
                    <Link
                      href="/erp/settings"
                      role="menuitem"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-navy-900 hover:bg-slate-100"
                    >
                      <Settings className="h-3.5 w-3.5 text-slate-500" />
                      Workspace Settings
                    </Link>
                  )}

                  <form action={logoutAction}>
                    <button
                      type="submit"
                      role="menuitem"
                      className="w-full flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
