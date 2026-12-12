"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useMemo } from "react";
import {
  ChevronDown,
  GraduationCap,
  Menu,
  Search,
  X,
  ArrowRight,
  PhoneCall,
} from "lucide-react";
import { MAIN_NAVIGATION, INSTITUTE_CONFIG } from "@/config/site";
import { COURSES, FACULTY, ANNOUNCEMENTS } from "@/data/institute";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export function SiteHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setOpenDropdown(null);
  }, [pathname]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenDropdown(null);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { courses: [], faculty: [], news: [] };
    return {
      courses: COURSES.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.vertical.toLowerCase().includes(q) ||
          c.summary.toLowerCase().includes(q)
      ).slice(0, 4),
      faculty: FACULTY.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.subjects.some((s) => s.toLowerCase().includes(q))
      ).slice(0, 3),
      news: ANNOUNCEMENTS.filter((a) =>
        a.title.toLowerCase().includes(q)
      ).slice(0, 3),
    };
  }, [searchQuery]);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full bg-white transition-shadow duration-200 border-b border-slate-200",
        scrolled && "shadow-md"
      )}
    >
      <div className="container flex h-20 items-center justify-between gap-4">
        {/* Institutional Brand Crest & Wordmark */}
        <Link href="/" className="flex items-center gap-3 shrink-0 group">
          <div className="flex h-11 w-11 items-center justify-center rounded-md bg-navy-900 text-white border border-navy-800 group-hover:bg-royal-700 transition-colors">
            <GraduationCap className="h-6 w-6 text-saffron-500" />
          </div>
          <div className="flex flex-col">
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-navy-900 leading-tight">
              {INSTITUTE_CONFIG.shortName}
            </span>
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-slate-500">
              Civil &amp; Competitive Studies
            </span>
          </div>
        </Link>

        {/* Desktop Navigation with Dropdowns */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
          {MAIN_NAVIGATION.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const hasChildren = Boolean(item.children && item.children.length > 0);
            const isOpen = openDropdown === item.label;

            if (!hasChildren) {
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={cn(
                    "px-3.5 py-2 text-sm font-medium rounded-md transition-colors",
                    isActive
                      ? "text-royal-600 bg-royal-50"
                      : "text-navy-900 hover:text-royal-600 hover:bg-slate-50"
                  )}
                >
                  {item.label}
                </Link>
              );
            }

            return (
              <div
                key={item.label}
                className="relative"
                onMouseEnter={() => setOpenDropdown(item.label)}
                onMouseLeave={() => setOpenDropdown(null)}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setOpenDropdown(null);
                  }
                }}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpenDropdown((prev) => (prev === item.label ? null : item.label))
                  }
                  className={cn(
                    "inline-flex items-center gap-1 px-3.5 py-2 text-sm font-medium rounded-md transition-colors",
                    isActive || isOpen
                      ? "text-royal-600 bg-royal-50"
                      : "text-navy-900 hover:text-royal-600 hover:bg-slate-50"
                  )}
                >
                  <span>{item.label}</span>
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 transition-transform duration-150",
                      isOpen && "rotate-180"
                    )}
                  />
                </button>

                {isOpen && item.children && (
                  <div className="absolute left-0 top-full pt-2 w-[340px] z-50">
                    <div className="rounded-md border border-slate-200 bg-white p-2 shadow-xl">
                      {item.children.map((sub) => (
                        <Link
                          key={sub.href + sub.label}
                          href={sub.href}
                          onClick={() => setOpenDropdown(null)}
                          className="block rounded-md px-3.5 py-2.5 hover:bg-royal-50/70 transition-colors group"
                        >
                          <div className="flex items-center justify-between text-sm font-semibold text-navy-900 group-hover:text-royal-700">
                            <span>{sub.label}</span>
                            <ArrowRight className="h-3.5 w-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-saffron-600" />
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                            {sub.description}
                          </p>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Right Actions: Search, Admission CTA & Mobile Toggle */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search courses, faculty, and notices"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-navy-900 hover:bg-slate-100 hover:border-slate-300 transition-colors"
          >
            <Search className="h-4 w-4" />
          </button>

          <Button asChild variant="accent" size="sm" className="hidden sm:inline-flex">
            <Link href="/admissions#enquiry">Enquire Now</Link>
          </Button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            className="inline-flex lg:hidden h-10 w-10 items-center justify-center rounded-md border border-slate-200 text-navy-900 hover:bg-slate-100"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white max-h-[calc(100vh-5rem)] overflow-y-auto">
          <div className="container py-4 space-y-2">
            <Accordion type="single" collapsible className="w-full">
              {MAIN_NAVIGATION.map((item) => {
                if (!item.children || item.children.length === 0) {
                  return (
                    <div key={item.label} className="border-b border-slate-200">
                      <Link
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          "block py-3.5 text-sm font-semibold",
                          pathname === item.href ? "text-royal-600" : "text-navy-900"
                        )}
                      >
                        {item.label}
                      </Link>
                    </div>
                  );
                }
                return (
                  <AccordionItem key={item.label} value={item.label}>
                    <AccordionTrigger>{item.label}</AccordionTrigger>
                    <AccordionContent>
                      <div className="space-y-1 pl-2">
                        {item.children.map((sub) => (
                          <Link
                            key={sub.href + sub.label}
                            href={sub.href}
                            onClick={() => setMobileOpen(false)}
                            className="block rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-royal-50 hover:text-navy-900"
                          >
                            {sub.label}
                          </Link>
                        ))}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>

            <div className="pt-3 flex flex-col gap-2.5">
              <Button asChild variant="accent" className="w-full">
                <Link href="/admissions#enquiry" onClick={() => setMobileOpen(false)}>
                  Apply / Book Free Counseling
                </Link>
              </Button>
              <a
                href={`tel:${INSTITUTE_CONFIG.helplinePhone.replace(/\s+/g, "")}`}
                className="flex items-center justify-center gap-2 rounded-md border border-slate-200 py-2.5 text-sm font-medium text-navy-900"
              >
                <PhoneCall className="h-4 w-4 text-saffron-600" />
                <span className="tabular-nums">{INSTITUTE_CONFIG.helplinePhone}</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Search Modal */}
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Search Programmes, Faculty &amp; Notices</DialogTitle>
            <DialogDescription>
              Quickly jump to coaching batches, faculty profiles, or official announcements.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search courses, faculty, and notices"
                placeholder="Type e.g. UPSC, Polity, SSC, Scholarship..."
                className="pl-9"
                autoFocus
              />
            </div>

            {searchQuery.trim().length === 0 ? (
              <div className="text-xs text-slate-500">
                Popular searches: UPSC CSE Integrated, State PSC, SSC CGL, Banking PO, Mains Mentorship.
              </div>
            ) : (
              <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                {searchResults.courses.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                      Courses
                    </p>
                    <div className="space-y-1">
                      {searchResults.courses.map((c) => (
                        <Link
                          key={c.slug}
                          href={`/courses/${c.slug}`}
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between rounded-md border border-slate-100 px-3 py-2 text-sm hover:bg-royal-50"
                        >
                          <span className="font-medium text-navy-900">{c.title}</span>
                          <span className="text-xs text-royal-600">{c.vertical}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {searchResults.faculty.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                      Faculty
                    </p>
                    <div className="space-y-1">
                      {searchResults.faculty.map((f) => (
                        <Link
                          key={f.id}
                          href="/faculty"
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between rounded-md border border-slate-100 px-3 py-2 text-sm hover:bg-royal-50"
                        >
                          <span className="font-medium text-navy-900">{f.name}</span>
                          <span className="text-xs text-slate-500">{f.department}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {searchResults.news.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                      Announcements
                    </p>
                    <div className="space-y-1">
                      {searchResults.news.map((n) => (
                        <Link
                          key={n.id}
                          href={`/news#${n.slug}`}
                          onClick={() => setSearchOpen(false)}
                          className="block rounded-md border border-slate-100 px-3 py-2 text-sm font-medium text-navy-900 hover:bg-royal-50"
                        >
                          {n.title}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {searchResults.courses.length === 0 &&
                  searchResults.faculty.length === 0 &&
                  searchResults.news.length === 0 && (
                    <p className="text-sm text-slate-500 py-4 text-center">
                      No matching programmes, faculty, or notices found for &ldquo;{searchQuery}&rdquo;.
                    </p>
                  )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </header>
  );
}
