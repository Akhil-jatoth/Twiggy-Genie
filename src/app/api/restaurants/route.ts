import { NextRequest, NextResponse } from "next/server";
import { getAuthFromRequest, jsonError } from "@/lib/http";
import { CITIES, ALLERGENS, type Allergen, type City } from "@/lib/constants";
import { searchRestaurants } from "@/services/commerce";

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

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthFromRequest(req);
    const sp = req.nextUrl.searchParams;

    const rawCity = sp.get("city");
    const city =
      rawCity && (CITIES as readonly string[]).includes(rawCity)
        ? (rawCity as City)
        : undefined;

    const excludeAllergens = (sp.get("excludeAllergens") || "")
      .split(",")
      .map((s) => s.trim())
      .filter((s): s is Allergen => (ALLERGENS as readonly string[]).includes(s));

    const restaurants = await searchRestaurants(auth?.user._id ?? null, {
      city,
      query: sp.get("query") || sp.get("q") || undefined,
      cuisine: sp.get("cuisine") || undefined,
      veg: parseBool(sp.get("veg")),
      jainOnly: parseBool(sp.get("jainOnly")),
      maxPrice: parseNum(sp.get("maxPrice")),
      minRating: parseNum(sp.get("minRating")),
      maxEta: parseNum(sp.get("maxEta")),
      maxSpice: parseNum(sp.get("maxSpice")),
      excludeAllergens: excludeAllergens.length > 0 ? excludeAllergens : undefined,
      openOnly: parseBool(sp.get("openOnly")) ?? true,
      limit: parseNum(sp.get("limit")) ?? 15,
    });

    return NextResponse.json({ restaurants, count: restaurants.length });
  } catch (err) {
    return jsonError(err);
  }
}
