import type { Metadata, Viewport } from "next";
import { JetBrains_Mono } from "next/font/google";
import "./globals.css";
import ToastManager from "@/components/notifications/ToastManager";

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const viewport: Viewport = {
  colorScheme: "dark",
};

export const metadata: Metadata = {
  title: "Strategy Research Terminal | Quantitative Backtesting Suite",
  description: "A backtesting terminal for people interested in trading. Set built-in strategy parameters by hand, run deterministic event-driven simulations with live risk metrics, and tune them with a walk-forward optimizer. AI is used only to pick a stock universe and to write the performance report.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`h-full antialiased dark ${mono.variable}`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-mono">
        {children}
        <ToastManager />
      </body>
    </html>
  );
}
