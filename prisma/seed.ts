import { PrismaClient } from "@prisma/client";
import { PERMISSION_CATALOG, ROLE_DEFINITIONS } from "../src/lib/auth/permissions";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding permissions...");
  const permissionMap = new Map<string, string>();
  for (const perm of PERMISSION_CATALOG) {
    const row = await prisma.permission.upsert({
      where: { code: perm.code },
      update: {
        module: perm.module,
        action: perm.action,
        description: perm.description,
      },
      create: {
        code: perm.code,
        module: perm.module,
        action: perm.action,
        description: perm.description,
      },
    });
    permissionMap.set(row.code, row.id);
  }

  console.log("Seeding 9 canonical roles and role-permission mappings...");
  for (const roleDef of ROLE_DEFINITIONS) {
    const role = await prisma.role.upsert({
      where: { code: roleDef.code },
      update: {
        name: roleDef.name,
        description: roleDef.description,
        hierarchyLevel: roleDef.hierarchyLevel,
      },
      create: {
        code: roleDef.code,
        name: roleDef.name,
        description: roleDef.description,
        hierarchyLevel: roleDef.hierarchyLevel,
        isSystem: true,
      },
    });

    const targetPermIds = roleDef.permissions
      .map((permCode) => permissionMap.get(permCode))
      .filter((id): id is string => Boolean(id));

    await prisma.rolePermission.deleteMany({
      where: {
        roleId: role.id,
        permissionId: { notIn: targetPermIds },
      },
    });

    const rolePermRows = targetPermIds.map((permissionId) => ({
      roleId: role.id,
      permissionId,
    }));

    if (rolePermRows.length > 0) {
      await prisma.rolePermission.createMany({
        data: rolePermRows,
        skipDuplicates: true,
      });
    }
  }

  console.log("Seeding default institute, multi-branch centres, and academic year...");
  const institute = await prisma.institute.upsert({
    where: { code: "TAKSHASHILA" },
    update: {
      name: "Takshashila Academy of Civil & Competitive Studies",
      shortName: "Takshashila Academy",
      email: "admissions@takshashila-academy.example",
      phone: "+91 80 4123 7890",
      website: "https://takshashila-academy.example",
      isActive: true,
    },
    create: {
      code: "TAKSHASHILA",
      name: "Takshashila Academy of Civil & Competitive Studies",
      shortName: "Takshashila Academy",
      email: "admissions@takshashila-academy.example",
      phone: "+91 80 4123 7890",
      website: "https://takshashila-academy.example",
      isActive: true,
    },
  });

  const branches = [
    {
      code: "BLR-MAIN",
      name: "Bengaluru Central Campus (HQ)",
      city: "Bengaluru",
      state: "Karnataka",
      address: "No. 42, Academic Enclave, Vijayanagar 2nd Stage, Bengaluru – 560040",
      phone: "+91 80 4123 7890",
      email: "bengaluru@takshashila-academy.example",
      isHeadquarters: true,
    },
    {
      code: "DEL-ORN",
      name: "New Delhi Academic Centre",
      city: "New Delhi",
      state: "Delhi",
      address: "Plot 18, Institutional Block, Old Rajinder Nagar, New Delhi – 110060",
      phone: "+91 11 4567 3210",
      email: "delhi@takshashila-academy.example",
      isHeadquarters: false,
    },
    {
      code: "HYD-ASH",
      name: "Hyderabad Study Centre",
      city: "Hyderabad",
      state: "Telangana",
      address: "3rd Floor, Vidya Bhavan, Ashok Nagar Crossroads, Hyderabad – 500020",
      phone: "+91 40 2765 4321",
      email: "hyderabad@takshashila-academy.example",
      isHeadquarters: false,
    },
  ];

  let hqBranchId: string | null = null;
  for (const branch of branches) {
    const saved = await prisma.branch.upsert({
      where: {
        instituteId_code: {
          instituteId: institute.id,
          code: branch.code,
        },
      },
      update: {
        name: branch.name,
        city: branch.city,
        state: branch.state,
        address: branch.address,
        phone: branch.phone,
        email: branch.email,
        isHeadquarters: branch.isHeadquarters,
        isActive: true,
      },
      create: {
        instituteId: institute.id,
        code: branch.code,
        name: branch.name,
        city: branch.city,
        state: branch.state,
        address: branch.address,
        phone: branch.phone,
        email: branch.email,
        isHeadquarters: branch.isHeadquarters,
        isActive: true,
      },
    });
    if (branch.isHeadquarters) {
      hqBranchId = saved.id;
    }
  }

  const currentYear = await prisma.academicYear.upsert({
    where: {
      instituteId_code: {
        instituteId: institute.id,
        code: "2026-27",
      },
    },
    update: {
      name: "Academic Session 2026–27",
      startDate: new Date("2026-04-01T00:00:00.000Z"),
      endDate: new Date("2027-03-31T00:00:00.000Z"),
      isCurrent: true,
      isActive: true,
    },
    create: {
      instituteId: institute.id,
      code: "2026-27",
      name: "Academic Session 2026–27",
      startDate: new Date("2026-04-01T00:00:00.000Z"),
      endDate: new Date("2027-03-31T00:00:00.000Z"),
      isCurrent: true,
      isActive: true,
    },
  });

  console.log("Seeding master courses and initial batches...");
  const courseSeed = [
    {
      code: "UPSC-GS-2027",
      title: "UPSC CSE GS Prelims-cum-Mains Integrated",
      vertical: "UPSC CSE",
      durationMonths: 12,
    },
    {
      code: "PSC-FND-2027",
      title: "State PSC Integrated Foundation",
      vertical: "State PSC",
      durationMonths: 10,
    },
    {
      code: "SSC-CGL-2027",
      title: "SSC CGL & CHSL Tier I + II Comprehensive",
      vertical: "SSC & Railways",
      durationMonths: 6,
    },
    {
      code: "BNK-PO-2027",
      title: "Banking (IBPS / SBI PO & Clerk) Mastery",
      vertical: "Banking & Insurance",
      durationMonths: 5,
    },
    {
      code: "DEF-CDS-2027",
      title: "Defence CDS / NDA / AFCAT Officer Batch",
      vertical: "Defence",
      durationMonths: 6,
    },
  ];

  const courseIdByCode = new Map<string, string>();
  for (const c of courseSeed) {
    const savedCourse = await prisma.course.upsert({
      where: {
        instituteId_code: {
          instituteId: institute.id,
          code: c.code,
        },
      },
      update: {
        title: c.title,
        vertical: c.vertical,
        durationMonths: c.durationMonths,
        isActive: true,
      },
      create: {
        instituteId: institute.id,
        code: c.code,
        title: c.title,
        vertical: c.vertical,
        durationMonths: c.durationMonths,
        isActive: true,
      },
    });
    courseIdByCode.set(c.code, savedCourse.id);
  }

  const allBranches = await prisma.branch.findMany({
    where: { instituteId: institute.id, isActive: true },
  });

  for (const br of allBranches) {
    const upscCourseId = courseIdByCode.get("UPSC-GS-2027");
    const sscCourseId = courseIdByCode.get("SSC-CGL-2027");
    if (upscCourseId) {
      await prisma.batch.upsert({
        where: {
          instituteId_code: {
            instituteId: institute.id,
            code: `${br.code}-UPSC-M1`,
          },
        },
        update: { isActive: true },
        create: {
          instituteId: institute.id,
          branchId: br.id,
          courseId: upscCourseId,
          academicYearId: currentYear.id,
          code: `${br.code}-UPSC-M1`,
          name: `${br.city} UPSC Morning Batch 01`,
          shift: "MORNING",
          maxCapacity: 45,
          isActive: true,
        },
      });
    }
    if (sscCourseId) {
      await prisma.batch.upsert({
        where: {
          instituteId_code: {
            instituteId: institute.id,
            code: `${br.code}-SSC-A1`,
          },
        },
        update: { isActive: true },
        create: {
          instituteId: institute.id,
          branchId: br.id,
          courseId: sscCourseId,
          academicYearId: currentYear.id,
          code: `${br.code}-SSC-A1`,
          name: `${br.city} SSC Afternoon Batch 01`,
          shift: "AFTERNOON",
          maxCapacity: 60,
          isActive: true,
        },
      });
    }

    for (const scopeKey of [`ADM:2026:${br.code}`, `EMP:${br.code}`]) {
      await prisma.numberSequence.upsert({
        where: {
          instituteId_scopeKey: {
            instituteId: institute.id,
            scopeKey,
          },
        },
        update: {},
        create: {
          instituteId: institute.id,
          scopeKey,
          lastValue: 0,
        },
      });
    }
  }

  // Optional Super Admin bootstrap when Supabase auth UID & email are provided via env
  const bootstrapAuthUid = process.env.SEED_SUPER_ADMIN_AUTH_UID?.trim();
  const bootstrapEmail = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const bootstrapName =
    process.env.SEED_SUPER_ADMIN_NAME?.trim() || "System Super Admin";

  if (bootstrapAuthUid && bootstrapEmail) {
    const superAdminRole = await prisma.role.findUnique({
      where: { code: "SUPER_ADMIN" },
    });
    const user = await prisma.user.upsert({
      where: { authUserId: bootstrapAuthUid },
      update: {
        email: bootstrapEmail,
        fullName: bootstrapName,
        status: "ACTIVE",
        defaultBranchId: hqBranchId,
      },
      create: {
        authUserId: bootstrapAuthUid,
        instituteId: institute.id,
        defaultBranchId: hqBranchId,
        email: bootstrapEmail,
        fullName: bootstrapName,
        status: "ACTIVE",
      },
    });

    if (superAdminRole) {
      const existingAssignment = await prisma.userRoleAssignment.findFirst({
        where: {
          userId: user.id,
          roleId: superAdminRole.id,
          instituteId: institute.id,
          branchId: null,
        },
      });
      if (!existingAssignment) {
        await prisma.userRoleAssignment.create({
          data: {
            userId: user.id,
            roleId: superAdminRole.id,
            instituteId: institute.id,
            branchId: null,
            isActive: true,
          },
        });
      }
    }
    console.log(`Bootstrapped SUPER_ADMIN user: ${bootstrapEmail}`);
  } else {
    console.log(
      "Note: Set SEED_SUPER_ADMIN_AUTH_UID and SEED_SUPER_ADMIN_EMAIL in .env.local to link an initial SUPER_ADMIN user during seed."
    );
  }

  console.log("Database seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
