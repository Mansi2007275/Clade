// pnpm buy:prediction
//
// TEAM TEST PURCHASE: buys one HBAR/USD prediction from the operator account (CLADE_HCS_OPERATOR). The operator is a
// team account, so this payment is internal and never counts as external revenue. External buyers use the dashboard.
import { BaseError } from "viem";
import { createPaidFetch } from "./buyer.ts";

async function buy() {
  const origin = process.env.CLADE_PUBLIC_ORIGIN;
  const buyer = process.env.CLADE_HCS_OPERATOR;
  const key = process.env.CLADE_HCS_OPERATOR_KEY;
  const quant = process.env.CLADE_QUANT_ACCOUNT;
  if (!origin || !buyer || !key || !quant) throw new Error("Set CLADE_PUBLIC_ORIGIN, CLADE_HCS_OPERATOR(_KEY) and CLADE_QUANT_ACCOUNT");
  const pay = createPaidFetch(buyer, key, quant, process.env.CLADE_PREDICTION_MAX_TINYBAR ?? "100000000");
  const { response, settlement } = await pay(new URL("/a/quant/predict", origin), { headers: { "ngrok-skip-browser-warning": "1" } });
  const prediction = await response.json();
  console.log(JSON.stringify({ label: "TEAM TEST PURCHASE (internal, not external revenue)", buyer, settlement: settlement.transaction,
    payment: `https://hashscan.io/testnet/transaction/${settlement.transaction}`, prediction }, null, 2));
}

try { await buy(); } catch (error) {
  console.error(error instanceof BaseError ? error.shortMessage : error instanceof Error ? error.message : "Prediction purchase failed");
  process.exitCode = 1;
}
