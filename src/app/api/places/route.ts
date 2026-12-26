import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { sanitizePlanId } from "@/lib/api-limits";
import { searchGoogle } from "@/lib/place-search";

export async function GET(request: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ venues: [] }, { status: 401 });
  }

  if (!process.env.GOOGLE_PLACES_API_KEY) {
    return NextResponse.json({ venues: [] });
  }

  const { searchParams } = request.nextUrl;
  const q = searchParams.get("q")?.trim();
  const location = searchParams.get("location")?.trim();
  const radius = Math.min(parseInt(searchParams.get("radius") ?? "8000", 10), 40000);
  const offset = Math.max(0, parseInt(searchParams.get("offset") ?? "0", 10));
  const limit = Math.min(Math.max(1, parseInt(searchParams.get("limit") ?? "5", 10)), 10);
  // Optional per-stop price level (C3): 1-4, mapped to Google priceLevels.
  const priceRaw = parseInt(searchParams.get("price") ?? "0", 10);
  const price = priceRaw >= 1 && priceRaw <= 4 ? priceRaw : null;
  // Bias circle: the map's search center, so "coffee" near a dragged pin
  // means that pin, not whatever Google geocodes the location text to.
  const lat = parseFloat(searchParams.get("lat") ?? "");
  const lng = parseFloat(searchParams.get("lng") ?? "");
  const bias = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  // Attribute this search to the date plan being built (usage analytics).
  const planId = sanitizePlanId(searchParams.get("plan"));

  if (!q || !location) {
    return NextResponse.json({ venues: [] });
  }

  const biasKey = bias ? `${bias.lat.toFixed(3)},${bias.lng.toFixed(3)}` : "none";
  const pool = await searchGoogle({
    cacheKey: `gp:${q.toLowerCase()}:${location.toLowerCase()}:r${radius}:b${biasKey}:p${price ?? "any"}`,
    userId,
    words: `${q} near ${location}`,
    around: bias && { center: bias, meters: radius },
    price,
    planId,
  });

  if (pool === "out of budget") {
    return NextResponse.json({ venues: [], hasMore: false }, { status: 429 });
  }
  if (pool === "failed") {
    return NextResponse.json({ venues: [], hasMore: false });
  }
  return NextResponse.json({
    venues: pool.slice(offset, offset + limit),
    hasMore: offset + limit < pool.length,
  });
}
