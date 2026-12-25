import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { Landing } from "@/components/landing/Landing";

export const metadata: Metadata = {
  title: "Cutely Ask Me: build your perfect date",
  description:
    "Swipe the date ideas you love and watch your night come to life, from golden hour to the last song. Then ask them, with a No button that runs away.",
};

export default async function Home() {
  const { userId } = await auth();
  if (userId) redirect("/dashboard");
  return <Landing />;
}
