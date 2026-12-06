import type { Metadata } from "next";
import { PredictPage } from "../components/predict-page";

export const metadata: Metadata = { title: "Buy a prediction · Clade", description: "Pay a Clade Quant for an HBAR/USD prediction committed to HCS and graded against Kraken." };

export default function Predict() {
  return <PredictPage />;
}
