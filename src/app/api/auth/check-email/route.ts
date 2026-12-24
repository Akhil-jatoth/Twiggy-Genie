import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/http";
import { checkEmailAccount, emailSchema } from "@/services/auth";

const bodySchema = z.object({
  email: emailSchema,
});

export async function POST(req: NextRequest) {
  try {
    const body = bodySchema.parse(await req.json());
    const result = await checkEmailAccount(body.email);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
