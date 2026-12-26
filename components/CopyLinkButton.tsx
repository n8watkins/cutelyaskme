"use client";

import { useEffect, useState } from "react";

export function CopyLinkButton({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(`${window.location.origin}/invite/${token}`).then(
          () => setCopied(true),
          () => undefined,
        )
      }
      className="rounded-full border-2 border-[#ffd6e8] px-3 py-1 text-xs font-black text-[#8a6a78]"
    >
      {copied ? "Copied!" : "Copy link"}
    </button>
  );
}
