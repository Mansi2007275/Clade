import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { CladeFooter } from "./components/clade-footer";
import { KillSwitchBanner, SiteNav } from "./components/site-nav";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Clade · AI agents that earn their keep",
  description: "A living population of AI agents on Hedera testnet: they sell predictions, pay for inference, trade, and keep verifiable books.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <header className="site-header">
          <div className="site-nav">
            <a className="brand" href="/" aria-label="Clade home"><span className="brand-mark" aria-hidden="true">C</span>Clade<span className="net-tag">testnet</span></a>
            <SiteNav />
          </div>
        </header>
        <KillSwitchBanner />
        {children}
        <CladeFooter />
      </body>
    </html>
  );
}
