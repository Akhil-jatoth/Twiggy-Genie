import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import {
  listFavoriteAlerts,
  upsertFavoriteAlert,
  upsertFavoriteAlertSchema,
} from "@/services/favorites";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const alerts = await listFavoriteAlerts(auth.user._id);
    return NextResponse.json({ alerts });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const body = upsertFavoriteAlertSchema.parse(await req.json());
    const result = await upsertFavoriteAlert(
      auth.user._id,
      auth.user.email,
      body
    );
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
