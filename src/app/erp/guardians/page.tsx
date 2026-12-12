import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ChevronLeft, ChevronRight, Search, ShieldCheck, Users } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission } from "@/lib/auth/scope";
import { NIL_UUID } from "@/lib/validations/ids";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface GuardiansPageProps {
  searchParams: Promise<{
    search?: string;
    page?: string;
  }>;
}

export default async function ErpGuardiansPage({ searchParams }: GuardiansPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.GUARDIANS_VIEW);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return <ForbiddenView message={err.message} />;
    }
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const pageSize = 20;

  // Only genuine non-portal guardian roles (Admin/Principal/Branch Manager/Admission Staff)
  // get branch/institute-wide guardian directory visibility; FACULTY+PARENT or ACCOUNTANT+PARENT
  // remain strictly locked to their own/ward guardian records.
  const hasStaffGuardianAccess = hasNonPortalPermission(
    ctx,
    PERMISSIONS.GUARDIANS_VIEW
  );
  const isParentPortalScope = !hasStaffGuardianAccess && ctx.roles.includes("PARENT");
  const isStudentPortalScope = !hasStaffGuardianAccess && ctx.roles.includes("STUDENT");

  const where: Prisma.GuardianWhereInput = {
    instituteId: ctx.instituteId,
  };

  if (isParentPortalScope && isStudentPortalScope) {
    where.OR = [
      { id: ctx.guardianId ?? NIL_UUID },
      {
        students: {
          some: { studentId: ctx.studentId ?? NIL_UUID },
        },
      },
    ];
  } else if (isParentPortalScope) {
    where.id = ctx.guardianId ?? NIL_UUID;
  } else if (isStudentPortalScope) {
    where.students = {
      some: { studentId: ctx.studentId ?? NIL_UUID },
    };
  } else if (!hasStaffGuardianAccess) {
    where.id = NIL_UUID;
  } else if (!ctx.isGlobalScope) {
    where.students = {
      some: {
        student: {
          branchId: { in: ctx.allowedBranchIds },
          deletedAt: null,
        },
      },
    };
  }

  const q = sp.search?.trim();
  if (q) {
    const searchOr: Prisma.GuardianWhereInput[] = [
      { fullName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ];
    if (where.OR) {
      where.AND = [{ OR: where.OR }, { OR: searchOr }];
      delete where.OR;
    } else {
      where.OR = searchOr;
    }
  }

  let guardians: {
    id: string;
    fullName: string;
    phone: string;
    email: string | null;
    userId: string | null;
    students: {
      relationship: string;
      isPrimaryContact: boolean;
      isEmergencyContact: boolean;
      student: {
        id: string;
        admissionNumber: string;
        user: { fullName: string };
        branch: { code: string };
      };
    }[];
  }[] = [];
  let totalCount = 0;

  try {
    [guardians, totalCount] = await Promise.all([
      prisma.guardian.findMany({
        where,
        orderBy: { fullName: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          userId: true,
          students: {
            where:
              isStudentPortalScope && !isParentPortalScope && ctx.studentId
                ? { studentId: ctx.studentId }
                : !hasStaffGuardianAccess
                  ? {
                      studentId: {
                        in: [
                          ...ctx.wardStudentIds,
                          ...(ctx.studentId ? [ctx.studentId] : []),
                        ],
                      },
                    }
                  : !ctx.isGlobalScope
                    ? {
                        student: {
                          branchId: { in: ctx.allowedBranchIds },
                          deletedAt: null,
                        },
                      }
                    : { student: { deletedAt: null } },
            select: {
              relationship: true,
              isPrimaryContact: true,
              isEmergencyContact: true,
              student: {
                select: {
                  id: true,
                  admissionNumber: true,
                  user: { select: { fullName: true } },
                  branch: { select: { code: true } },
                },
              },
            },
          },
        },
      }),
      prisma.guardian.count({ where }),
    ]);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Guardian Management
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {totalCount} guardian profile(s) with ward relationships and Parent Portal status.
          </p>
        </div>
        <Badge variant="navyOutline" className="self-start gap-1.5">
          <Users className="h-3.5 w-3.5" />
          Multi-Ward Linking Supported
        </Badge>
      </div>

      <form
        method="GET"
        action="/erp/guardians"
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <Input
            name="search"
            aria-label="Search guardians by name, phone, or email"
            defaultValue={sp.search ?? ""}
            placeholder="Search guardian by name, phone, or email..."
            className="pl-9"
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            Search
          </Button>
          <Button asChild type="button" variant="outline" size="sm">
            <Link href="/erp/guardians">Reset</Link>
          </Button>
        </div>
      </form>

      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
        {guardians.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="font-display text-base font-bold text-navy-900">
              No guardian records found
            </p>
            <p className="text-sm text-slate-500">
              Guardians are linked during student admission or from any student&apos;s Guardians tab.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Guardian Name</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Linked Wards</th>
                <th className="px-4 py-3">Parent Portal</th>
                <th className="px-4 py-3 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {guardians.map((g) => (
                <tr key={g.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-navy-900">
                    <Link
                      href={`/erp/guardians/${g.id}`}
                      className="hover:text-royal-600"
                    >
                      {g.fullName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="tabular-nums font-medium text-navy-900">
                      {g.phone}
                    </div>
                    <div className="text-slate-500">{g.email ?? "—"}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {g.students.map((link) => (
                        <Link
                          key={link.student.id}
                          href={`/erp/students/${link.student.id}`}
                          className="inline-flex items-center gap-1 rounded-sm border border-slate-200 bg-slate-50 px-2 py-0.5 hover:border-royal-600"
                        >
                          <span className="font-medium text-navy-900">
                            {link.student.user.fullName}
                          </span>
                          <span className="text-slate-500">
                            ({link.relationship} • {link.student.branch.code})
                          </span>
                        </Link>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {g.userId ? (
                      <Badge variant="royal" className="gap-1">
                        <ShieldCheck className="h-3 w-3" />
                        Active Login
                      </Badge>
                    ) : (
                      <Badge variant="neutral">Contact Only</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/erp/guardians/${g.id}`}>View</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Button asChild variant="outline" size="sm">
                <Link
                  href={`/erp/guardians?page=${page - 1}${
                    sp.search ? `&search=${encodeURIComponent(sp.search)}` : ""
                  }`}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Link>
              </Button>
            )}
            {page < totalPages && (
              <Button asChild variant="outline" size="sm">
                <Link
                  href={`/erp/guardians?page=${page + 1}${
                    sp.search ? `&search=${encodeURIComponent(sp.search)}` : ""
                  }`}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
