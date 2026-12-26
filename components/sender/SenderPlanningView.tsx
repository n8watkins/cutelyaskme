"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { plannerErrorMessage, readServerMessage } from "@/lib/planner-errors";
import { formatStopList, stopsMissingVenues } from "@/lib/share-readiness";
import { useEffect, useMemo, useRef, useState } from "react";
import SunCalc from "suncalc";
import { parseTimeToMinutes, formatTime, formatDuration } from "@/lib/datetime";
import {
  buildGCalLinks,
  buildICS,
  CALENDAR_MODE_KEY,
  type CalendarMode,
  type CalendarStop,
} from "@/lib/calendar";
import {
  DEFAULT_SETTINGS,
  legacySettingsPatch,
  MAP_ZOOM_MODE_KEY,
  type MapZoomMode,
  type UserSettings,
} from "@/lib/settings";
import { sunWarning } from "@/lib/sun";
import { suggestOrder } from "@/lib/schedule";
import { haversineMiles, formatMiles, type LatLng } from "@/lib/geo";
import {
  formatLeg,
  formatLegDuration,
  legInfoForMode,
  METERS_PER_MILE,
  type LegInfo,
  type LegMode,
  type RouteLeg,
  legKey,
  legKeyFromId,
} from "@/lib/route-legs";
import { buildLegNavUrl, buildRouteNavUrl, navTravelMode, type NavStop } from "@/lib/nav-links";
import { dayIndexFromDate, formatDayHours, openBadge, type VenueDetails } from "@/lib/hours";
import { forecastEmoji, type DayForecast } from "@/lib/weather";
import { KIND_ICONS, type SavedAddress } from "@/components/SavedAddresses";
import { LocationAutocomplete } from "@/components/LocationAutocomplete";
import { ENTREE_STOP_KEY, type PlanStopSelection } from "@/lib/plan-stops";

type Waypoint = { label: string; lat: number; lng: number };
// Why a venue search failed: expired session vs. anything else.
type VenueErrorKind = "auth" | "generic";
import type { Venue } from "@/lib/venues";
import {
  ACTIVITY_ICONS,
  ACTIVITY_PLACE_QUERY,
  DEFAULT_STOP_DURATIONS,
  NATURAL_PLACE_ACTIVITIES,
  NO_VENUE_ACTIVITIES,
  PRICE_LABELS,
} from "@/lib/venues";

const DateMap = dynamic(
  () => import("./DateMap").then((m) => m.DateMap),
  { ssr: false, loading: () => <div className="h-full w-full rounded-[20px] bg-[#ffd6e8]/30 animate-pulse" /> },
);

const DRESS_VIBE_LABELS: Record<string, string> = {
  casual: "🧢 Keep it casual",
  "casual-cute": "🌸 Casual but cute",
  "dress-up": "👗 Ready to dress up",
  "match-you": "✨ Match whatever",
};

const DURATION_OPTIONS = [
  { label: "30m", value: 30 },
  { label: "45m", value: 45 },
  { label: "1h", value: 60 },
  { label: "1.5h", value: 90 },
  { label: "2h", value: 120 },
  { label: "3h", value: 180 },
];

/** Some ideas take a length of their own, like a movie. It's then one of the choices. */
function durationOptions(minutes: number) {
  if (DURATION_OPTIONS.some(({ value }) => value === minutes)) return DURATION_OPTIONS;
  return [...DURATION_OPTIONS, { label: formatDuration(minutes), value: minutes }].sort((a, b) => a.value - b.value);
}

const ENTREE_KEY = ENTREE_STOP_KEY;
const PAGE_SIZE = 5;

type PlanData = {
  selectedDate: string | null;
  selectedDateLabel: string | null;
  selectedTime: string | null;
  selectedTimeLabel: string | null;
  selectedEntree: string | null;
  selectedActivities: string[];
  dressVibe: string | null;
  recipientName: string;
  location: string | null;
  selectedEntreeVenue: Venue | null;
  selectedActivityVenues: Record<string, Venue>;
  startPoint: Waypoint | null;
  pickupPoint: Waypoint | null;
  legModes: Record<string, LegMode>;
  stopOrder?: string[];
  stopDurations?: Record<string, number>;
  stopTravelMinutes?: Record<string, number>;
};

type TimelineStop = {
  key: string;
  label: string;
  icon: string;
  startMinutes: number;
  endMinutes: number;
  venue: Venue | null;
};

function buildStops(plan: PlanData): string[] {
  const hasEntree = !!plan.selectedEntree && plan.selectedEntree !== "Surprise me";
  const defaultOrder = [...plan.selectedActivities, ...(hasEntree ? [ENTREE_KEY] : [])];
  const available = new Set(defaultOrder);
  const requested = (plan.stopOrder ?? []).filter((key) => available.delete(key));
  return [...requested, ...defaultOrder.filter((key) => available.delete(key))];
}

function buildStopDurations(plan: PlanData): Record<string, number> {
  return Object.fromEntries(
    buildStops(plan).map((key) => [
      key,
      plan.stopDurations?.[key] ?? DEFAULT_STOP_DURATIONS[key] ?? 60,
    ]),
  );
}


// Trigger a browser download of an .ics file (content built by lib/calendar).
function downloadICSFile(ics: string) {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "date-night.ics";
  a.click();
  URL.revokeObjectURL(url);
}

// Fire-and-forget persistence for in-planner preference toggles (zoom mode,
// calendar mode). The local UI state is already updated by the caller —
// failures just mean the pref doesn't stick across devices.
function patchSettings(patch: Partial<UserSettings>) {
  fetch("/api/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  }).catch(() => {});
}

export function SenderPlanningView({
  planId,
  plan,
  settings = DEFAULT_SETTINGS,
  settingsPersisted = true,
  shared = null,
}: {
  planId: string;
  plan: PlanData;
  /**
   * Set once the plan was shared or locked in as a surprise. The server
   * freezes confirmed plans, so the planner turns read-only instead of
   * offering edits that can only fail.
   */
  shared?: { mode: "share" | "surprise"; confirmedAt: string } | null;
  /** B4: the sender's saved settings; defaults when rendered without them. */
  settings?: UserSettings;
  /** False when the user has no settings row yet → legacy `ca:` prefs migrate up once. */
  settingsPersisted?: boolean;
}) {
  const router = useRouter();
  const [stopOrder, setStopOrder] = useState<string[]>(() => buildStops(plan));
  const [activityVenues, setActivityVenues] = useState<Record<string, Venue>>(plan.selectedActivityVenues);
  const [entreeVenue, setEntreeVenue] = useState<Venue | null>(plan.selectedEntreeVenue);

  const [venueResults, setVenueResults] = useState<Record<string, Venue[]>>({});
  const [venueLoading, setVenueLoading] = useState<Record<string, boolean>>({});
  const [venueOffset, setVenueOffset] = useState<Record<string, number>>({});
  const [venueHasMore, setVenueHasMore] = useState<Record<string, boolean>>({});
  // Whether a stop has been explicitly searched at the current center (C1) —
  // distinguishes "not searched yet" from "searched, came up empty".
  const [venueSearched, setVenueSearched] = useState<Record<string, boolean>>({});
  // Per-stop search failure: "auth" = session expired (401), "generic" =
  // anything else. Cleared at the start of the next explicit search — never
  // auto-retried (API frugality).
  const [venueError, setVenueError] = useState<Record<string, VenueErrorKind | null>>({});

  // B3/B4: the search radius (meters, as a string for the API) starts at the
  // user's configured default. Initial-value only — mid-session slider moves
  // are never reset by settings.
  const [radius, setRadius] = useState(() => String(settings.defaultRadiusMi * 1609));
  // C3: each stop carries its own price level (null = any) — tacos can be $
  // while dinner is $$$.
  const [stopPrices, setStopPrices] = useState<Record<string, number | null>>({});
  const [stopDurations, setStopDurations] = useState<Record<string, number>>(() =>
    buildStopDurations(plan),
  );

  // B2: the search defaults to the pickup point (where the date starts), then
  // falls back to the plan's location. Always overridable via the search box.
  const initialSearchLabel = plan.pickupPoint?.label ?? plan.location ?? "";
  const [searchLocation, setSearchLocation] = useState(initialSearchLabel);
  const [locationDraft, setLocationDraft] = useState(initialSearchLabel);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number } | null>(() =>
    plan.pickupPoint?.lat ? { lat: plan.pickupPoint.lat, lng: plan.pickupPoint.lng } : null,
  );
  const [pinMode, setPinMode] = useState(false);
  // Map wheel-zoom mode (A2) — owned by the user's settings (B4); the
  // in-planner toggle persists via PATCH /api/settings.
  const [zoomMode, setZoomMode] = useState<MapZoomMode>(settings.mapZoomMode);
  // E3: calendar export shape — also a setting. State lives up here (not in
  // CalendarMenu) so the legacy migration below can update it.
  const [calendarMode, setCalendarMode] = useState<CalendarMode>(settings.calendarMode);

  // One-time legacy migration (Task B): if the user has never saved settings
  // (no row → settingsPersisted=false), lift any old `ca:` localStorage prefs
  // up to the server so nobody's choices reset. Idempotent: a successful
  // PATCH creates the settings row, so every later load sees
  // settingsPersisted=true and skips this — once a row exists the server is
  // the source of truth and stale localStorage can never clobber it.
  useEffect(() => {
    if (settingsPersisted) return;
    void Promise.resolve().then(() => {
      let legacyZoom: string | null = null;
      let legacyCal: string | null = null;
      try {
        legacyZoom = localStorage.getItem(MAP_ZOOM_MODE_KEY);
        legacyCal = localStorage.getItem(CALENDAR_MODE_KEY);
      } catch {}
      const patch = legacySettingsPatch(settings, {
        mapZoomMode: legacyZoom,
        calendarMode: legacyCal,
      });
      if (!patch) return;
      // Apply locally first — the preference holds this session even if the
      // PATCH fails (it simply retries on the next planner load).
      if (patch.mapZoomMode) setZoomMode(patch.mapZoomMode);
      if (patch.calendarMode) setCalendarMode(patch.calendarMode);
      patchSettings(patch);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function changeZoomMode(mode: MapZoomMode) {
    setZoomMode(mode);
    // Keep mirroring the legacy key (the Settings page does too) so any
    // not-yet-migrated tab stays consistent.
    try {
      localStorage.setItem(MAP_ZOOM_MODE_KEY, mode);
    } catch {}
    patchSettings({ mapZoomMode: mode });
  }

  function changeCalendarMode(mode: CalendarMode) {
    setCalendarMode(mode);
    try {
      localStorage.setItem(CALENDAR_MODE_KEY, mode);
    } catch {}
    patchSettings({ calendarMode: mode });
  }
  // Mobile: let the map expand taller than its default drawer height (A1).
  const [mapExpanded, setMapExpanded] = useState(false);
  // A5: which stop is waiting for a map click to become its custom-pin venue.
  const [pickStopKey, setPickStopKey] = useState<string | null>(null);
  // C4/C5: per-venue hours + reviews, fetched on select (cached server-side).
  const [venueDetails, setVenueDetails] = useState<Record<string, VenueDetails | "loading" | "error">>({});
  // C7: today's outbound API call counts by service (places-search, routes, …).
  const [usage, setUsage] = useState<Record<string, number> | null>(null);
  const [notifyStatus, setNotifyStatus] = useState<"idle" | "loading" | "sent" | "error">("idle");
  const [notifyError, setNotifyError] = useState<string | null>(null);

  // Venues the sender has 👍'd on past dates, grouped by activity ("Places you loved").
  const [lovedByActivity, setLovedByActivity] = useState<Record<string, Venue[]>>({});
  const [showReminisce, setShowReminisce] = useState(false);
  // The stop whose recommendations are shown as red pins on the map.
  const [activeStopKey, setActiveStopKey] = useState<string | null>(() => buildStops(plan)[0] ?? null);

  // Saved addresses + start/pickup waypoints (your place → pick up your date → …).
  const [savedAddrs, setSavedAddrs] = useState<SavedAddress[]>([]);
  const [startPoint, setStartPoint] = useState<Waypoint | null>(plan.startPoint);
  const [pickupPoint, setPickupPoint] = useState<Waypoint | null>(plan.pickupPoint);

  // D3: per-leg drive/walk picks (persisted on the plan) + the fetched legs for
  // the current waypoint sequence. `signature` ties results to the node list
  // they were fetched for, so a venue swap never shows stale numbers.
  const [legModes, setLegModes] = useState<Record<string, LegMode>>(plan.legModes);
  const [travel, setTravel] = useState<{ signature: string; legs: RouteLeg[] } | null>(null);

  const hasFetched = useRef(false);

  function isNatural(key: string): boolean {
    return key in NATURAL_PLACE_ACTIVITIES;
  }

  function getStopQuery(key: string): string | null {
    if (key === ENTREE_KEY) {
      return plan.selectedEntree && plan.selectedEntree !== "Surprise me"
        ? `${plan.selectedEntree} restaurant`
        : null;
    }
    if (isNatural(key)) return key; // signal for Overpass routing
    if (NO_VENUE_ACTIVITIES.has(key)) return null;
    return ACTIVITY_PLACE_QUERY[key] ?? null;
  }

  function getSelectedVenue(key: string): Venue | null {
    return key === ENTREE_KEY ? entreeVenue : (activityVenues[key] ?? null);
  }

  function stopLabel(key: string): string {
    return key === ENTREE_KEY ? (plan.selectedEntree ?? "Food") : key;
  }

  // A5: a map click while picking becomes that stop's venue — a named custom
  // pin that saves/maps/exports like any other venue.
  async function handleMapPick(lat: number, lng: number) {
    const key = pickStopKey;
    if (!key) return;
    setPickStopKey(null);
    let address = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    try {
      const res = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`);
      if (res.ok) {
        const data = (await res.json()) as { label: string | null };
        if (data.label) address = data.label;
      }
    } catch {}
    selectVenue(key, {
      id: `custom-${Date.now()}`,
      name: `${stopLabel(key)} spot`,
      address,
      rating: 0,
      priceLevel: 1,
      lat,
      lng,
      source: "custom",
    });
  }

  async function fetchVenues(
    key: string,
    _query: string,
    radiusVal: string,
    loc: string,
    append = false,
    priceOverride?: number | null,
  ) {
    if (!loc.trim()) return;
    setVenueLoading((p) => ({ ...p, [key]: true }));
    setVenueError((p) => ({ ...p, [key]: null }));
    try {
      let url: string;
      if (isNatural(key)) {
        const type = NATURAL_PLACE_ACTIVITIES[key] ?? "park";
        url = `/api/natural-places?activity=${encodeURIComponent(type)}&location=${encodeURIComponent(loc)}&radius=${radiusVal}&plan=${encodeURIComponent(planId)}`;
      } else {
        const offset = append ? (venueOffset[key] ?? 0) : 0;
        const q = key === ENTREE_KEY
          ? `${plan.selectedEntree ?? ""} restaurant`
          : (ACTIVITY_PLACE_QUERY[key] ?? key);
        const price = priceOverride !== undefined ? priceOverride : (stopPrices[key] ?? null);
        // Bias the text search to the map's actual search center — otherwise
        // an ambiguous location label ("Silver Lake") can land in the wrong state.
        const biasParam = mapCenter ? `&lat=${mapCenter.lat}&lng=${mapCenter.lng}` : "";
        url = `/api/places?q=${encodeURIComponent(q)}&location=${encodeURIComponent(loc)}&radius=${radiusVal}&offset=${offset}&limit=${PAGE_SIZE}${price ? `&price=${price}` : ""}${biasParam}&plan=${encodeURIComponent(planId)}`;
      }

      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as { venues: Venue[]; hasMore?: boolean };
        const incoming = data.venues ?? [];
        const isPlaces = !isNatural(key);
        const offset = append && isPlaces ? (venueOffset[key] ?? 0) : 0;
        setVenueResults((p) => ({
          ...p,
          [key]: append && isPlaces ? [...(p[key] ?? []), ...incoming] : incoming,
        }));
        // The server knows the pool size; trust its hasMore over page-fullness.
        setVenueHasMore((p) => ({
          ...p,
          [key]: isPlaces && (data.hasMore ?? incoming.length === PAGE_SIZE),
        }));
        setVenueOffset((p) => ({ ...p, [key]: offset + incoming.length }));
        setVenueSearched((p) => ({ ...p, [key]: true }));
      } else if (res.status === 401) {
        // Clerk session expired mid-planning — tell the sender instead of
        // failing silently. No automatic retry/refetch.
        setVenueError((p) => ({ ...p, [key]: "auth" }));
      } else {
        setVenueError((p) => ({ ...p, [key]: "generic" }));
      }
    } catch {
      setVenueError((p) => ({ ...p, [key]: "generic" }));
    }
    setVenueLoading((p) => ({ ...p, [key]: false }));
    loadUsage();
  }

  // C1: results from a previous center/radius are stale — drop them so every
  // stop goes back to its explicit "Search spots" button. No automatic refetch.
  function clearResults() {
    setVenueResults({});
    setVenueOffset({});
    setVenueHasMore({});
    setVenueSearched({});
    setVenueError({});
  }

  // C1: re-fetch ONLY the stop that's already being searched (radius/price
  // refinements) — never the whole lineup.
  function refetchActive(radiusVal: string) {
    if (!activeStopKey) return;
    if (!(venueResults[activeStopKey]?.length)) return;
    const query = getStopQuery(activeStopKey);
    if (query) void fetchVenues(activeStopKey, query, radiusVal, searchLocation);
  }

  // C1: zero venue calls on load — only resolve the map center.
  useEffect(() => {
    if (hasFetched.current) return;
    hasFetched.current = true;
    // Pickup point already carries coords — only geocode when we don't have them.
    if (searchLocation && !plan.pickupPoint?.lat) void geocodeForward(searchLocation);
    loadUsage();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load the sender's saved addresses for the Start/Pickup quick-pick.
  useEffect(() => {
    let active = true;
    fetch("/api/addresses")
      .then((r) => (r.ok ? r.json() : { addresses: [] }))
      .then((data: { addresses?: SavedAddress[] }) => {
        if (!active) return;
        const addrs = data.addresses ?? [];
        setSavedAddrs(addrs);
        // B2 fallback: no pickup on the plan and no location → center the search
        // on the saved pickup (or home). No venue fetch — that stays on demand.
        if (!initialSearchLabel) {
          const fallback =
            addrs.find((a) => a.kind === "pickup" && a.lat != null) ??
            addrs.find((a) => a.kind === "home" && a.lat != null);
          if (fallback && fallback.lat != null && fallback.lng != null) {
            setMapCenter({ lat: fallback.lat, lng: fallback.lng });
            setLocationDraft(fallback.address);
            setSearchLocation(fallback.address);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load the sender's liked spots once, so the picker can recommend favorites.
  useEffect(() => {
    let active = true;
    fetch("/api/verdicts?liked=true")
      .then((r) => (r.ok ? r.json() : { verdicts: [] }))
      .then((data: { verdicts?: { activity: string | null; venue: Venue }[] }) => {
        if (!active) return;
        const grouped: Record<string, Venue[]> = {};
        for (const v of data.verdicts ?? []) {
          const key = v.activity ?? "__other__";
          (grouped[key] ??= []).push(v.venue);
        }
        setLovedByActivity(grouped);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);


  async function geocodeForward(loc: string) {
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(loc)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { lat: number | null; lng: number | null };
      if (data.lat != null && data.lng != null) setMapCenter({ lat: data.lat, lng: data.lng });
    } catch {}
  }

  async function applyLocation() {
    const loc = locationDraft.trim();
    if (!loc) return;
    setSearchLocation(loc);
    clearResults(); // old area's results are stale; stops re-search on demand
    await geocodeForward(loc);
  }

  function moveStop(index: number, dir: -1 | 1) {
    const next = [...stopOrder];
    const swap = index + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[index], next[swap]] = [next[swap], next[index]];
    setStopOrder(next);
  }

  function isPlacesVenue(v: Venue): boolean {
    return !v.source && !v.id.startsWith("osm-");
  }

  function loadUsage() {
    fetch("/api/usage")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { usage?: { service: string; today: number }[] } | null) => {
        if (d?.usage) {
          setUsage(Object.fromEntries(d.usage.map((u) => [u.service, u.today])));
        }
      })
      .catch(() => {});
  }

  async function loadDetails(venue: Venue) {
    if (!isPlacesVenue(venue) || venueDetails[venue.id]) return;
    setVenueDetails((p) => ({ ...p, [venue.id]: "loading" }));
    try {
      const res = await fetch(`/api/places/${encodeURIComponent(venue.id)}?plan=${encodeURIComponent(planId)}`);
      if (!res.ok) throw new Error();
      const data = (await res.json()) as VenueDetails;
      setVenueDetails((p) => ({ ...p, [venue.id]: data }));
    } catch {
      setVenueDetails((p) => ({ ...p, [venue.id]: "error" }));
    }
    loadUsage();
  }

  function selectVenue(key: string, venue: Venue | null) {
    if (key === ENTREE_KEY) {
      setEntreeVenue(venue);
    } else {
      setActivityVenues((p) => {
        const n = { ...p };
        if (venue) n[key] = venue;
        else delete n[key];
        return n;
      });
    }
    // C4: selecting a Places venue pulls its hours + reviews (server-cached 7-30d).
    if (venue) void loadDetails(venue);
  }

  function setDuration(key: string, minutes: number) {
    setStopDurations((p) => ({ ...p, [key]: minutes }));
  }

  // Compare against what the server last stored (the props on load, then
  // each successful save), so "saved" stays true after a save even when the
  // page does not refresh its props.
  const currentSnapshot = JSON.stringify([
    stopOrder,
    stopDurations,
    activityVenues,
    entreeVenue?.id ?? null,
    startPoint,
    pickupPoint,
    legModes,
  ]);
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    JSON.stringify([
      buildStops(plan),
      buildStopDurations(plan),
      plan.selectedActivityVenues,
      plan.selectedEntreeVenue?.id ?? null,
      plan.startPoint,
      plan.pickupPoint,
      plan.legModes,
    ]),
  );
  const isDirty = currentSnapshot !== savedSnapshot;
  const locked = shared !== null;
  // Every stop that happens somewhere needs a place before the plan can go out.
  const missingStops = stopsMissingVenues(
    stopOrder.map((key) => ({
      label: stopLabel(key),
      activity: key === ENTREE_KEY ? (plan.selectedEntree ?? "") : key,
      hasVenue: getSelectedVenue(key) !== null,
    })),
  );
  const readyToShare = missingStops.length === 0 && !isDirty;

  // Compute timeline — running accumulator via reduce (no render-time reassignment)
  const startOfDay = parseTimeToMinutes(plan.selectedTime);
  const timeline: TimelineStop[] = stopOrder.reduce<TimelineStop[]>((acc, key) => {
    const isEntree = key === ENTREE_KEY;
    const duration = stopDurations[key] ?? 60;
    const start = acc.length ? acc[acc.length - 1].endMinutes : startOfDay;
    acc.push({
      key,
      label: isEntree ? (plan.selectedEntree ?? "Food") : key,
      icon: isEntree ? "🍽️" : (ACTIVITY_ICONS[key] ?? "✨"),
      startMinutes: start,
      endMinutes: start + duration,
      venue: isEntree ? entreeVenue : (activityVenues[key] ?? null),
    });
    return acc;
  }, []);

  // D3: ordered route nodes — your place → pickup → each stop WITH a venue.
  // Stops without a venue are skipped (their leg spans to the next chosen one).
  const routeNodes = useMemo(() => {
    const nodes: { id: string; lat: number; lng: number }[] = [];
    if (startPoint?.lat) nodes.push({ id: "start", lat: startPoint.lat, lng: startPoint.lng });
    if (pickupPoint?.lat) nodes.push({ id: "pickup", lat: pickupPoint.lat, lng: pickupPoint.lng });
    for (const key of stopOrder) {
      const v = key === ENTREE_KEY ? entreeVenue : (activityVenues[key] ?? null);
      if (v) nodes.push({ id: key, lat: v.lat, lng: v.lng });
    }
    return nodes;
  }, [startPoint, pickupPoint, stopOrder, activityVenues, entreeVenue]);

  const routeSignature = useMemo(
    () => routeNodes.map((n) => `${n.id}:${n.lat.toFixed(4)},${n.lng.toFixed(4)}`).join("|"),
    [routeNodes],
  );

  // Fetch travel legs whenever the node sequence changes (server caches 30d,
  // so repeat views are free). Discrete user actions only — no debounce needed.
  useEffect(() => {
    if (routeNodes.length < 2) return;
    let active = true;
    const signature = routeSignature;
    fetch("/api/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ points: routeNodes.map(({ lat, lng }) => ({ lat, lng })), planId }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { legs?: RouteLeg[] } | null) => {
        if (active && d?.legs?.length === routeNodes.length - 1) {
          setTravel({ signature, legs: d.legs });
        }
        loadUsage();
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeSignature]);

  const travelLegs = travel?.signature === routeSignature ? travel.legs : null;

  // Incoming leg per destination node id ("pickup", stop keys…). D2 (projected
  // start times) and E3 (calendar travel buffers) read travel data from here.
  const legByDestination = useMemo(() => {
    const m: Record<string, { legKey: string; leg: RouteLeg }> = {};
    if (!travelLegs) return m;
    for (let i = 1; i < routeNodes.length; i++) {
      m[routeNodes[i].id] = {
        legKey: legKey(routeNodes[i - 1].id, routeNodes[i].id),
        leg: travelLegs[i - 1],
      };
    }
    return m;
  }, [travelLegs, routeNodes]);

  /** The leg into a node under the user's chosen mode (drive unless toggled). */
  function chosenLeg(
    destId: string,
  ): { legKey: string; mode: LegMode; info: LegInfo; leg: RouteLeg } | null {
    const entry = legByDestination[destId];
    if (!entry) return null;
    const mode: LegMode = legModes[entry.legKey] === "walk" && entry.leg.walk ? "walk" : "drive";
    return { legKey: entry.legKey, mode, info: legInfoForMode(entry.leg, mode), leg: entry.leg };
  }

  function pickLegMode(legKey: string, mode: LegMode) {
    setLegModes((p) => ({ ...p, [legKey]: mode }));
  }

  async function handlePinMove(lat: number, lng: number) {
    setMapCenter({ lat, lng });
    try {
      const res = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`);
      if (!res.ok) return;
      const data = (await res.json()) as { label: string | null };
      if (data.label) {
        setLocationDraft(data.label);
        setSearchLocation(data.label);
        clearResults(); // new center → stale results; search per stop on demand
      }
    } catch {}
  }

  async function handleNotify(mode: "share" | "surprise") {
    if (!readyToShare) return;
    setNotifyStatus("loading");
    setNotifyError(null);
    try {
      const res = await fetch(`/api/plans/${planId}/notify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (res.ok) {
        setNotifyStatus("sent");
        router.refresh(); // plan is now confirmed → the page re-renders it read-only
      } else {
        setNotifyStatus("error");
        setNotifyError(plannerErrorMessage("share", res.status, await readServerMessage(res)));
      }
    } catch {
      setNotifyStatus("error");
      setNotifyError(plannerErrorMessage("share", 0));
    }
  }

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    try {
      const stopSelection: Pick<
        PlanStopSelection,
        "stopOrder" | "stopDurations" | "stopTravelMinutes"
      > = {
        stopOrder,
        stopDurations,
        stopTravelMinutes: Object.fromEntries(
          stopOrder.map((key) => {
            const leg = chosenLeg(key);
            return [
              key,
              leg
                ? Math.round(leg.info.durationSec / 60)
                : (plan.stopTravelMinutes?.[key] ?? 0),
            ];
          }),
        ),
      };
      const res = await fetch(`/api/plans/${planId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedEntreeVenue: entreeVenue,
          selectedActivityVenues: activityVenues,
          startPoint,
          pickupPoint,
          activityOrder: stopOrder.filter((k) => k !== ENTREE_KEY),
          ...stopSelection,
          legModes,
        }),
      });
      if (res.ok) {
        setSavedSnapshot(currentSnapshot);
        const data = (await res.json().catch(() => null)) as { itineraryUpdated?: boolean } | null;
        // The plan page renders the itinerary server-side, so refresh to show the
        // version that was just regenerated from the chosen venues.
        if (data?.itineraryUpdated) router.refresh();
      } else {
        setSaveError(plannerErrorMessage("save", res.status, await readServerMessage(res)));
      }
    } catch {
      setSaveError(plannerErrorMessage("save", 0));
    } finally {
      setSaving(false);
    }
  }

  // Memoized so the array reference is stable across renders — otherwise the map
  // re-renders its stops on every keystroke and overrides the "search near" fly-to.
  const mapStops: (Venue | null)[] = useMemo(
    () => stopOrder.map((key) => (key === ENTREE_KEY ? entreeVenue : (activityVenues[key] ?? null))),
    [stopOrder, activityVenues, entreeVenue],
  );

  // Recommendation pins for the focused stop.
  const activeCandidates = useMemo(
    () => (activeStopKey ? (venueResults[activeStopKey] ?? []) : []),
    [activeStopKey, venueResults],
  );
  const activeSelectedId = activeStopKey ? (getSelectedVenue(activeStopKey)?.id ?? null) : null;

  // Map pins for start/pickup (only when geocoded).
  const waypoints = useMemo(
    () => [
      ...(startPoint && startPoint.lat
        ? [{ id: "start", label: startPoint.label, lat: startPoint.lat, lng: startPoint.lng, kind: "start" as const }]
        : []),
      ...(pickupPoint && pickupPoint.lat
        ? [{ id: "pickup", label: pickupPoint.label, lat: pickupPoint.lat, lng: pickupPoint.lng, kind: "pickup" as const }]
        : []),
    ],
    [startPoint, pickupPoint],
  );

  // Named nav stops per route node id ("start", "pickup", stop keys) for the
  // Google Maps deep links - same inputs and conditions as routeNodes.
  const navStopById = useMemo(() => {
    const m: Record<string, NavStop> = {};
    if (startPoint?.lat) m.start = { name: startPoint.label, lat: startPoint.lat, lng: startPoint.lng };
    if (pickupPoint?.lat) m.pickup = { name: pickupPoint.label, lat: pickupPoint.lat, lng: pickupPoint.lng };
    for (const key of stopOrder) {
      const v = key === ENTREE_KEY ? entreeVenue : (activityVenues[key] ?? null);
      if (v) m[key] = { name: v.name, lat: v.lat, lng: v.lng };
    }
    return m;
  }, [startPoint, pickupPoint, stopOrder, activityVenues, entreeVenue]);

  // Route goes: your place → pick up your date → each chosen venue.
  const routeUrl = buildRouteNavUrl(routeNodes.map((n) => navStopById[n.id]).filter(Boolean));

  /** Google Maps deep link for the leg into a stop (null until routed). */
  function legNavUrl(destKey: string): string | null {
    const t = chosenLeg(destKey);
    if (!t) return null;
    const fromId = legKeyFromId(t.legKey);
    const from = navStopById[fromId];
    const to = navStopById[destKey];
    return from && to ? buildLegNavUrl(from, to, navTravelMode(t.mode)) : null;
  }

  const hasAnyVenue = timeline.some((s) => s.venue !== null);

  // Weather chip (NWS, free/US-only): forecast for the date at the map center.
  // 404 = non-US or >7 days out — the chip simply stays hidden.
  const [weather, setWeather] = useState<DayForecast | null>(null);
  const weatherKey =
    mapCenter && plan.selectedDate
      ? `${mapCenter.lat.toFixed(2)},${mapCenter.lng.toFixed(2)}:${plan.selectedDate}`
      : null;
  useEffect(() => {
    if (!weatherKey) return;
    let cancelled = false;
    const [coords, date] = weatherKey.split(":");
    const [lat, lng] = coords.split(",");
    fetch(`/api/weather?lat=${lat}&lng=${lng}&date=${date}&plan=${encodeURIComponent(planId)}`)
      .then((r) => (r.ok ? (r.json() as Promise<DayForecast>) : null))
      .then((d) => {
        if (!cancelled) setWeather(d);
      })
      .catch(() => {
        if (!cancelled) setWeather(null);
      });
    return () => {
      cancelled = true;
    };
  }, [weatherKey, planId]);

  // Exact sunset/dusk for the date + map center (browser-local time).
  const sun = (() => {
    if (!mapCenter || !plan.selectedDate) return null;
    const d = new Date(`${plan.selectedDate}T12:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    const t = SunCalc.getTimes(d, mapCenter.lat, mapCenter.lng);
    if (!t.sunset || Number.isNaN(t.sunset.getTime())) return null;
    const toMin = (x: Date) => x.getHours() * 60 + x.getMinutes();
    const dusk = t.dusk && !Number.isNaN(t.dusk.getTime()) ? toMin(t.dusk) : toMin(t.sunset) + 35;
    return { sunset: toMin(t.sunset), dusk };
  })();

  // D2: if a sun-sensitive stop's projected start (durations + travel legs,
  // when routed) lands outside its window, offer a one-tap reorder.
  const travelMinutesByStop: Record<string, number> = {};
  for (const key of stopOrder) {
    const legIn = chosenLeg(key);
    if (legIn) travelMinutesByStop[key] = Math.round(legIn.info.durationSec / 60);
  }
  const orderSuggestion = suggestOrder(stopOrder, stopDurations, sun, {
    startMinutes: startOfDay,
    travelMinutes: travelMinutesByStop,
  });

  const planLink =
    (typeof window !== "undefined" ? window.location.origin : "") + `/plan/${planId}`;

  // E3: the timeline plus formatted travel-in legs (D3) for calendar exports.
  // travelIn is null until the route is loaded — exports degrade gracefully.
  const calendarStops: CalendarStop[] = timeline.map((stop) => {
    const t = chosenLeg(stop.key);
    return {
      ...stop,
      travelIn: t ? `${t.mode === "walk" ? "🚶" : "🚗"} ${formatLeg(t.info)}` : null,
      legMode: t?.mode ?? null,
    };
  });

  const radiusMi = Math.max(1, Math.round(parseInt(radius, 10) / 1609));

  const dateEndMinutes = timeline.length
    ? timeline[timeline.length - 1].endMinutes
    : startOfDay + 120;

  return (
    <div className="mx-auto max-w-[1450px] px-4 py-6 sm:py-8">
      <h1 className="mb-1 text-2xl font-black text-[#3a2530] sm:text-3xl">Your date plan ✨</h1>
      <p className="mb-5 text-[#8a6a78]">Here&apos;s what {plan.recipientName} chose.</p>

      {shared && (
        <SharedBanner
          mode={shared.mode}
          confirmedAt={shared.confirmedAt}
          recipientName={plan.recipientName}
        />
      )}

      {/* Date details — full-width banner (A3) */}
      <section className="mb-4 rounded-[24px] border-2 border-[#ffd6e8] bg-white px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-10 gap-y-3">
          <BannerItem icon="📅" label="Date" value={plan.selectedDateLabel ?? "—"} />
          <BannerItem icon="🕰️" label="Time" value={plan.selectedTimeLabel ?? "—"} />
          {plan.dressVibe && (
            <BannerItem
              icon="👗"
              label="Their vibe"
              value={DRESS_VIBE_LABELS[plan.dressVibe] ?? plan.dressVibe}
            />
          )}
          {weather && (
            <BannerItem
              icon={forecastEmoji(weather.shortForecast)}
              label="Weather"
              value={`${weather.tempF}° · ${weather.shortForecast}${
                weather.precipChance != null && weather.precipChance >= 20
                  ? ` (${weather.precipChance}% rain)`
                  : ""
              }`}
            />
          )}
        </div>
      </section>

      {/* Sun strip — pinned so you can always plan around sunset (D1) */}
      {sun && (
        <SunStrip sun={sun} startMinutes={startOfDay} endMinutes={dateEndMinutes} />
      )}

      <div className="grid gap-6 lg:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* Left column */}
        <div className="space-y-6">
          {locked ? (
            <LockedStops
              stops={timeline}
              routeUrl={routeUrl}
            />
          ) : (
          <section className="rounded-[24px] border-2 border-[#ffd6e8] bg-white p-4 sm:p-5">
            <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-[#c0a0b0]">
              Plan the stops
            </h2>

            {/* Getting there — start + pickup */}
            <div className="mb-4">
              <p className="mb-1.5 text-xs font-black uppercase tracking-widest text-[#c0a0b0]">
                Getting there
              </p>
              <div className="grid gap-2">
                <WaypointPicker
                  kind="start"
                  value={startPoint}
                  saved={savedAddrs}
                  onChange={setStartPoint}
                  onSaved={(a) =>
                    setSavedAddrs((p) => [a, ...p.filter((x) => x.kind !== a.kind)])
                  }
                />
                <WaypointPicker
                  kind="pickup"
                  value={pickupPoint}
                  saved={savedAddrs}
                  onChange={setPickupPoint}
                  onSaved={(a) =>
                    setSavedAddrs((p) => [a, ...p.filter((x) => x.kind !== a.kind)])
                  }
                />
              </div>
            </div>

            {/* Search location */}
            <div className="mb-4">
              <p className="mb-1.5 text-xs font-black uppercase tracking-widest text-[#c0a0b0]">
                Search near
              </p>
              <div className="flex gap-2">
                <LocationAutocomplete
                  value={locationDraft}
                  onChange={setLocationDraft}
                  onSelect={(geo) => {
                    setLocationDraft(geo.label);
                    setSearchLocation(geo.label);
                    clearResults();
                    setMapCenter({ lat: geo.lat, lng: geo.lng });
                  }}
                  onSubmitText={() => void applyLocation()}
                  placeholder="City, neighborhood, or zip code"
                  inputClassName="rounded-2xl border-2 border-[#ffd6e8] px-3 py-2 text-sm font-black text-[#3a2530] placeholder:font-normal placeholder:text-[#c0a0b0] outline-none focus:border-[#ff7aaa]"
                />
                <button
                  type="button"
                  onClick={() => void applyLocation()}
                  className="shrink-0 rounded-full bg-[#ff7aaa] px-4 py-2 text-sm font-black text-white outline-none focus-visible:ring-4 focus-visible:ring-[#ffd6e8]"
                >
                  Set area
                </button>
              </div>
              <p className="mt-1 text-[10px] text-[#c0a0b0]">
                Sets the search center — each stop searches on its own when you hit 🔍.
              </p>
            </div>

            {/* Search range slider */}
            <div className="mb-4">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-black text-[#c0a0b0]">📍 Search range</span>
                <span className="text-xs font-black text-[#8a6a78]">{radiusMi} mi</span>
              </div>
              <input
                type="range"
                min={settings.radiusMinMi}
                max={settings.radiusMaxMi}
                value={radiusMi}
                aria-label="Search range in miles"
                onChange={(e) => setRadius(String(Math.round(Number(e.target.value) * 1609)))}
                onPointerUp={() => refetchActive(radius)}
                onKeyUp={() => refetchActive(radius)}
                className="w-full accent-[#ff7aaa]"
              />
              <p className="mt-0.5 text-[10px] text-[#c0a0b0]">
                Searches up to {settings.radiusMaxMi} miles around your center.
              </p>
              {usage && (
                <p className="mt-1.5 text-[10px] font-black text-[#c0a0b0]">
                  📊 API calls today — Places{" "}
                  {(usage["places-search"] ?? 0) + (usage["places-details"] ?? 0) + (usage["places-photos"] ?? 0)}{" "}
                  · OpenStreetMap {usage["overpass"] ?? 0} · Routing {usage["routes"] ?? 0}
                </p>
              )}
            </div>

            {/* Reminisce — rebuild a date from past favorites */}
            {Object.keys(lovedByActivity).length > 0 && (
              <div className="mb-4 rounded-2xl border-2 border-[#e7d9ff] bg-[#faf7ff] p-3">
                <button
                  type="button"
                  onClick={() => setShowReminisce((s) => !s)}
                  className="flex w-full items-center justify-between text-sm font-black text-[#7c5aa0]"
                >
                  <span>💘 Reminisce — your favorite spots</span>
                  <span className="text-xs">{showReminisce ? "▲ hide" : "▼ show"}</span>
                </button>

                {showReminisce && (
                  <div className="mt-3 grid gap-2">
                    {Object.entries(lovedByActivity).flatMap(([activity, venues]) =>
                      venues.map((v) => {
                        const inLineup = stopOrder.includes(activity);
                        const selectedId =
                          activity === ENTREE_KEY ? entreeVenue?.id : activityVenues[activity]?.id;
                        const isSelected = selectedId === v.id;
                        const label =
                          activity === ENTREE_KEY ? (plan.selectedEntree ?? "Food") : activity;
                        const icon =
                          activity === ENTREE_KEY ? "🍽️" : (ACTIVITY_ICONS[activity] ?? "✨");

                        return (
                          <div
                            key={`${activity}-${v.id}`}
                            className="flex items-center gap-3 rounded-xl border-2 border-[#e7d9ff] bg-white p-2.5"
                          >
                            <span className="text-lg">{icon}</span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-black text-[#3a2530]">{v.name}</p>
                              <p className="truncate text-xs text-[#8a6a78]">{v.address}</p>
                            </div>
                            {inLineup ? (
                              <button
                                type="button"
                                onClick={() => selectVenue(activity, isSelected ? null : v)}
                                className={`shrink-0 rounded-full px-3 py-1 text-xs font-black transition ${
                                  isSelected
                                    ? "bg-[#5fd97f] text-white"
                                    : "border-2 border-[#c7a6ff] text-[#7c5aa0] hover:bg-[#f5f0ff]"
                                }`}
                              >
                                {isSelected ? "Added ✓" : `Use for ${label}`}
                              </button>
                            ) : (
                              <span className="shrink-0 text-[10px] font-black text-[#c0a0b0]">
                                not in this date
                              </span>
                            )}
                          </div>
                        );
                      }),
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Stop cards */}
            <div className="grid gap-3">
              {stopOrder.map((key, i) => {
                const isEntree = key === ENTREE_KEY;
                const label = isEntree ? (plan.selectedEntree ?? "Food") : key;
                const icon = isEntree ? "🍽️" : (ACTIVITY_ICONS[key] ?? "✨");
                const query = getStopQuery(key);
                const hasVenueSearch = !!query && !NO_VENUE_ACTIVITIES.has(key);
                const selected = getSelectedVenue(key);
                const lovedVenues = lovedByActivity[key] ?? [];
                const lovedIds = new Set(lovedVenues.map((v) => v.id));
                const rawResults = (venueResults[key] ?? []).filter((v) => !lovedIds.has(v.id));

                // C2: anchor = the previous stop's chosen venue (walking back past
                // unchosen stops), else pickup → start → search center. Results are
                // sorted by distance from it.
                let anchor: (LatLng & { name: string }) | null = null;
                for (let j = i - 1; j >= 0 && !anchor; j--) {
                  const prev = getSelectedVenue(stopOrder[j]);
                  if (prev) anchor = { lat: prev.lat, lng: prev.lng, name: prev.name };
                }
                if (!anchor && pickupPoint?.lat)
                  anchor = { lat: pickupPoint.lat, lng: pickupPoint.lng, name: "pickup" };
                if (!anchor && startPoint?.lat)
                  anchor = { lat: startPoint.lat, lng: startPoint.lng, name: "your place" };
                if (!anchor && mapCenter)
                  anchor = { ...mapCenter, name: "search center" };

                const results = anchor
                  ? rawResults
                      .map((v) => ({ ...v, distMi: haversineMiles(anchor, v) }))
                      .sort((a, b) => a.distMi - b.distMi)
                  : rawResults;

                const loading = venueLoading[key] ?? false;
                const hasMore = venueHasMore[key] ?? false;
                const duration = stopDurations[key] ?? 60;
                const price = stopPrices[key] ?? null;
                const tlEntry = timeline.find((t) => t.key === key);
                const details = selected ? (venueDetails[selected.id] ?? null) : null;

                return (
                  <StopCard
                    key={key}
                    stopNumber={i + 1}
                    label={label}
                    icon={icon}
                    hasQuery={hasVenueSearch}
                    selected={selected}
                    lovedVenues={lovedVenues}
                    results={results}
                    anchorName={anchor?.name ?? null}
                    searched={venueSearched[key] ?? false}
                    error={venueError[key] ?? null}
                    loading={loading}
                    hasMore={hasMore}
                    isFirst={i === 0}
                    isLast={i === stopOrder.length - 1}
                    duration={duration}
                    isActive={key === activeStopKey}
                    price={price}
                    showPrice={hasVenueSearch && !isNatural(key)}
                    onPriceChange={(p) => {
                      setStopPrices((prev) => ({ ...prev, [key]: p }));
                      // A price tap on a searched stop is search intent — refine it.
                      if (hasVenueSearch && (venueResults[key]?.length ?? 0) > 0 && query) {
                        void fetchVenues(key, query, radius, searchLocation, false, p);
                      }
                    }}
                    onActivate={() => setActiveStopKey(key)}
                    onDurationChange={(m) => setDuration(key, m)}
                    onMoveUp={() => moveStop(i, -1)}
                    onMoveDown={() => moveStop(i, 1)}
                    onSelect={(v) => selectVenue(key, v)}
                    details={details}
                    onLoadDetails={() => {
                      if (selected) void loadDetails(selected);
                    }}
                    venueDay={plan.selectedDate ? dayIndexFromDate(plan.selectedDate) : null}
                    stopStart={tlEntry?.startMinutes ?? null}
                    stopEnd={tlEntry?.endMinutes ?? null}
                    isPicking={pickStopKey === key}
                    onDropPin={() => {
                      setPinMode(false);
                      setActiveStopKey(key);
                      setPickStopKey((p) => (p === key ? null : key));
                    }}
                    onRenameCustom={(name) => {
                      const sel = getSelectedVenue(key);
                      if (sel) selectVenue(key, { ...sel, name });
                    }}
                    onSearch={
                      hasVenueSearch
                        ? () => {
                            setActiveStopKey(key);
                            void fetchVenues(key, query, radius, searchLocation);
                          }
                        : undefined
                    }
                    onLoadMore={
                      hasVenueSearch && !isNatural(key)
                        ? () => void fetchVenues(key, query, radius, searchLocation, true)
                        : undefined
                    }
                    searchLabel={searchLocation}
                  />
                );
              })}
            </div>

            {saveError && (
              <p role="alert" className="mt-3 text-sm font-bold text-[#c0264f]">
                {saveError}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || !isDirty}
              className={`mt-5 w-full rounded-full py-3 font-black transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#ffd6e8] ${
                !isDirty && hasAnyVenue
                  ? "border-2 border-[#ffd6e8] bg-white text-[#b0386a]"
                  : "bg-[#ff7aaa] text-white shadow-[0_8px_20px_rgba(255,122,170,0.32)] hover:brightness-105 disabled:opacity-60"
              }`}
            >
              {saving ? "Saving…" : !isDirty && hasAnyVenue ? "Spots saved ✓" : "Save spots"}
            </button>

            {routeUrl && (
              <a
                href={routeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#c7a6ff] py-3 font-black text-[#7c5aa0] transition hover:bg-[#f5f0ff]"
              >
                🧭 Navigate the whole route
              </a>
            )}
          </section>
          )}

          {/* Share: gated on every stop having a place and the spots being saved */}
          {!locked && (
            <section
              aria-labelledby="share-heading"
              className="rounded-[24px] border-2 border-[#e7d9ff] bg-[#f5f0ff] p-4 sm:p-5"
            >
              <h2 id="share-heading" className="text-base font-black text-[#3a2530]">
                Ready to send it to {plan.recipientName}?
              </h2>
              <ul className="mt-2 grid gap-1.5" aria-label="Before you share">
                <ChecklistItem done={missingStops.length === 0}>
                  {missingStops.length === 0
                    ? "Every stop has a spot"
                    : `Pick a spot for ${formatStopList(missingStops)}`}
                </ChecklistItem>
                <ChecklistItem done={!isDirty}>
                  {isDirty ? "Save your spots" : "Spots saved"}
                </ChecklistItem>
              </ul>
              <p className="mt-2 text-xs font-bold text-[#6b5a80]">
                Sharing locks the plan so it can&apos;t change under them.
              </p>

              {notifyStatus === "sent" ? (
                <p role="status" className="mt-3 text-center font-black text-[#6b4a99]">
                  Sent ✓
                </p>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleNotify("share")}
                    disabled={!readyToShare || notifyStatus === "loading"}
                    className="min-h-11 rounded-full bg-[#7c5aa0] px-3 py-2.5 text-sm font-black text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#e7d9ff]"
                  >
                    Share plan 💌
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleNotify("surprise")}
                    disabled={!readyToShare || notifyStatus === "loading"}
                    className="min-h-11 rounded-full border-2 border-[#7c5aa0] bg-white px-3 py-2.5 text-sm font-black text-[#6b4a99] transition hover:bg-[#e7d9ff] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#e7d9ff]"
                  >
                    Keep it a surprise 🎁
                  </button>
                </div>
              )}

              {notifyError && (
                <p role="alert" className="mt-2 text-center text-sm font-bold text-[#c0264f]">
                  {notifyError}
                </p>
              )}
            </section>
          )}
          {/* Timeline section */}
          {timeline.length > 0 && (
            <section className="rounded-[24px] border-2 border-[#e7d9ff] bg-white p-5">
              <div className="mb-1 flex items-center justify-between gap-3">
                <h2 className="text-sm font-black uppercase tracking-widest text-[#c0a0b0]">
                  Timeline
                </h2>
                {hasAnyVenue && (
                  <CalendarMenu
                    stops={calendarStops}
                    selectedDate={plan.selectedDate}
                    planId={planId}
                    planLink={planLink}
                    mode={calendarMode}
                    onMode={changeCalendarMode}
                  />
                )}
              </div>

              {/* D2: sunset-aware ordering — one-tap fix when a sun stop misses its window */}
              {orderSuggestion && !locked && (
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border-2 border-[#ffd6a5] bg-[#fff8ec] px-3.5 py-2.5">
                  <p className="min-w-0 flex-1 text-xs font-black leading-snug text-[#b06a1f]">
                    {orderSuggestion.message}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setStopOrder(orderSuggestion.order);
                    }}
                    className="shrink-0 rounded-full bg-[#d98a3a] px-3 py-1 text-xs font-black text-white transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#ffd6a5]"
                  >
                    Reorder ✨
                  </button>
                </div>
              )}

              <div className="mt-3 grid gap-3">
                {timeline.map((stop) => {
                  const travelIn = chosenLeg(stop.key);
                  return (
                    <div key={stop.key} className="grid gap-2">
                      {/* D3: travel from the previous point (pickup/last venue) */}
                      {travelIn && (
                        <TravelChip
                          legKey={travelIn.legKey}
                          mode={travelIn.mode}
                          leg={travelIn.leg}
                          onMode={locked ? undefined : pickLegMode}
                          navUrl={legNavUrl(stop.key)}
                        />
                      )}
                      <TimelineRow
                        stop={stop}
                        warning={sunWarning(stop.key, stop.startMinutes, sun)}
                      />
                    </div>
                  );
                })}
              </div>

              {!hasAnyVenue && (
                <p className="mt-2 text-center text-sm text-[#c0a0b0]">
                  Select spots above to add the date to your calendar.
                </p>
              )}
            </section>
          )}
        </div>

        {/* Right column — map (A1: half the layout, full-height sticky on desktop) */}
        <div>
          {/* top offset clears the sticky sun strip */}
          <div className="space-y-3 lg:sticky lg:top-[92px]">
            <div
              className={`overflow-hidden rounded-[20px] border-2 border-[#ffd6e8] shadow-sm ${
                mapExpanded ? "h-[68vh]" : "h-[340px] sm:h-[460px]"
              } lg:h-[calc(100vh-180px)] lg:min-h-[480px]`}
            >
              <DateMap
                stops={mapStops}
                pinMode={pinMode}
                searchRadius={parseInt(radius, 10)}
                onCenterChange={(lat, lng) => void handlePinMove(lat, lng)}
                viewCenter={mapCenter}
                candidates={locked ? [] : activeCandidates}
                selectedId={activeSelectedId}
                onCandidateSelect={(v) => {
                  if (activeStopKey) selectVenue(activeStopKey, v);
                }}
                waypoints={waypoints}
                wheelZoomMode={zoomMode}
                pickLabel={pickStopKey ? stopLabel(pickStopKey) : null}
                onMapPick={(lat, lng) => void handleMapPick(lat, lng)}
              />
            </div>

            {/* Mobile-only: grow the map */}
            <button
              type="button"
              onClick={() => setMapExpanded((e) => !e)}
              className="w-full rounded-full border-2 border-[#ffd6e8] py-2 text-xs font-black text-[#8a6a78] transition hover:bg-[#fff7fb] lg:hidden"
            >
              {mapExpanded ? "▲ Shrink map" : "▼ Expand map"}
            </button>

            <div className={locked ? "hidden" : "flex gap-2"}>
              <button
                type="button"
                onClick={() => setPinMode((p) => !p)}
                className={`flex-1 rounded-full border-2 py-2.5 text-sm font-black transition ${
                  pinMode
                    ? "border-[#ff7aaa] bg-[#ff7aaa] text-white"
                    : "border-[#ffd6e8] text-[#8a6a78] hover:bg-[#fff7fb]"
                }`}
              >
                {pinMode ? "📍 Drag pin to set search area" : "📍 Pick center on map"}
              </button>

              {/* Zoom mode (A2) — a user setting (B4); this toggle persists via /api/settings */}
              <div className="hidden items-center gap-1 rounded-full border-2 border-[#ffd6e8] px-2.5 lg:flex">
                <span className="text-[10px] font-black uppercase tracking-wide text-[#c0a0b0]">
                  🖱 Zoom
                </span>
                {(["ctrl", "plain"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => changeZoomMode(m)}
                    aria-pressed={zoomMode === m}
                    title={m === "ctrl" ? "Hold Ctrl/⌘ + scroll to zoom" : "Scroll always zooms"}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-black transition ${
                      zoomMode === m
                        ? "bg-[#ff7aaa] text-white"
                        : "text-[#8a6a78] hover:bg-[#fff7fb]"
                    }`}
                  >
                    {m === "ctrl" ? "Ctrl+scroll" : "Scroll"}
                  </button>
                ))}
              </div>
            </div>

            {!mapStops.some(Boolean) && !pinMode && !locked && (
              <p className="text-center text-sm text-[#c0a0b0]">
                Select a spot for each stop and it&apos;ll appear on the map.
              </p>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}

function TimelineRow({ stop, warning }: { stop: TimelineStop; warning: string | null }) {
  return (
    <div className="flex items-start gap-3">
      <div className="shrink-0 text-right">
        <p className="text-xs font-black text-[#3a2530]">{formatTime(stop.startMinutes)}</p>
        <p className="text-[10px] text-[#c0a0b0]">{formatDuration(stop.endMinutes - stop.startMinutes)}</p>
      </div>

      <div className="mt-0.5 flex h-full flex-col items-center">
        <span className="text-base">{stop.icon}</span>
        <div className="mt-1 w-px flex-1 bg-[#ffd6e8]" style={{ minHeight: 16 }} />
      </div>

      <div className="min-w-0 flex-1 pb-2">
        <p className="text-sm font-black text-[#3a2530]">{stop.label}</p>
        {warning && (
          <p className="text-[11px] font-black text-[#d98a3a]">{warning}</p>
        )}
        {stop.venue ? (
          <p className="truncate text-xs text-[#8a6a78]">{stop.venue.name}</p>
        ) : (
          <p className="text-xs text-[#c0a0b0]">No spot selected yet</p>
        )}
      </div>
    </div>
  );
}

/** "1️⃣", "2️⃣"… for the per-stop GCal list (plain "10." past nine). */
function keycap(n: number): string {
  return n >= 1 && n <= 9 ? `${n}️⃣` : `${n}.`;
}

/**
 * E3: the ONE calendar control. The export shape is the user's
 * `calendarMode` setting (B4) — owned by the parent, persisted via
 * PATCH /api/settings: "single" = one all-evening event, "per-stop" = one
 * event per stop. The .ics download handles both modes in one file; Google
 * Calendar web links are one event per click, so per-stop mode expands an
 * ordered list of pre-filled links.
 */
function CalendarMenu({
  stops,
  selectedDate,
  planId,
  planLink,
  mode,
  onMode,
}: {
  stops: CalendarStop[];
  selectedDate: string | null;
  planId: string;
  planLink: string;
  mode: CalendarMode;
  onMode: (mode: CalendarMode) => void;
}) {
  const [open, setOpen] = useState(false);

  const gcalLinks = buildGCalLinks(stops, { mode, selectedDate, planLink });

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="rounded-full border-2 border-[#c7a6ff] px-3 py-1 text-xs font-black text-[#7c5aa0] transition hover:bg-[#f5f0ff]"
      >
        📅 Add to calendar {open ? "▴" : "▾"}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-20 mt-2 w-64 rounded-2xl border-2 border-[#e7d9ff] bg-white p-3 shadow-[0_12px_28px_rgba(124,90,160,0.18)]">
          {/* The setting (B4) — persists via /api/settings; /settings has the same toggle */}
          <div className="flex items-center gap-1">
            <span className="mr-1 text-[10px] font-black uppercase tracking-wide text-[#c0a0b0]">
              Export
            </span>
            {(["single", "per-stop"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onMode(m)}
                aria-pressed={mode === m}
                title={m === "single" ? "One event for the whole date" : "One event per stop"}
                className={`rounded-full px-2 py-0.5 text-[10px] font-black transition ${
                  mode === m ? "bg-[#c7a6ff] text-white" : "text-[#8a6a78] hover:bg-[#f5f0ff]"
                }`}
              >
                {m === "single" ? "One event" : "Per stop"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => downloadICSFile(buildICS(stops, { mode, selectedDate, planId, planLink }))}
            className="mt-2 w-full rounded-full border-2 border-[#c7a6ff] py-1.5 text-xs font-black text-[#7c5aa0] transition hover:bg-[#f5f0ff]"
          >
            ⬇️ Download .ics
            {mode === "per-stop" && gcalLinks.length > 1 ? ` (${gcalLinks.length} events)` : ""}
          </button>

          {mode === "single" ? (
            <a
              href={gcalLinks[0]?.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 block w-full rounded-full bg-[#f5f0ff] py-1.5 text-center text-xs font-black text-[#7c5aa0] transition hover:bg-[#e7d9ff]"
            >
              Open in Google Calendar
            </a>
          ) : (
            <div className="mt-2">
              <p className="text-[10px] font-black uppercase tracking-wide text-[#c0a0b0]">
                Google Calendar — one per stop
              </p>
              <ol className="mt-1 grid gap-1">
                {gcalLinks.map((link, i) => (
                  <li key={link.key}>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 rounded-full bg-[#f5f0ff] px-2.5 py-1 text-[11px] font-black text-[#7c5aa0] transition hover:bg-[#e7d9ff]"
                    >
                      <span>{keycap(i + 1)}</span>
                      <span className="truncate">{link.label}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * D3: travel between consecutive timeline points — "🚗 12 min · 4.3 mi".
 * Legs under 0.8 mi also carry a walking option and render a drive/walk
 * toggle; the pick persists on the plan (legModes). "~" marks a haversine
 * estimate (Routes API unreachable).
 */
function TravelChip({
  legKey,
  mode,
  leg,
  onMode,
  navUrl,
}: {
  legKey: string;
  mode: LegMode;
  leg: RouteLeg;
  /** Omitted when the plan is locked: the chosen leg shows as plain text. */
  onMode?: (legKey: string, mode: LegMode) => void;
  navUrl: string | null;
}) {
  const chosen = legInfoForMode(leg, mode);
  const estTitle = chosen.estimate ? "Straight-line estimate — live routing unavailable" : undefined;

  if (!leg.walk || !onMode) {
    return (
      <div className="ml-12 flex flex-wrap items-center gap-1.5" title={estTitle}>
        <span className="rounded-full bg-[#fff7fb] px-2.5 py-0.5 text-[11px] font-black text-[#8a6a78]">
          {mode === "walk" ? "🚶" : "🚗"} {formatLeg(chosen)}
        </span>
        {navUrl && <NavPill href={navUrl} />}
      </div>
    );
  }

  return (
    <div className="ml-12 flex flex-wrap items-center gap-1.5" title={estTitle}>
      {(["drive", "walk"] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onMode(legKey, m)}
          aria-pressed={mode === m}
          title={m === "drive" ? "Drive this leg" : "Walk this leg"}
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-black transition ${
            mode === m
              ? "bg-[#c7a6ff] text-white"
              : "border border-[#ffd6e8] text-[#8a6a78] hover:bg-[#fff7fb]"
          }`}
        >
          {m === "drive" ? "🚗" : "🚶"} {formatLegDuration(legInfoForMode(leg, m).durationSec)}
        </button>
      ))}
      <span className="text-[11px] font-black text-[#c0a0b0]">
        · {chosen.estimate ? "~" : ""}
        {formatMiles(chosen.distanceMeters / METERS_PER_MILE)}
      </span>
      {navUrl && <NavPill href={navUrl} />}
    </div>
  );
}

/** Small pill link opening turn-by-turn Google Maps navigation for one leg. */
function NavPill({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title="Open this leg in Google Maps"
      className="rounded-full border border-[#ffd6e8] px-2.5 py-0.5 text-[11px] font-black text-[#8a6a78] transition hover:bg-[#fff7fb]"
    >
      🧭 Navigate
    </a>
  );
}

type RankedVenue = Venue & { distMi?: number };

function StopCard({
  stopNumber,
  label,
  icon,
  hasQuery,
  selected,
  lovedVenues,
  results,
  anchorName,
  searched,
  error,
  loading,
  hasMore,
  isFirst,
  isLast,
  duration,
  isActive,
  price,
  showPrice,
  onPriceChange,
  onActivate,
  onDurationChange,
  onMoveUp,
  onMoveDown,
  onSelect,
  details,
  onLoadDetails,
  venueDay,
  stopStart,
  stopEnd,
  isPicking,
  onDropPin,
  onRenameCustom,
  onSearch,
  onLoadMore,
  searchLabel,
}: {
  stopNumber: number;
  label: string;
  icon: string;
  hasQuery: boolean;
  selected: Venue | null;
  lovedVenues: Venue[];
  results: RankedVenue[];
  anchorName: string | null;
  searched: boolean;
  error: VenueErrorKind | null;
  loading: boolean;
  hasMore: boolean;
  isFirst: boolean;
  isLast: boolean;
  duration: number;
  isActive: boolean;
  price: number | null;
  showPrice: boolean;
  onPriceChange: (p: number | null) => void;
  onActivate: () => void;
  onDurationChange: (m: number) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onSelect: (v: Venue | null) => void;
  details: VenueDetails | "loading" | "error" | null;
  onLoadDetails: () => void;
  venueDay: number | null;
  stopStart: number | null;
  stopEnd: number | null;
  isPicking: boolean;
  onDropPin: () => void;
  onRenameCustom: (name: string) => void;
  onSearch?: () => void;
  onLoadMore?: () => void;
  searchLabel: string;
}) {
  const hasResults = results.length > 0;
  const customSelected = selected?.source === "custom" ? selected : null;
  const placesSelected =
    selected && !customSelected && !selected.id.startsWith("osm-") ? selected : null;
  const [showDetails, setShowDetails] = useState(false);
  const loadedDetails = details && details !== "loading" && details !== "error" ? details : null;
  const badge =
    loadedDetails && venueDay != null && stopStart != null && stopEnd != null
      ? openBadge(loadedDetails.hours, venueDay, stopStart, stopEnd)
      : null;

  const dropPinButton = (
    <button
      type="button"
      onClick={onDropPin}
      className={`w-full rounded-full border-2 py-2 text-xs font-black transition ${
        isPicking
          ? "border-[#3a2530] bg-[#3a2530] text-white"
          : "border-dashed border-[#c7a6ff] text-[#7c5aa0] hover:bg-[#f5f0ff]"
      }`}
    >
      {isPicking ? "👆 Click the map… (tap to cancel)" : "📍 Drop a pin on the map instead"}
    </button>
  );
  return (
    <div
      className={`rounded-[20px] border-2 p-4 transition ${
        isActive ? "border-[#d32323]/50 bg-white" : "border-[#ffd6e8] bg-[#fff7fb]"
      }`}
    >
      {/* Header row */}
      <div className="flex items-center gap-3">
        <div className="flex flex-col items-center gap-0.5">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={isFirst}
            aria-label="Move stop up"
            className="grid h-5 w-5 place-items-center rounded text-xs font-black text-[#c0a0b0] transition hover:bg-[#ffd6e8] hover:text-[#7c3653] disabled:pointer-events-none disabled:opacity-0"
          >
            ↑
          </button>
          <span className="grid h-7 w-7 place-items-center rounded-full bg-[#ff7aaa] text-xs font-black text-white shadow-sm">
            {stopNumber}
          </span>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={isLast}
            aria-label="Move stop down"
            className="grid h-5 w-5 place-items-center rounded text-xs font-black text-[#c0a0b0] transition hover:bg-[#ffd6e8] hover:text-[#7c3653] disabled:pointer-events-none disabled:opacity-0"
          >
            ↓
          </button>
        </div>

        <span className="text-xl">{icon}</span>
        <p className="flex-1 font-black text-[#3a2530]">{label}</p>

        {hasQuery && (
          <button
            type="button"
            onClick={onActivate}
            aria-pressed={isActive}
            title="Show these options on the map"
            className={`shrink-0 rounded-full border-2 px-2.5 py-1 text-xs font-black transition ${
              isActive
                ? "border-[#d32323] bg-[#d32323] text-white"
                : "border-[#ffd6e8] text-[#8a6a78] hover:bg-[#ffd6e8]"
            }`}
          >
            🗺️ Map
          </button>
        )}

        {onSearch && hasResults && (
          <button
            type="button"
            onClick={onSearch}
            disabled={loading}
            className="shrink-0 rounded-full border-2 border-[#ffd6e8] px-3 py-1 text-xs font-black text-[#8a6a78] transition hover:bg-[#ffd6e8] disabled:opacity-50"
          >
            {loading ? "…" : "Refresh"}
          </button>
        )}
      </div>

      {/* C3: per-stop price (Places searches only) */}
      {showPrice && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <span className="text-xs font-black text-[#c0a0b0]">💰 Price</span>
          <div className="flex flex-wrap gap-1">
            {([null, 1, 2, 3, 4] as const).map((p) => (
              <button
                key={p ?? "any"}
                type="button"
                onClick={() => onPriceChange(p)}
                aria-pressed={price === p}
                className={`rounded-full px-2 py-0.5 text-xs font-black transition ${
                  price === p
                    ? "bg-[#ff7aaa] text-white"
                    : "border border-[#ffd6e8] text-[#8a6a78] hover:bg-[#ffd6e8]"
                }`}
              >
                {p === null ? "Any" : PRICE_LABELS[p]}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Duration selector */}
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="text-xs font-black text-[#c0a0b0]">⏱ Time</span>
        <div className="flex flex-wrap gap-1">
          {durationOptions(duration).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onDurationChange(opt.value)}
              className={`rounded-full px-2 py-0.5 text-xs font-black transition ${
                duration === opt.value
                  ? "bg-[#c7a6ff] text-white"
                  : "border border-[#ffd6e8] text-[#8a6a78] hover:bg-[#ffd6e8]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* C4/C5: the chosen Places venue — hours badge + expandable reviews */}
      {placesSelected && (
        <div className="mt-3 rounded-2xl border-2 border-[#5fd97f]/60 bg-white p-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#5fd97f]/15 text-lg">
              ✓
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-black text-[#3a2530]">{placesSelected.name}</p>
              <p className="truncate text-xs text-[#8a6a78]">{placesSelected.address}</p>
            </div>
            <button
              type="button"
              onClick={() => onSelect(null)}
              aria-label="Clear selection"
              className="shrink-0 px-2 text-xs font-black text-[#c0a0b0] transition hover:text-[#d32323]"
            >
              ✕
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            {badge && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                  badge.state === "open"
                    ? "bg-[#5fd97f]/15 text-[#2e9e52]"
                    : badge.state === "unknown"
                      ? "bg-[#fff7fb] text-[#c0a0b0]"
                      : "bg-[#fff1e0] text-[#d98a3a]"
                }`}
              >
                {badge.state === "open" ? "✅" : badge.state === "unknown" ? "❔" : "⚠️"}{" "}
                {badge.label}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setShowDetails((s) => !s);
                if (!details) onLoadDetails();
              }}
              className="rounded-full border border-[#ffd6e8] px-2.5 py-0.5 text-[11px] font-black text-[#8a6a78] transition hover:bg-[#fff7fb]"
            >
              {showDetails ? "Hide hours & reviews ▲" : "Hours & reviews ▼"}
            </button>
          </div>

          {showDetails && (
            <div className="mt-2 grid gap-2">
              {details === "loading" || !details ? (
                <div className="h-10 animate-pulse rounded-xl bg-[#ffd6e8]/40" />
              ) : details === "error" ? (
                <p className="text-xs text-[#c0a0b0]">Couldn&apos;t load details.</p>
              ) : (
                <>
                  {venueDay != null && (
                    <p className="text-xs text-[#8a6a78]">
                      <span className="font-black">🕰 That day:</span>{" "}
                      {formatDayHours(details.hours, venueDay)}
                    </p>
                  )}
                  {details.reviews.length > 0 ? (
                    details.reviews.map((r, i) => (
                      <div key={i} className="rounded-xl bg-[#fff7fb] p-2.5">
                        <p className="text-[11px] font-black text-[#d98a3a]">
                          {"★".repeat(Math.round(r.rating))}
                          <span className="ml-1.5 text-[#8a6a78]">{r.author}</span>
                        </p>
                        <p className="mt-0.5 text-xs leading-snug text-[#8a6a78]">{r.text}</p>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-[#c0a0b0]">
                      No review excerpts for this spot yet — read them on Google below.
                    </p>
                  )}
                  {(details.website || details.phone) && (
                    <div className="flex flex-wrap gap-2">
                      {details.website && (
                        <a
                          href={details.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-full border-2 border-[#ffd6e8] px-3 py-1 text-[11px] font-black text-[#7c3653] transition hover:bg-[#fff7fb]"
                        >
                          🌐 Website / tickets
                        </a>
                      )}
                      {details.phone && (
                        <a
                          href={`tel:${details.phone.replace(/[^\d+]/g, "")}`}
                          className="rounded-full border-2 border-[#ffd6e8] px-3 py-1 text-[11px] font-black text-[#7c3653] transition hover:bg-[#fff7fb]"
                        >
                          📞 {details.phone}
                        </a>
                      )}
                    </div>
                  )}
                  {details.url && (
                    <a
                      href={details.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-black text-[#7c5aa0] hover:underline"
                    >
                      {details.reviews.length > 0 ? "Read more on Google →" : "Read reviews on Google →"}
                    </a>
                  )}
                  {details.reviews.length > 0 && (
                    <p className="text-right text-[9px] text-[#c0a0b0]">reviews powered by Google</p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* A5: hand-dropped pin as this stop's venue — rename inline */}
      {customSelected && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl border-2 border-[#3a2530]/30 bg-white p-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#3a2530] text-xl">
            📍
          </span>
          <div className="min-w-0 flex-1">
            <input
              value={customSelected.name}
              onChange={(e) => onRenameCustom(e.target.value)}
              aria-label="Name this spot"
              className="w-full rounded-lg border border-transparent bg-transparent font-black text-[#3a2530] outline-none transition focus:border-[#ffd6e8] focus:bg-[#fff7fb] focus:px-1.5"
            />
            <p className="truncate text-xs text-[#8a6a78]">{customSelected.address}</p>
            <p className="text-[10px] font-black text-[#c0a0b0]">your pin · tap name to edit</p>
          </div>
          <button
            type="button"
            onClick={() => onSelect(null)}
            aria-label="Remove pin"
            className="shrink-0 px-2 text-xs font-black text-[#c0a0b0] transition hover:text-[#d32323]"
          >
            ✕
          </button>
        </div>
      )}

      {/* Places you loved (from past 👍 swipes for this activity) */}
      {lovedVenues.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs font-black text-[#c0a0b0]">💘 Places you loved</p>
          <div className="grid gap-2">
            {lovedVenues.map((v) => (
              <VenueCard
                key={`loved-${v.id}`}
                venue={v}
                selected={selected?.id === v.id}
                loved
                onSelect={() => onSelect(selected?.id === v.id ? null : v)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Venue results */}
      {hasQuery && (
        <div className="mt-3 grid gap-2">
          {/* Search failure banner — sits above results/search button so it
              also covers a failed "load more" without hiding existing spots. */}
          {error && !loading && (
            <div
              role="alert"
              className="rounded-2xl border-2 border-[#ffb3c8] bg-[#fff1f5] px-3 py-3 text-center"
            >
              {error === "auth" ? (
                <>
                  <p className="text-sm font-black text-[#d32323]">
                    Your session expired — sign in again to keep planning.
                  </p>
                  <Link
                    href="/login"
                    className="mt-2 inline-block rounded-full bg-[#ff7aaa] px-4 py-1.5 text-xs font-black text-white transition hover:brightness-105"
                  >
                    Sign in
                  </Link>
                </>
              ) : (
                <>
                  <p className="text-sm font-black text-[#d32323]">
                    Something went wrong — try again.
                  </p>
                  {onSearch && (
                    <button
                      type="button"
                      onClick={onSearch}
                      className="mt-2 rounded-full border-2 border-[#ffd6e8] px-4 py-1.5 text-xs font-black text-[#8a6a78] transition hover:bg-[#ffd6e8]"
                    >
                      Try again
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {loading && !hasResults ? (
            <>
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-[72px] animate-pulse rounded-2xl bg-[#ffd6e8]/40" />
              ))}
            </>
          ) : hasResults ? (
            <>
              {anchorName && (
                <p className="text-[10px] font-black text-[#c0a0b0]">
                  sorted by distance from {anchorName}
                </p>
              )}
              {results.map((v) => (
                <VenueCard
                  key={v.id}
                  venue={v}
                  selected={selected?.id === v.id}
                  onSelect={() => onSelect(selected?.id === v.id ? null : v)}
                />
              ))}
              {loading && (
                <div className="h-10 animate-pulse rounded-2xl bg-[#ffd6e8]/40" />
              )}
              {!loading && hasMore && onLoadMore && (
                <button
                  type="button"
                  onClick={onLoadMore}
                  className="mt-1 w-full rounded-full border-2 border-[#ffd6e8] py-2 text-xs font-black text-[#8a6a78] transition hover:bg-[#ffd6e8]"
                >
                  Load 5 more →
                </button>
              )}
              {/* Required attribution when Places data is shown without a Google map */}
              <p className="text-right text-[9px] text-[#c0a0b0]">powered by Google</p>
            </>
          ) : !searched && onSearch ? (
            // C1: nothing is fetched until this is pressed.
            <button
              type="button"
              onClick={onSearch}
              className="w-full rounded-full border-2 border-dashed border-[#ff7aaa] py-2.5 text-sm font-black text-[#ff7aaa] transition hover:bg-[#fff7fb]"
            >
              🔍 Search spots{searchLabel ? ` near ${searchLabel.split(",")[0]}` : ""}
            </button>
          ) : (
            <div className="py-2 text-center">
              <p className="text-sm text-[#c0a0b0]">
                No spots found — try a wider range or different location.
              </p>
              {onSearch && (
                <button
                  type="button"
                  onClick={onSearch}
                  className="mt-1.5 rounded-full border-2 border-[#ffd6e8] px-3 py-1 text-xs font-black text-[#8a6a78] transition hover:bg-[#ffd6e8]"
                >
                  Search again
                </button>
              )}
              <p className="mt-2 text-xs font-black text-[#7c5aa0]">Know a spot? 👇</p>
            </div>
          )}
          {!customSelected && dropPinButton}
        </div>
      )}

      {!hasQuery && !customSelected && (
        <div className="mt-3 grid gap-1.5">
          <p className="text-xs text-[#c0a0b0]">
            No venue search for this one — but you can point at the exact spot.
          </p>
          {dropPinButton}
        </div>
      )}
    </div>
  );
}

function VenueCard({
  venue,
  selected,
  onSelect,
  loved = false,
}: {
  venue: RankedVenue;
  selected: boolean;
  onSelect: () => void;
  loved?: boolean;
}) {
  return (
    <div
      className={`flex items-center gap-3 rounded-2xl border-2 p-3 transition ${
        selected
          ? "border-[#ff7aaa] bg-white shadow-sm"
          : "border-[#ffd6e8] bg-white/70 hover:bg-white"
      }`}
    >
      <VenueThumb src={venue.imageUrl} />

      <button
        type="button"
        onClick={onSelect}
        className="min-w-0 flex-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#ff7aaa]"
      >
        <p className="truncate font-black text-[#3a2530]">
          {loved && <span className="mr-1">💘</span>}
          {venue.name}
        </p>
        <p className="truncate text-xs text-[#8a6a78]">{venue.address}</p>
        <p className="text-xs font-black text-[#8a6a78]">
          {loved
            ? "You loved this"
            : `${venue.rating > 0 ? `★ ${venue.rating.toFixed(1)}` : "Free"} · ${venue.priceLevel === 1 ? "Free" : PRICE_LABELS[venue.priceLevel]}`}
          {venue.distMi != null && (
            <span className="text-[#c7a6ff]"> · 📍 {formatMiles(venue.distMi)}</span>
          )}
        </p>
      </button>

      <a
        href={`https://maps.google.com/?q=${venue.lat},${venue.lng}`}
        target="_blank"
        rel="noopener noreferrer"
        className="shrink-0 rounded-full bg-[#f5f0ff] px-2.5 py-1.5 text-xs font-black text-[#7c5aa0] transition hover:bg-[#e7d9ff]"
      >
        Directions
      </a>
    </div>
  );
}

function WaypointPicker({
  kind,
  value,
  saved,
  onChange,
  onSaved,
}: {
  kind: "start" | "pickup";
  value: Waypoint | null;
  saved: SavedAddress[];
  onChange: (w: Waypoint | null) => void;
  /** Called after "save as Home/Pickup" persists the address (B1) */
  onSaved?: (a: SavedAddress) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const icon = kind === "start" ? "🏠" : "💕";
  const labelText = kind === "start" ? "Your place" : "Pickup";
  // The address book kind this waypoint maps to.
  const addrKind = kind === "start" ? "home" : "pickup";
  const alreadySaved = !!value && saved.some((a) => a.kind === addrKind && a.address === value.label);

  async function saveToBook() {
    if (!value) return;
    setSaveBusy(true);
    try {
      const res = await fetch("/api/addresses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: kind === "start" ? "Home" : "Pickup spot",
          kind: addrKind,
          address: value.label,
          lat: value.lat,
          lng: value.lng,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { address: SavedAddress };
        onSaved?.(data.address);
      }
    } catch {}
    setSaveBusy(false);
  }

  async function geocodeAndSet(label: string, query: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`);
      const d = (await res.json()) as { lat: number | null; lng: number | null };
      if (d.lat != null && d.lng != null) onChange({ label, lat: d.lat, lng: d.lng });
    } catch {}
    setBusy(false);
  }

  async function pickSaved(a: SavedAddress) {
    if (a.lat != null && a.lng != null) onChange({ label: a.label, lat: a.lat, lng: a.lng });
    else await geocodeAndSet(a.label, a.address);
  }

  if (value) {
    return (
      <div className="flex items-center gap-2 rounded-xl border-2 border-[#e7d9ff] bg-[#faf7ff] p-2.5">
        <span className="text-base">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-black uppercase tracking-wide text-[#c0a0b0]">{labelText}</p>
          <p className="truncate text-sm font-black text-[#3a2530]">{value.label}</p>
        </div>
        {/* B1: save this address straight into the address book */}
        {!alreadySaved && (
          <button
            type="button"
            onClick={() => void saveToBook()}
            disabled={saveBusy}
            title={`Save as ${kind === "start" ? "Home" : "Pickup spot"}`}
            className="shrink-0 rounded-full border border-[#c7a6ff] px-2 py-0.5 text-[10px] font-black text-[#7c5aa0] transition hover:bg-[#f5f0ff] disabled:opacity-50"
          >
            {saveBusy ? "…" : `💾 Save as ${kind === "start" ? "Home" : "Pickup"}`}
          </button>
        )}
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={`Clear ${labelText}`}
          className="shrink-0 px-1.5 text-xs font-black text-[#c0a0b0] transition hover:text-[#d32323]"
        >
          ✕
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border-2 border-[#ffd6e8] p-2">
      <div className="flex gap-2">
        <LocationAutocomplete
          value={text}
          onChange={setText}
          onSelect={(geo) => {
            onChange({ label: geo.label, lat: geo.lat, lng: geo.lng });
            setText("");
          }}
          onSubmitText={() => {
            if (text.trim()) void geocodeAndSet(text.trim(), text.trim());
            setText("");
          }}
          placeholder={`${icon} ${labelText} address`}
          inputClassName="rounded-lg border-2 border-[#ffd6e8] bg-white px-2.5 py-1.5 text-sm text-[#3a2530] placeholder:text-[#c0a0b0] outline-none focus:border-[#ff7aaa]"
        />
        <button
          type="button"
          onClick={() => {
            if (text.trim()) void geocodeAndSet(text.trim(), text.trim());
            setText("");
          }}
          disabled={busy || !text.trim()}
          className="shrink-0 rounded-lg bg-[#c7a6ff] px-3 text-xs font-black text-white transition disabled:opacity-50"
        >
          {busy ? "…" : "Set"}
        </button>
      </div>
      {saved.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {saved.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => void pickSaved(a)}
              className="rounded-full border border-[#c7a6ff] px-2 py-0.5 text-[10px] font-black text-[#7c5aa0] transition hover:bg-[#f5f0ff]"
            >
              {KIND_ICONS[a.kind] ?? "📍"} {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A3: large date-detail item for the full-width header banner */
function BannerItem({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#fff7fb] text-2xl">
        {icon}
      </span>
      <div>
        <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[#c0a0b0]">{label}</p>
        <p className="text-lg font-black leading-tight text-[#3a2530]">{value}</p>
      </div>
    </div>
  );
}

/**
 * D1: always-visible sun timeline — a sticky strip showing sunset/dusk markers
 * on a day→night axis with the planned date window overlaid.
 */
function SunStrip({
  sun,
  startMinutes,
  endMinutes,
}: {
  sun: { sunset: number; dusk: number };
  startMinutes: number;
  endMinutes: number;
}) {
  const axisStart = Math.min(startMinutes, sun.sunset) - 45;
  const axisEnd = Math.max(endMinutes, sun.dusk) + 45;
  const span = Math.max(axisEnd - axisStart, 1);
  const pct = (m: number) => Math.min(100, Math.max(0, ((m - axisStart) / span) * 100));

  return (
    <section className="sticky top-2 z-30 mb-5 rounded-2xl border-2 border-[#ffd6a5] bg-white/95 px-4 pb-3.5 pt-3 shadow-sm backdrop-blur">
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-black">
        <span className="text-[#3a2530]">
          💞 Your date {formatTime(startMinutes)} – {formatTime(endMinutes)}
        </span>
        <span className="text-[#d98a3a]">🌅 Sunset {formatTime(sun.sunset)}</span>
        <span className="text-[#7c5aa0]">🌌 Dark {formatTime(sun.dusk)}</span>
      </div>
      <div className="relative h-3 rounded-full bg-gradient-to-r from-[#ffe9b8] via-[#ffc88a] to-[#4a3858]">
        {/* planned window */}
        <div
          className="absolute top-0 h-3 rounded-full bg-[#ff7aaa]/80 ring-2 ring-white"
          style={{
            left: `${pct(startMinutes)}%`,
            width: `${Math.max(pct(endMinutes) - pct(startMinutes), 2)}%`,
          }}
        />
        {/* sunset + dark markers */}
        <div
          className="absolute -top-1 h-5 w-[3px] -translate-x-1/2 rounded bg-[#d98a3a]"
          style={{ left: `${pct(sun.sunset)}%` }}
        />
        <div
          className="absolute -top-1 h-5 w-[3px] -translate-x-1/2 rounded bg-[#4a3858]"
          style={{ left: `${pct(sun.dusk)}%` }}
        />
      </div>
    </section>
  );
}

function ChecklistItem({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm font-bold text-[#3a2530]">
      <span
        aria-hidden
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-black ${
          done ? "bg-[#7c5aa0] text-white" : "border-2 border-[#c7a6ff] bg-white text-transparent"
        }`}
      >
        ✓
      </span>
      <span>
        <span className="sr-only">{done ? "Done: " : "To do: "}</span>
        {children}
      </span>
    </li>
  );
}

function SharedBanner({
  mode,
  confirmedAt,
  recipientName,
}: {
  mode: "share" | "surprise";
  confirmedAt: string;
  recipientName: string;
}) {
  const when = new Date(confirmedAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  return (
    <section
      role="status"
      className="mb-4 flex items-start gap-3 rounded-[24px] border-2 border-[#e7d9ff] bg-[#f5f0ff] px-5 py-4"
    >
      <span aria-hidden className="text-3xl leading-none">
        {mode === "share" ? "💌" : "🎁"}
      </span>
      <div>
        <p className="font-black text-[#3a2530]">
          {mode === "share"
            ? `Shared with ${recipientName} on ${when}`
            : `Locked in as a surprise on ${when}`}
        </p>
        <p className="mt-0.5 text-sm font-bold text-[#6b5a80]">
          {mode === "share"
            ? `${recipientName} can see every stop. `
            : `${recipientName} sees the day and time now, and the full plan when the date begins. `}
          The plan is locked so nothing changes under them. Need a different plan? Cancel this
          date below and send a new invite.
        </p>
      </div>
    </section>
  );
}

function LockedStops({ stops, routeUrl }: { stops: TimelineStop[]; routeUrl: string | null }) {
  return (
    <section className="rounded-[24px] border-2 border-[#ffd6e8] bg-white p-4 sm:p-5">
      <h2 className="mb-4 text-sm font-black uppercase tracking-widest text-[#8a6a78]">
        The stops
      </h2>
      <ol className="grid gap-3">
        {stops.map((stop, index) => (
          <li
            key={stop.key}
            className="flex items-start gap-3 rounded-[20px] border-2 border-[#fff0f6] bg-[#fffafc] p-3"
          >
            <span
              aria-hidden
              className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white text-xl shadow-inner"
            >
              {stop.icon}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-[0.14em] text-[#8a6a78]">
                <span className="sr-only">Stop </span>
                {index + 1}. {stop.label} · {formatTime(stop.startMinutes)}
              </p>
              {stop.venue ? (
                <>
                  <p className="font-black text-[#3a2530]">{stop.venue.name}</p>
                  {stop.venue.address && (
                    <p className="text-sm text-[#6b5560]">{stop.venue.address}</p>
                  )}
                </>
              ) : (
                <p className="font-bold text-[#6b5560]">No place needed</p>
              )}
            </div>
          </li>
        ))}
      </ol>
      {routeUrl && (
        <a
          href={routeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#c7a6ff] py-3 font-black text-[#6b4a99] transition hover:bg-[#f5f0ff]"
        >
          🧭 Navigate the whole route
        </a>
      )}
    </section>
  );
}

// Venue photo with a calm fallback: no photo, a spent daily photo quota or a
// network hiccup all show the same pin tile, never a broken-image icon.
function VenueThumb({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div
        aria-hidden
        data-venue-thumb="placeholder"
        className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#ffeaf3] text-xl"
      >
        📍
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- proxied Places photo; next/image would re-proxy it
    <img
      src={src}
      alt=""
      width={48}
      height={48}
      loading="lazy"
      decoding="async"
      data-venue-thumb="photo"
      onError={() => setFailed(true)}
      className="h-12 w-12 shrink-0 rounded-xl bg-[#ffeaf3] object-cover"
    />
  );
}
