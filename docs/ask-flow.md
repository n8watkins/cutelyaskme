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
ideas, and hears why each idea was left out.

After the date it's a memory: `/ask/[id]` sends its asker on to `/plan/[id]`, where
the photos and the scrapbook are.

## Who sees what

- **The asker never sees where the asked person is coming from.** Only about how
  long it takes them, to the nearest five minutes. The area never leaves the
  server. It is deleted once the date is set, or two months after the answer when
  no date came of it (`forgetOldAreas`, which runs with the notifications).
- The asker does see what the asked person needs ("vegetarian", "step-free") and
  their note. The screen says so.
- The link works like a key, and the asker has it too. So after the answer is in,
  the link shows the asked person's picks back, and nothing else about them.
- A surprise shows the asked person when and where to be, and the rest once the date
  starts.
- Logs never carry a name, a token, an area or a note.

## What we store

One row in `asks` for each ask, next to its row in `invites`. The JSON columns
hold the types in `lib/flow/types.ts`.

| Column | |
|---|---|
| `invite_id` | Primary key, and a foreign key to `invites.id` |
| `from_name` | What the asker calls themselves on the card |
| `look` | An id from `lib/looks.ts` |
| `times` | `TimeKey[]`, the times on the card |
| `timezone` | IANA zone all the times are read in |
| `answer` | `Answer`. `area` is removed once the date is set |
| `answered_at`, `answered_by` | `answered_by` is their user id when they were signed in |
| `declined_at`, `decline_note` | A no, and what they said with it |
| `half` | `AskerHalf` |
| `plans` | `{ plans: Plan[], leftOut: LeftOut[] }`, places included |
| `planned_at` | When the plans were made |
| `chosen` | `{ plan: Plan, mode }`, the plan that became the date, as both of them see it |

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
| `POST /api/asks` | Signed in | `{ ask: Ask, timeZone }` | `{ id, token }` |
| `POST /api/asks/reply` | Anyone with the link, except the asker | `{ token, answer: Answer }` or `{ token, decline: true, note }` | `{ ok: true }` |
| `POST /api/asks/[id]/plans` | The asker | `{ half: AskerHalf }` | `{ plans, leftOut }` |
| `POST /api/asks/[id]/date` | The asker | `{ choice: Choice, mode: "share" \| "surprise" }` | `{ planId }` |
| `POST /api/areas` | Signed in, or with the token of an ask that is still open | `{ q }` or `{ lat, lng }`, and `token` | `{ areas: Area[] }` |

- A reply counts once. After that, and once the date is set, the answer is 409.
- `plans` may be asked for again while the date isn't set. It replaces the old ones.
- `date` rebuilds the plan with `applyChoice`, so a browser can only pick what was
  on offer. In one transaction it creates `date_plans` and `plan_stops`, completes
  the invite, removes the asked person's area, and queues `plan_ready`.
- `POST /api/plans`, the old planner's route, refuses an invite that has an ask.

## What a plan costs

`draftPlans` decides which ideas to look up before anything is spent: never more
than six searches for three plans. Parks and viewpoints come from the open map for
free, and every search is kept for a day. Changing the start, swapping a place or
dropping a stop costs nothing, because the other places are stored with the plan.

An idea that made it into no plan comes back in `leftOut` with a reason: wrong `time`
or `season`, against their `needs`, no `place` nearby, only places that are `closed`
or too `far`, no `room` in the evening, or a look-up that `failed`.

Typing an area looks through the list in `lib/areas.ts` first, in the browser. Only
when it isn't there, and only when someone taps "Look up", does it ask
OpenStreetMap, which allows one request a second and no search while you type.

## The demo

`/demo` is the same screens with a pretend server (`components/flow/Demo.tsx`). It
saves nothing and looks nothing up: its places are the 197 in
`lib/flow/sample-places.ts`, real ones around Los Angeles. `lib/flow/demo.test.ts`
checks that the story it tells (`lib/flow/demo.ts`) always ends in three dates in
the middle.
