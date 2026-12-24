import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import { getProfile, profileInputSchema, upsertProfile } from "@/services/profile";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const profile = await getProfile(auth.user._id);
    return NextResponse.json({ profile });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const body = profileInputSchema.parse(await req.json());
    const profile = await upsertProfile(auth.user._id, body);
    return NextResponse.json({ profile });
  } catch (err) {
    return jsonError(err);
  }
}
