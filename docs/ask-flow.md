# From an ask to a date

How two people get from "will you go on a date with me?" to a time, a place and a
plan that suits both. One link, two phones, and only the person asking needs an
account.

## What each of them does

"Asker" sends the ask. "Asked" gets it. The screens live in `components/flow/`.
To see both sides without an account, open `/demo`.

| | Asker | Asked |
|---|---|---|
| 1 | Writes the card and picks a look | |
| 2 | Marks when they're free | |
| 3 | Signs in, then texts the link | |
| 4 | | Opens the link: yes, or a kind no |
| 5 | | Picks up to five ideas out of about 150 |
| 6 | | Marks which times work, or suggests others |
| 7 | | Says roughly where they're coming from and how far they'd go |
| 8 | | Adds anything we should know, and sends it back |
| 9 | Sees what they picked, adds their own, says where they're coming from | |
| 10 | Gets up to three plans, changes one, sends it | |
| 11 | It's a date | It's a date |

Steps 1 and 2 are at `/ask` and need no account. The draft stays on that phone, and
`/ask/send` is where signing in turns it into a link. From then on the asker's page
is `/ask/[id]`, and the asked person's is `/invite/[token]`, the same link from the
question to the date.

When none of the offered times work, the asked person suggests their own and the
asker picks one of those. When no plan fits, the asker can go further or change the
ideas, and hears why each idea was left out. When the maps didn't answer for one of
them, "Look for places again" tries once more with the same answers.

When every day they picked goes by without a date, both pages say so and lead to a new
ask. Nothing is stored for that: `isLate` in `lib/asks.ts` works it out.

Every screen has its own address (`#picks`, `#plan-2`), so the phone's back button goes
one screen back instead of leaving (`useSteps` in `components/flow/hooks.ts`). What's
filled in stays on that phone until it's sent, changes to a plan included (`useDraft`).

After the date it's a memory. `/ask/[id]` sends its asker on to `/plan/[id]`, where
the photos and the scrapbook are. The asked person's link offers "Keep it, with
photos", which puts the same page in their account once they sign in.

## Who sees what

- **The asker never sees where the asked person is coming from.** Only about how
  long it takes them, to the nearest five minutes. The area never leaves the
  server. It is deleted once the date is set, or two months after the answer when
  no date came of it (`forgetOldAreas`, which runs with the notifications). The plans
  that were made from it go at the same moment.
- The asker does see what the asked person needs ("vegetarian", "step-free") and
  their note. The screen says so.
- Minutes to places on a map lead back to the point they were counted from, and the
  asker can ask for new plans all day. So before the asked person's area is saved, it
  moves to the middle of a square of 0.05 degrees, about three miles wide
  (`lib/ask-input.ts`). That square is the most anyone can work out. The price is
  minutes that are off by a few.
- The link works like a key, and the asker has it too. So after the answer is in,
  the link shows the asked person's picks back, and nothing else about them.
- A surprise shows the asked person when and where to be, and the rest once the date
  starts.
- The app's own log lines and error reports never carry a name, a token, an area or a
  note. Cloudflare's request log is separate: it keeps the address of every request, and
  an invite's link is an address. Whoever can open the Cloudflare account can read it.
  `"logs": { "invocation_logs": false }` under `observability` in `wrangler.jsonc` turns
  it off.

## What we store

One row in `asks` for each ask, next to its row in `invites`. The JSON columns
hold the types in `lib/flow/types.ts`.

| Column | |
|---|---|
| `invite_id` | Primary key, and a foreign key to `invites.id` |
| `from_name` | What the asker calls themselves on the card |
| `look` | An id from `lib/looks.ts` |
| `times` | `TimeKey[]`, the times on the card |
| `timezone` | IANA zone all the times are read in. At first the one of the phone that wrote the card, and from the first plans on the one where they meet (`lib/place-zone.ts`) |
| `answer` | `Answer`. `area` is only the square they come from, and is removed once the date is set |
| `answered_at`, `answered_by` | `answered_by` is their user id when they were signed in |
| `declined_at`, `decline_note` | A no, and what they said with it |
| `half` | `AskerHalf` |
| `plans` | `{ plans: Plan[], leftOut: LeftOut[] }`, places included. Removed once the date is set |
| `planned_at` | When the plans were made. The asker's page goes by it when it has old and new ones at once, after going back or in a second tab |
| `chosen` | `{ plan: Plan, mode }`, the plan that became the date, as both of them see it, without the places that weren't picked |

The `invites` row works as before, with these meanings for a new ask:

- `recipient_email` is `''`. The asker sends the link themselves.
- `location` stays empty. It means "where the date is" and the asked person sees it.
- `status` is `pending` until the date is set, then `completed`, which is also when
  the `date_plans` row appears. A no makes it `cancelled`.

A date that is called off keeps its rows. `date_plans.canceled_at` is set, both pages
say so, and the asker can only start a new ask.

An invite without a row in `asks` is an old one. It keeps the old planner.

## Routes

Every route checks its caller and its body itself (`lib/ask-input.ts`), and answers
`{ message }` with the status when it refuses. An ask holds at most 84 times, three
weeks of four parts a day, and nothing more than 60 days ahead.

| Route | Who | Body | Answers |
|---|---|---|---|
| `POST /api/asks` | Signed in | `{ ask: Ask, timeZone, id }` | `{ id, token }` |
| `POST /api/asks/reply` | Anyone with the link, except the asker | `{ token, answer: Answer }` or `{ token, decline: true, note }` | `{ ok: true }` |
| `POST /api/asks/[id]/plans` | The asker | `{ half: AskerHalf }` | `{ plans, leftOut, half, at }`, with `half` as it was saved and `at` from `planned_at` |
| `POST /api/asks/[id]/date` | The asker | `{ choice: Choice, mode: "share" \| "surprise" }` | `{ planId }` |
| `POST /api/areas` | Signed in, or with the token of an ask that is still open | `{ q }` or `{ lat, lng }`, and `token` | `{ areas: Area[] }` |

- `id` is the card's own, a UUID the browser makes when the card is first sent. The same
  card sent again, because the first answer got lost on the way, gives the same link.
- A reply counts once. After that, and once the date is set, the answer is 409.
- Days that are over are left out of the times, because midnight can pass while
  someone is choosing. Only a list with nothing left is refused.
- `plans` may be asked for again while the date isn't set. It replaces the old ones.
  When even the middle is more than two hours' drive for both, it answers 409 before
  anything is looked up.
  A plan's id holds its time, so a choice from the old ones can't set another day.
- `date` rebuilds the plan with `applyChoice`, so a browser can only pick what was
  on offer. In one transaction it creates `date_plans` and `plan_stops`, completes
  the invite, removes the asked person's area and the plans, and queues `plan_ready`.
- `POST /api/plans`, the old planner's route, refuses an invite that has an ask.

## What a plan costs

`draftPlans` decides which ideas to look up before anything is spent: never more
than six searches for three plans. Parks and viewpoints come from the open map for
free, and every search is kept for a day. Changing the start, swapping a place or
dropping a stop costs nothing, because the other places are stored with the plan.
Asking for the same plans twice at once, from a second tab or after a reload, waits
for the searches that are already under way instead of paying again.

A place counts when it's around the middle, or when it takes neither of them longer than
they said they'd go (`isInReach` in `lib/flow/places.ts`). So the only ice rink in town can
be in a plan without being halfway, and "I could go further" brings in more. The open map
only knows what's inside the circle it's asked about. When that's nothing, it gets one
more, wider look.

The whole look-up gets 15 seconds, and each request at most 8 of those. What isn't
back by then is left out as `failed`, and the plans are made from the rest.

An idea that made it into no plan comes back in `leftOut` with a reason: wrong `time`
or `season`, too `dark` or still too `light` by then, against their `needs`, no `place`
nearby, only places that are `closed` or too `far`, no `room` in the evening, a look-up
that `failed`, or no look-ups left until tomorrow (`limit`).

The sticker sheet goes by the same rules (`lib/flow/sheet.ts`), so on a December evening
it has no picnic. Where they'll meet isn't known yet at that point, so it uses the sun over
Los Angeles.

Each search counts against the day's limits (`lib/api-limits.ts`) before it's made. One
that Google turns away costs nothing, so it's given back. One that takes too long isn't.

Typing an area looks through the list in `lib/areas.ts` first, in the browser. That
list is around Los Angeles, so below its matches there's always a way to look
somewhere else up. Only when someone taps that does it ask OpenStreetMap, which
allows one request a second and no search while you type.

## The demo

`/demo` is the same screens with a pretend server (`components/flow/Demo.tsx`). It
saves nothing and looks nothing up: its places are the 197 in
`lib/flow/sample-places.ts`, real ones around Los Angeles. That's only a few for each idea,
so here a trip can be longer than they said. `lib/flow/demo.test.ts`
checks that the story it tells (`lib/flow/demo.ts`) always ends in three dates in
the middle.
