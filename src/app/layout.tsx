import type { Metadata } from "next";
import { Bricolage_Grotesque, Manrope } from "next/font/google";
import { MotionConfig } from "framer-motion";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { CursorGlow } from "@/components/CursorGlow";
import { Navbar } from "@/components/Navbar";
import { ToastProvider } from "@/components/ToastProvider";
import { VoiceGenieProvider } from "@/components/VoiceGenieProvider";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
  weight: ["500", "600", "700", "800"],
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Twiggy Genie — Safe AI Food Ordering",
  description:
    "Order food conversationally with MCP tools and hard-coded allergen, diet, budget, and confirmation guardrails.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${bricolage.variable} ${manrope.variable}`}>
      <body className="relative min-h-screen bg-[#0B0714] text-[#F7F3FF] antialiased">
        <MotionConfig reducedMotion="user">
          <ToastProvider>
            <VoiceGenieProvider>
              <AmbientBackdrop />
              <CursorGlow />
              <div className="relative z-10 flex min-h-screen flex-col">
                <Navbar />
                <div className="flex-1 pb-16 md:pb-0">{children}</div>
              </div>
            </VoiceGenieProvider>
          </ToastProvider>
        </MotionConfig>
      </body>
    </html>
  );
}
