import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Sometype_Mono, Yatra_One } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

/** Lettering from hand-painted Mumbai signs. Headings only. */
const sign = Yatra_One({ weight: "400", subsets: ["latin", "devanagari"], variable: "--font-sign" });
/** Covers Latin and Devanagari, so replies in Hindi match the rest. */
const ui = Anek_Devanagari({ axes: ["wdth"], subsets: ["latin", "devanagari"], variable: "--font-ui" });
/** For the bill and the kitchen tickets. */
const bill = Sometype_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-bill" });

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food by chatting. You write the rules, and every dish is checked against them.",
};
export const viewport: Viewport = { themeColor: "#0b6663" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sign.variable} ${ui.variable} ${bill.variable}`}>
      <body>{children}</body>
    </html>
  );
}
