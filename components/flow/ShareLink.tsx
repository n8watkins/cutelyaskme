"use client";

import { useState, useSyncExternalStore } from "react";
import { Icon } from "./icons";
import { MainButton, QuietButton } from "./ui";

const never = () => () => {};

/**
 * Hands the link to whatever they text with. The app never sends it itself, so
 * it always comes from them.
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
  url: string;
  onShared?: () => void;
  /** The demo passes it to the other phone on the page instead. */
  deliver?: () => void;
}) {
  // Nearly every phone has a share sheet, few computers do.
  const sheet = useSyncExternalStore(never, () => typeof navigator.share === "function", () => true);
  const [said, setSaid] = useState<string | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${message} ${url}`);
      setSaid(`Copied. Paste it in your chat with ${them}.`);
      onShared?.();
    } catch {
      setSaid(`Copying didn't work here. This is the link: ${url}`);
    }
  };
  const share = async () => {
    if (deliver) {
      deliver();
      onShared?.();
      return;
    }
    if (!sheet) return copy();
    try {
      await navigator.share({ text: message, url });
      onShared?.();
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
        {sheet || deliver ? label : "Copy the link"}
      </MainButton>
      {sheet && !deliver ? (
        <QuietButton className="mt-2" onClick={copy}>
          <Icon name="copy" className="h-5 w-5" />
          Copy the link
        </QuietButton>
      ) : null}
    </div>
  );
}
