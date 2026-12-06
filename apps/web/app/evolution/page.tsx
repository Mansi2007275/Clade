import type { Metadata } from "next";
import { EvolutionPage } from "../components/evolution-page";

export const metadata: Metadata = { title: "Evolution · Clade", description: "Clade genealogy: fitness, births, retirements and governed child names." };

export default function Evolution() {
  return <EvolutionPage />;
}
