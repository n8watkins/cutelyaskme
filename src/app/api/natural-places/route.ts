import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { sanitizePlanId } from "@/lib/api-limits";
import { askGeocoder } from "@/lib/geocoder";
import { searchOpenMap } from "@/lib/place-search";

export async function GET(request: NextRequest) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ venues: [] }, { status: 401 });

  const { searchParams } = request.nextUrl;
  const activity = searchParams.get("activity")?.trim(); // "park" | "viewpoint" | "stargazing"
  const location = searchParams.get("location")?.trim();
  const radius = Math.min(parseInt(searchParams.get("radius") ?? "8000", 10), 100000);
  const planId = sanitizePlanId(searchParams.get("plan"));

  if (!activity || !location) {
    return NextResponse.json({ venues: [] });
  }

  // Geocode location string → lat/lng via Nominatim
  let lat: number;
  let lng: number;

  const latLngMatch = /^(-?\d+\.?\d*),\s*(-?\d+\.?\d*)$/.exec(location);
  if (latLngMatch) {
    lat = parseFloat(latLngMatch[1]);
    lng = parseFloat(latLngMatch[2]);
  } else {
    try {
      const found = await askGeocoder<{ lat: string; lon: string }[]>("search", { q: location, limit: "1" });
      if (!found?.[0]) return NextResponse.json({ venues: [] });
      lat = parseFloat(found[0].lat);
      lng = parseFloat(found[0].lon);
    } catch {
      return NextResponse.json({ venues: [] });
    }
  }

  const venues = await searchOpenMap({
    kind: activity,
    around: { center: { lat, lng }, meters: radius },
    planId,
  });
  return NextResponse.json({ venues: Array.isArray(venues) ? venues : [] });
}
