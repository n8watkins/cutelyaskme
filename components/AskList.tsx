import Link from "next/link";
import type { listAsks } from "@/lib/asks";
import { picturePath } from "@/lib/pictures";

type AskLine = Awaited<ReturnType<typeof listAsks>>[number];

/** What to say about an ask that isn't a date yet, and where a tap goes. */
function lineFor({ id, token, to, from, mine, state }: AskLine) {
  const gone = "No date came of it in time";
  if (!mine) {
    const next = state === "late" ? gone : "The plan shows up on your link";
    return { title: `${from} has your answer`, next, href: `/invite/${token}` };
  }
  const href = `/ask/${id}`;
  if (state === "late") return { title: `${to} said yes`, next: `${gone}. Ask again?`, href };
  if (state === "yes") return { title: `${to} said yes!`, next: "Find a time and a place in the middle", href };
  if (state === "no") return { title: `${to} can't make it`, next: "Now you know", href };
  return { title: `Waiting for ${to}`, next: "Send the link again, or see your card", href };
}

/** Asks that aren't dates yet, one line each. The whole line opens it. */
export function AskList({ asks, turn = false }: { asks: readonly AskLine[]; turn?: boolean }) {
  return (
    <ul className="grid gap-3">
      {asks.map((ask) => {
        const { title, next, href } = lineFor(ask);
        return (
          <li key={ask.id}>
            <Link
              href={href}
              className={`flex items-center gap-3 rounded-[20px] border-2 p-3 pr-4 transition ${
                turn ? "border-[#c22f6c] bg-[#ffeef5]" : "border-[#ffd6e8] bg-white hover:bg-[#fff7fb]"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- small files from our own site, no resizing service in between */}
              <img src={picturePath("ask", ask.look)!} alt="" width={64} height={64} className="h-16 w-16 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-black leading-tight text-[#3a2530]">{title}</span>
                <span className="mt-0.5 block text-sm leading-snug text-[#7a5a68]">{next}</span>
              </span>
              {turn ? (
                <span className="shrink-0 rounded-full bg-[#c22f6c] px-4 py-2 text-sm font-black text-white">Plan it</span>
              ) : (
                <span aria-hidden className="shrink-0 text-[#8a6a78]">
                  →
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
