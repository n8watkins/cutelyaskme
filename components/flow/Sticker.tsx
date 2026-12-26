import { getActivity } from "@/lib/activities";
import type { LookId } from "@/lib/looks";
import { picturePath } from "@/lib/pictures";

/**
 * An idea as a sticker: its drawing, or its emoji on a round sticker until
 * someone draws it. Decoration, so always put the name next to it.
 */
export function Sticker({ id, look, className = "" }: { id: string; look?: LookId; className?: string }) {
  const activity = getActivity(id);
  const picture = picturePath(id, look);
  if (picture) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small files from our own site, no resizing service in between
      <img src={picture} alt="" loading="lazy" decoding="async" draggable={false} className={`sticker ${className}`} />
    );
  }
  return (
    <span aria-hidden className={`sticker sticker-emoji tint-${activity?.group ?? "good"} ${className}`}>
      <span>
        <span>{activity?.emoji ?? "💌"}</span>
      </span>
    </span>
  );
}
