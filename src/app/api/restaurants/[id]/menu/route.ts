import { NextRequest, NextResponse } from "next/server";
import { getAuthFromRequest, jsonError } from "@/lib/http";
import { ALLERGENS, type Allergen } from "@/lib/constants";
import { getMenu } from "@/services/commerce";

function parseBool(val: string | null): boolean | undefined {
  if (val === "true" || val === "1") return true;
  if (val === "false" || val === "0") return false;
  return undefined;
}

function parseNum(val: string | null): number | undefined {
  if (val === null || val === "") return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthFromRequest(req);
    const { id } = await context.params;
    const sp = req.nextUrl.searchParams;

    const excludeAllergens = (sp.get("excludeAllergens") || "")
      .split(",")
      .map((s) => s.trim())
      .filter((s): s is Allergen => (ALLERGENS as readonly string[]).includes(s));

    const menu = await getMenu(auth?.user._id ?? null, {
      restaurantId: id,
      veg: parseBool(sp.get("veg")),
      jainOnly: parseBool(sp.get("jainOnly")),
      maxPrice: parseNum(sp.get("maxPrice")),
      maxSpice: parseNum(sp.get("maxSpice")),
      minSpice: parseNum(sp.get("minSpice")),
      excludeAllergens: excludeAllergens.length > 0 ? excludeAllergens : undefined,
      query: sp.get("query") || sp.get("q") || undefined,
    });

    return NextResponse.json(menu);
  } catch (err) {
    return jsonError(err);
  }
}
