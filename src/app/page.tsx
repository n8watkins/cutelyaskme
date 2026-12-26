import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { bagel } from "@/app/fonts";
import { Landing } from "@/components/landing/Landing";
import { likelyNow } from "@/lib/flow/times";
import { SITE_PICTURE } from "@/lib/pictures";

export const metadata: Metadata = {
  title: "Cutely Ask Me: ask cutely, meet in the middle",
  description:
    "Text them a card. They tap what sounds fun and when they're free, and you both get a real plan: a time, a place and a fair trip.",
  openGraph: { images: [{ url: SITE_PICTURE, width: 1200, height: 630, alt: "Will you go on a date with me?" }] },
};

export default async function Home() {
  const { userId } = await auth();
  if (userId) redirect("/dashboard");

  return (
    <div className={`${bagel.variable} flex flex-1 flex-col`}>
      <Landing today={likelyNow().today} />
    </div>
  );
}
