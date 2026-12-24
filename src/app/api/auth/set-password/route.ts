import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireAuth } from "@/lib/http";
import { passwordSchema, setUserPassword } from "@/services/auth";

const bodySchema = z.object({
  password: passwordSchema,
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const body = bodySchema.parse(await req.json());
    await setUserPassword(auth.user._id, body.password);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
