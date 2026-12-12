import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import {
  hasPlaceholderValue,
  validateDatabaseUrl,
  type EnvValidationStatus,
} from "../src/lib/db/status";
import {
  REQUIRED_ENUMS,
  REQUIRED_TABLES,
  runDatabaseVerification,
} from "../src/lib/db/verification";

function loadEnvFileIfPresent(fileName: string) {
  const fullPath = path.resolve(process.cwd(), fileName);
  if (!fs.existsSync(fullPath)) return;

  const content = fs.readFileSync(fullPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    if (!key || process.env[key] !== undefined) continue;

    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function getSupabaseEnvStatus(key: string): EnvValidationStatus {
  const val = process.env[key]?.trim();
  if (!val) return "MISSING";
  if (hasPlaceholderValue(val)) return "PLACEHOLDER";
  if (key === "NEXT_PUBLIC_SUPABASE_URL") {
    try {
      const parsed = new URL(val);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return "INVALID";
      }
    } catch {
      return "INVALID";
    }
  }
  return "SET";
}

async function checkPrivateBucketHttp(
  supabaseUrl: string,
  serviceRoleKey: string,
  bucketName: string
): Promise<{ ok: boolean; statusText: string }> {
  try {
    const endpoint = new URL("/storage/v1/bucket", supabaseUrl).toString();
    const res = await fetch(endpoint, {
      method: "GET",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
    });

    if (!res.ok) {
      return {
        ok: false,
        statusText: `HTTP ${res.status} (${res.statusText || "Storage API error"})`,
      };
    }

    const buckets = (await res.json()) as Array<{
      id?: string;
      name?: string;
      public?: boolean;
    }>;
    const found = buckets.find(
      (b) => b.name === bucketName || b.id === bucketName
    );
    if (!found) {
      return { ok: false, statusText: "MISSING" };
    }
    return {
      ok: true,
      statusText: found.public ? "EXISTS (WARNING: public=true)" : "EXISTS (private)",
    };
  } catch (err) {
    return {
      ok: false,
      statusText: `FAILED (${err instanceof Error ? err.message : "Network error"})`,
    };
  }
}

async function main() {
  loadEnvFileIfPresent(".env");
  loadEnvFileIfPresent(".env.local");

  const nodeMajor = Number(process.versions.node.split(".")[0] ?? "0");
  if (nodeMajor > 0 && nodeMajor < 22) {
    console.warn(
      `[Runtime Notice] Node.js v${process.versions.node} detected. @supabase/supabase-js requires native WebSocket (Node.js 22 LTS+) for RealtimeClient; upgrade to Node.js 22 LTS for full Next.js + Supabase SSR runtime compatibility.`
    );
  }

  const dbCheck = validateDatabaseUrl(process.env.DATABASE_URL, "DATABASE_URL");
  const directCheck = validateDatabaseUrl(process.env.DIRECT_URL, "DIRECT_URL");
  const urlStatus = getSupabaseEnvStatus("NEXT_PUBLIC_SUPABASE_URL");
  const anonStatus = getSupabaseEnvStatus("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const serviceStatus = getSupabaseEnvStatus("SUPABASE_SERVICE_ROLE_KEY");

  console.log("=== Environment Variable Status (values redacted) ===");
  console.log(`- DATABASE_URL: ${dbCheck.status}`);
  console.log(`- DIRECT_URL: ${directCheck.status}`);
  console.log(`- NEXT_PUBLIC_SUPABASE_URL: ${urlStatus}`);
  console.log(`- NEXT_PUBLIC_SUPABASE_ANON_KEY: ${anonStatus}`);
  console.log(`- SUPABASE_SERVICE_ROLE_KEY: ${serviceStatus}`);

  const envDiagnostics: string[] = [];
  if (dbCheck.diagnostic) envDiagnostics.push(dbCheck.diagnostic);
  if (directCheck.diagnostic) envDiagnostics.push(directCheck.diagnostic);
  if (urlStatus !== "SET") {
    envDiagnostics.push(`NEXT_PUBLIC_SUPABASE_URL is ${urlStatus}.`);
  }
  if (anonStatus !== "SET") {
    envDiagnostics.push(`NEXT_PUBLIC_SUPABASE_ANON_KEY is ${anonStatus}.`);
  }
  if (serviceStatus !== "SET") {
    envDiagnostics.push(`SUPABASE_SERVICE_ROLE_KEY is ${serviceStatus}.`);
  }

  if (envDiagnostics.length > 0) {
    console.log("\n=== Configuration Diagnostics ===");
    for (const msg of envDiagnostics) {
      console.log(`- ${msg}`);
    }
  }

  console.log("\n=== PostgreSQL & Prisma Schema Verification ===");
  if (!dbCheck.valid) {
    console.log("- Configured: false");
    console.log("- Connected:  false (skipped connection because DATABASE_URL is invalid/placeholder)");
    process.exitCode = 1;
  } else {
    const prisma = new PrismaClient({ log: ["error"] });
    try {
      const report = await runDatabaseVerification(prisma);
      console.log(`- Configured: ${report.configured}`);
      console.log(`- Connected:  ${report.connected}`);
      console.log(
        `- Tables:     ${REQUIRED_TABLES.length - report.missingTables.length}/${REQUIRED_TABLES.length} present`
      );
      console.log(
        `- Enums:      ${REQUIRED_ENUMS.length - report.missingEnums.length}/${REQUIRED_ENUMS.length} present`
      );

      if (report.missingTables.length > 0) {
        console.log(`- Missing Tables: ${report.missingTables.join(", ")}`);
      }
      if (report.missingEnums.length > 0) {
        console.log(`- Missing Enums:  ${report.missingEnums.join(", ")}`);
      }

      if (report.counts) {
        console.log("\n=== Seed Prerequisite Counts ===");
        console.log(JSON.stringify(report.counts, null, 2));
        console.log(`- Seed Prerequisites Ready: ${report.seedPrerequisitesOk}`);
        if (report.counts.users === 0) {
          console.log(
            "- Super Admin User: Not linked yet (follow step 3 in supabase/manual-setup/03_storage_and_super_admin.sql)."
          );
        }
      }

      if (report.errorMessage) {
        console.error(`\nVerification diagnostic: ${report.errorMessage}`);
      }

      if (
        !report.configured ||
        !report.connected ||
        report.missingTables.length > 0 ||
        report.missingEnums.length > 0 ||
        !report.seedPrerequisitesOk
      ) {
        process.exitCode = 1;
      }
    } finally {
      await prisma.$disconnect();
    }
  }

  if (urlStatus === "SET" && serviceStatus === "SET") {
    const bucketName =
      process.env.SUPABASE_PRIVATE_BUCKET || "private-institute-docs";
    const storageRes = await checkPrivateBucketHttp(
      process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
      bucketName
    );
    console.log(`\n- Private Bucket '${bucketName}': ${storageRes.statusText}`);
    if (!storageRes.ok) {
      process.exitCode = 1;
    }
  }

  if (!process.exitCode) {
    console.log("\nDatabase verification PASSED.");
  }
}

main().catch((err) => {
  console.error("Verification failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
