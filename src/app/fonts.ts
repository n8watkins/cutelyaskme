import { Bagel_Fat_One } from "next/font/google";

/** The big round letters of the ask flow. Loaded only by the pages that use it. */
export const bagel = Bagel_Fat_One({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-bagel",
  display: "swap",
});
