"use client";

import { useState, useSyncExternalStore } from "react";
import { Icon } from "./icons";
import { MainButton, QuietButton } from "./ui";

const never = () => () => {};

/**
 * Hands the link, or only some words, to whatever they text with. The app never
 * sends it itself, so it always comes from them.
 */
export function ShareLink({
  them,
  label,
  message,
  url,
  onShared,
  deliver,
}: {
  them: string;
  label: string;
  /** What goes in the text, in front of the link. */
  message: string;
  url?: string;
  /** Copied is only halfway: they still have to paste it. */
  onShared?: (how: "sent" | "copied") => void;
  /** The demo passes it to the other phone on the page instead. */
  deliver?: () => void;
}) {
  // Nearly every phone has a share sheet, few computers do.
  const sheet = useSyncExternalStore(never, () => typeof navigator.share === "function", () => true);
  const [said, setSaid] = useState<string | null>(null);

  const text = url ? `${message} ${url}` : message;
  const what = url ? "link" : "message";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setSaid(`Copied. Paste it in your chat with ${them}.`);
      onShared?.("copied");
    } catch {
      setSaid(`Copying didn't work here. This is the ${what}: ${url ?? message}`);
    }
  };
  const share = async () => {
    if (deliver) {
      deliver();
      onShared?.("sent");
      return;
    }
    if (!sheet) return copy();
    try {
      await navigator.share({ text: message, url });
      onShared?.("sent");
    } catch (error) {
      // Closing the sheet isn't a problem. Anything else is, so copy it instead.
      if (!(error instanceof DOMException && error.name === "AbortError")) await copy();
    }
  };

  return (
    <div>
      <p role="status" className="empty:hidden mb-3 break-words text-center font-extrabold">
        {said}
      </p>
      <MainButton onClick={share}>
        <Icon name="send" className="h-5 w-5" />
        {sheet || deliver ? label : `Copy the ${what} for ${them}`}
      </MainButton>
      {sheet && !deliver ? (
        <QuietButton className="mt-2" onClick={copy}>
          <Icon name="copy" className="h-5 w-5" />
          Copy the {what}
        </QuietButton>
      ) : null}
    </div>
  );
}
