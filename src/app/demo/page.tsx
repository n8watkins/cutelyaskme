import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Demo } from "@/components/flow/Demo";
import { FlowPage } from "@/components/flow/FlowPage";
import { WAITLIST_URL } from "@/lib/landing";
import { SITE_PICTURE } from "@/lib/pictures";

const title = "Try it as both of you";
const description =
  "A demo of Cutely Ask Me on two phones: ask, answer, and get a date that suits you both. Nothing is sent.";

export const metadata: Metadata = {
  title: `${title} - Cutely Ask Me`,
  description,
  openGraph: {
    title,
    description,
    images: [{ url: SITE_PICTURE, width: 1200, height: 630, alt: "Will you go on a date with me?" }],
  },
};

export const viewport: Viewport = { themeColor: "#2b1526" };

export default function DemoPage() {
  return (
    <FlowPage>
      <h1 className="sr-only">Cutely Ask Me demo: both phones</h1>
      <Demo
        intro={
          <Link href="/" className="flow-name mb-6 inline-flex min-h-11 items-center text-2xl">
            Cutely Ask Me
          </Link>
        }
        next={
          <a
            href={WAITLIST_URL}
            className="flex min-h-13 w-full items-center justify-center rounded-full bg-[#ff7aaa] px-5 text-lg font-black text-[#2b1526]"
          >
            Join the waitlist
          </a>
        }
      />
    </FlowPage>
  );
}
