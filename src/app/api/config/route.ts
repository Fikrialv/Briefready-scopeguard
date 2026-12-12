import { NextResponse } from "next/server";
import { modelName, verifyEnabled } from "@/lib/server/pipeline";

export const dynamic = "force-dynamic";

/** Non-secret status only. */
export function GET() {
  return NextResponse.json({ configured: !!process.env.GROQ_API_KEY?.trim(), model: modelName(), verify: verifyEnabled() });
}
