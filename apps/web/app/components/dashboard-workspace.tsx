"use client";

import { useEffect, useState } from "react";
import { AgentBooks } from "./agent-books";
import { LineageStatus } from "./lineage-status";
import { PredictionBuy } from "./prediction-buy";
import { TokenReport } from "./token-report";
import { TradingDesk } from "./trading-desk";

const transactionKey = "clade.lastPayment";
const transactionPattern = /^\d+\.\d+\.\d+-\d{1,12}-\d{9}$/;

export function DashboardWorkspace() {
  const [transaction, setTransaction] = useState<string>();
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(transactionKey);
      if (saved && transactionPattern.test(saved)) setTransaction(saved);
    } catch {
      // The current page can still track payment when storage is unavailable.
    }
  }, []);

  function trackPayment(id: string) {
    setTransaction(id);
    try { sessionStorage.setItem(transactionKey, id); } catch { /* storage may be unavailable; the in-memory state still tracks the payment */ }
  }

  return (
    <>
      <PredictionBuy onPaymentAttempt={trackPayment} />
      <AgentBooks transaction={transaction} />
      <TradingDesk />
      <LineageStatus />
      <TokenReport onPaymentAttempt={trackPayment} trackedTransaction={transaction} />
    </>
  );
}
