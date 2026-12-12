import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    "/erp/:path*",
    "/portal/:path*",
    "/api/erp/:path*",
    "/login",
    "/forgot-password",
    "/reset-password",
  ],
};
