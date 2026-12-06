import type { Metadata } from "next";
import { ProfitPage } from "../components/profit-page";

export const metadata: Metadata = { title: "Profit · Clade", description: "External revenue, costs and net for the Clade fleet, verified on Hedera testnet." };

export default function Profit() {
  return <ProfitPage />;
}
