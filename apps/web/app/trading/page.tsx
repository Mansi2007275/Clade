import type { Metadata } from "next";
import { TradingPage } from "../components/trading-page";

export const metadata: Metadata = { title: "Trading desk · Clade", description: "The Clade treasurer: paid advice, guards and SaucerSwap trades on Hedera testnet." };

export default function Trading() {
  return <TradingPage />;
}
