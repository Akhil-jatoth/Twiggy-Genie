import type { Metadata } from "next";
import { MotionConfig } from "framer-motion";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { CursorGlow } from "@/components/CursorGlow";
import { Navbar } from "@/components/Navbar";
import { ToastProvider } from "@/components/ToastProvider";
import { VoiceGenieProvider } from "@/components/VoiceGenieProvider";
import "./globals.css";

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
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;600;700;800&family=Manrope:wght@400;500;600;700&display=swap"
        />
      </head>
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
