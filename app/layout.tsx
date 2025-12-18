import type { Metadata } from "next";
import { DM_Mono, Manrope } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { ChunkLoadRecovery } from "@/components/ChunkLoadRecovery";
import { DevErrorLogger } from "@/components/DevErrorLogger";

const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-manrope",
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  display: "swap",
  weight: ["300", "400", "500"],
  variable: "--font-dm-mono",
});

export const metadata: Metadata = {
  title: "HyperbookLM",
  description:
    "Powered by Hyperbrowser + GPT-5.2 - Research notebook with summaries, mindmaps, and media overviews.",
  icons: {
    icon: "/hyperbrowser_symbol-light.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${manrope.variable} ${dmMono.variable}`}>
        <ChunkLoadRecovery />
        {process.env.NODE_ENV === "development" ? <DevErrorLogger /> : null}
        {children}
        <Toaster />
      </body>
    </html>
  );
}
