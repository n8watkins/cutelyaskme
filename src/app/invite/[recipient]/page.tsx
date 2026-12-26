import { auth } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { LazyDatePlanner } from "@/components/date-planner/LazyDatePlanner";
import EdgePage, { primaryAction, secondaryAction } from "@/components/EdgePage";
import { FlowPage } from "@/components/flow/FlowPage";
import { LiveAskedSide } from "@/components/flow/LiveAskedSide";
import { askedView, askState, findAskByToken } from "@/lib/asks";
import { db } from "@/lib/db";
import { invites } from "@/lib/db/schema";
import { nowIn } from "@/lib/flow/times";
import { withoutToken } from "@/lib/invite-token";
import { getLook } from "@/lib/looks";
import { sharePicture } from "@/lib/pictures";
import { formatName, formatRecipientName } from "@/lib/planner-copy";

type InvitePageProps = {
  params: Promise<{ recipient: string }>;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Once per request: the page needs it as much as the title does. */
const findAsk = cache(findAskByToken);

// What a link looks like in their messages. Name slugs are public (they're in
// the URL), so those get the name. An ask gets the name of whoever sent it, which
// is what makes someone open a link, and the card in the look they picked. Older
// invites stay generic, with the picture from opengraph-image.tsx.
export async function generateMetadata({
  params,
}: InvitePageProps): Promise<Metadata> {
  const { recipient } = await params;

  let name: string | null = null;
  if (UUID_RE.test(recipient)) {
    const saved = await findAsk(recipient);
    if (saved) {
      const { fromName, look } = saved.ask;
      const isSet = askState(saved) === "set";
      const title = isSet ? `Your date with ${fromName}` : `${fromName} has a question for you`;
      const description = "Tap to open. No app and no account needed.";
      const picture = {
        url: sharePicture(look, isSet ? "date" : "ask"),
        width: 1200,
        height: 630,
        alt: isSet ? "It's a date!" : getLook(look).question,
      };
      return {
        title: `${title} - Cutely Ask Me`,
        description,
        robots: { index: false, follow: false },
        openGraph: { title, description, images: [picture] },
        twitter: { card: "summary_large_image", title, description },
      };
    }
  } else {
    try {
      const formatted = formatRecipientName(recipient);
      if (formatted !== "Hey") name = formatted;
    } catch {
      // Malformed percent-encoding — keep the generic copy.
    }
  }

  const title = name
    ? `${name}, you're invited on a date 💌`
    : "You're invited on a date 💌";
  const description =
    "Someone special planned something cute for you. Open the invite to answer.";

  return {
    title: `${title} - Cutely Ask Me`,
    description,
    openGraph: { title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function InvitePage({ params }: InvitePageProps) {
  const { recipient } = await params;

  if (UUID_RE.test(recipient)) {
    const saved = await findAsk(recipient);
    if (saved) {
      const { userId } = await auth();
      return (
        <FlowPage>
          {userId === saved.invite.senderId ? <OwnAsk id={saved.invite.id} to={saved.invite.recipientName} /> : null}
          <LiveAskedSide view={askedView(saved, new Date())} guess={nowIn(saved.ask.timezone)} />
        </FlowPage>
      );
    }

    // An invite from before the ask flow. Those keep the planner they started in.
    const [invite] = await db
      .select({ recipientName: invites.recipientName, status: invites.status, token: invites.token, location: invites.location, senderAvatarSrc: invites.senderAvatarSrc })
      .from(invites)
      .where(eq(invites.token, recipient))
      .limit(1)
      .catch(withoutToken);

    if (!invite) {
      return (
        <EdgePage
          emoji="🔍"
          label="Invite not found"
          title="There's no invite behind this link."
          actions={
            <>
              <Link href="/ask" className={primaryAction}>
                Ask someone out
              </Link>
              <Link href="/" className={secondaryAction}>
                Go home
              </Link>
            </>
          }
        >
          It may be old, or cut short on the way. Open it again from the text they sent you.
        </EdgePage>
      );
    }

    if (invite.status === "completed") {
      return (
        <main className="flex min-h-svh items-center justify-center px-4">
          <div className="text-center">
            <div className="mb-4 text-5xl">💌</div>
            <h1 className="text-2xl font-black text-[#3a2530]">
              Already completed!
            </h1>
            <p className="mt-2 text-[#8a6a78]">
              This date has already been planned.
            </p>
            <a
              href={`/api/invites/redeem?token=${encodeURIComponent(invite.token)}`}
              className="mt-6 inline-block rounded-full bg-[#ff7aaa] px-6 py-3 font-black text-white"
            >
              View your plan
            </a>
          </div>
        </main>
      );
    }

    return (
      <LazyDatePlanner
        recipientName={formatName(invite.recipientName)}
        inviteToken={invite.token}
        location={invite.location ?? null}
        avatarSrc={invite.senderAvatarSrc ?? null}
      />
    );
  }

  return <LazyDatePlanner recipientName={formatRecipientName(recipient)} />;
}

/** They opened their own link to see what the other one gets. */
function OwnAsk({ id, to }: { id: string; to: string }) {
  return (
    <p className="bg-[#2b1526] px-5 py-3 text-center font-bold leading-snug text-white">
      This is what {to} sees.{" "}
      <Link href={`/ask/${id}`} className="inline-block py-1 font-black underline decoration-2 underline-offset-4">
        Back to your side
      </Link>
    </p>
  );
}
