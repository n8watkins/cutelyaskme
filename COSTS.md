# Cost Breakdown

All pricing as of June 2026, Google Places as of December 2026. This is a personal-scale app — estimates assume a few dozen uses/month.

---

## Free Tiers

### Vercel — Hosting
- Serverless functions, static assets, CDN, automatic SSL
- 100 GB bandwidth/month on Hobby plan — more than enough

### Turso — Database
- 500 databases, 9 GB storage, 1 billion row reads/month
- Free tier covers personal use indefinitely

### Clerk — Authentication
- 10,000 monthly active users free
- Unlimited sign-ins, social OAuth, email magic links

### Resend — Email
- 3,000 emails/month, 100/day free
- Sends invite + plan-confirmed emails

### Google Places API (New) — Venue search
- Free tier is **per SKU, per month** (the old $200/mo credit was retired March 2025):
  - Text Search (Enterprise): 1,000/mo, then $35/1k. Asking for the rating or the
    price level is what makes it Enterprise; without those two it would be Pro
    (5,000/mo, then $32/1k)
  - Place Details with reviews (Enterprise + Atmosphere): 1,000/mo, then $25/1k
  - Photo media: 1,000/mo ($7/1k after) - one photo per venue per search page, watch this one
- A call is billed once, for its dearest field. So the number of ratings, the
  opening hours and whether a place is still open come with the same search for
  nothing, and save a Details call each
- **One build of three plans costs at most $0.21**: six searches at most, and
  nothing while the month's 1,000 free ones last. Parks and viewpoints come from
  OpenStreetMap for free, and a search is kept for a day. Swapping a place, moving
  the start or dropping a stop afterwards costs nothing. Past the free photos, a
  photo of a place nobody has looked at yet is another $0.007
- The app stops itself at 150 searches a day, 15 per person (`lib/api-limits.ts`).
  That is 25 builds, two per person. **It does not keep the month free**: 150 every
  day is 4,500 a month, up to $122.50. Staying free means about 33 a day, or five
  builds
- Requires a Google Cloud billing account (credit card on file). The console's
  daily quota is the only cap Google itself enforces, so set it to what you're
  willing to pay for
- Searches are explicit per-stop actions (zero calls on page load); results
  cached in the DB (details 7 days, 30 once a place is 👍-liked)
- A daily usage meter lives in `/settings` ("Google Places: N calls today")
- Review excerpts and hours come from a single details call; "powered by
  Google" attribution shown wherever Places data renders

### Gemini 3.1 Flash Lite — itinerary notes, activity ideas, memory poems
- 1,500 free requests/day, 15/minute
- Personal use never exceeds this

### Cloudinary — memory photos
- ~25 free credits/month (1 credit ≈ 1 GB storage / 1 GB bandwidth / 1k
  transforms, shared) with built-in resize/optimize/CDN
- Signed direct uploads from the browser; assets are destroyed when removed
  from a gallery, so storage doesn't accumulate orphans

### Google Routes API — travel times between stops
- `computeRoutes` on the **Essentials SKU**: 10,000 free calls/month.
- The field mask requests only `routes.duration` + `routes.distanceMeters`, and traffic-aware routing, waypoint optimization, and location modifiers are never enabled - any of those would move calls to a pricier SKU.
- One call per drive leg; legs under 0.8 mi add one walk-mode call.
- Uses the same server key as Places (`GOOGLE_PLACES_API_KEY`, Routes API enabled on the project).
- Results cached 30 days in the DB; haversine fallback if unreachable.

### Map display — Google Maps JavaScript API
- 10,000 free map loads/month (Essentials SKU), then ~$7/1k
- Browser key (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`) restricted to this API +
  site referrers; quota caps make overage impossible
- Also satisfies Google's terms for showing Places data on a Google map

### Geocoding — Nominatim + Overpass
- Nominatim geocoding and area search + Overpass natural-place search: free,
  server-side, cached, with a proper User-Agent
- Nominatim allows a whole app one request a second and blocks one that asks more.
  `lib/geocoder.ts` keeps to that, so past a few people at once someone is told to
  try again in a minute
- Overpass's main server asks a whole app to stay under about 100 searches a day,
  and a commercial one to pay for a server or run its own. We count them
  (`/settings`) but don't stop at a number. A `dailyBudget` for `overpass` in
  `lib/api-limits.ts` would stop the new flow at one

### web-push — date notifications
- Self-generated VAPID keys, browser push infrastructure is free

---

## Total monthly cost: $0 at personal scale

Every component in this app has a free tier that comfortably covers personal use.
Place searches are the first thing that could go past theirs: 1,000 a month is
about 166 builds of three plans.

---

## Required API Keys

| Key | Where to get | Cost |
|---|---|---|
| `GOOGLE_PLACES_API_KEY` | console.cloud.google.com | Free up to 1,000 searches/mo (billing account required) |
| `GEMINI_API_KEY` | Google AI Studio | Free |
| `CLERK_*` keys | clerk.com | Free |
| Cloudflare Email Service | `send_email` binding, no key | Included with Workers Paid (3,000/mo) |
| `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` | turso.tech | Free |
| `CLOUDINARY_*` keys | cloudinary.com | Free |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | console.cloud.google.com | Free (10k loads/mo) |
| `VAPID_*` keys | `npx web-push generate-vapid-keys` | Free |

The only real launch cost is the **cutelyask.me domain registration**
(~$10–25/yr, not yet purchased).

