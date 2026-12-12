import { NextResponse } from "next/server";
import { enquirySchema } from "@/lib/validations/enquiry";

const MAX_ENQUIRY_BYTES = 16 * 1024;
const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.includes("application/json")) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "UNSUPPORTED_MEDIA_TYPE",
            message: "Content-Type must be application/json.",
          },
        },
        { status: 415, headers: NO_STORE_HEADERS }
      );
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_ENQUIRY_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "PAYLOAD_TOO_LARGE",
            message: "Request payload exceeds the maximum permitted size.",
          },
        },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid JSON request body.",
          },
        },
        { status: 400 }
      );
    }

    // Silent drop for honeypot bot submissions
    if (typeof (body as Record<string, unknown>).website === "string" && (body as Record<string, string>).website.length > 0) {
      return NextResponse.json(
        {
          ok: true,
          data: {
            referenceId: "ENQ-FILTERED",
            persistedToDatabase: false,
            mode: "validation-only",
          },
        },
        { status: 200 }
      );
    }

    const parsed = enquirySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Please check the highlighted form fields.",
            fieldErrors: parsed.error.flatten().fieldErrors,
          },
        },
        { status: 400 }
      );
    }

    const referenceId = `ENQ-${Date.now().toString(36).toUpperCase()}`;

    // Honest Stage 1 response: validates server-side without falsely claiming PostgreSQL persistence
    return NextResponse.json(
      {
        ok: true,
        data: {
          referenceId,
          receivedAt: new Date().toISOString(),
          persistedToDatabase: false,
          mode: "stage-1-validated",
          applicantSummary: {
            fullName: parsed.data.fullName,
            targetExam: parsed.data.targetExam,
            preferredBranch: parsed.data.preferredBranch,
          },
        },
        message:
          "Enquiry validated by the admissions endpoint. Connect PostgreSQL/Prisma in the backend stage to persist enquiries permanently.",
      },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Unable to process your enquiry right now. Please try again.",
        },
      },
      { status: 500 }
    );
  }
}
