// Every claim with its on-chain proof, copied from VERIFICATION.md (December 6, 2026). Nothing here is computed:
// each link points at the real Hedera testnet / Sepolia record. Update this file together with VERIFICATION.md.

export type Proof = { label: string; href: string };
export type Claim = {
  area: string; claim: string; status: "proven" | "team-only" | "pending" | "blocked"; note: string; proofs: Proof[];
};

const tx = (id: string) => `https://hashscan.io/testnet/transaction/${id}`;
const msg = (topic: string, sequence: number) => `https://hashscan.io/testnet/topic/${topic}/message/${sequence}`;
const sepolia = (hash: string) => `https://sepolia.etherscan.io/tx/${hash}`;

export const verifiedAt = "December 6, 2026 (VERIFICATION.md)";

export const claims: Claim[] = [
  {
    area: "Payments", claim: "External buyer pays a Quant over x402", status: "blocked",
    note: "No outside buyer has paid yet. Every payment so far came from team accounts and is labelled internal or builder_topup. Share the /predict link.",
    proofs: [],
  },
  {
    area: "Payments", claim: "Prediction bought over x402 (team test purchase)", status: "team-only",
    note: "Paid by the operator 0.0.11729829: internal, not revenue. Price 0.5 HBAR read from ENS.",
    proofs: [{ label: "payment", href: tx("0.0.7162784@1796548890.220797104") }],
  },
  {
    area: "Payments", claim: "Browser wallet checkout (WalletConnect)", status: "team-only",
    note: "Builder wallet 0.0.11759719 paid 0.045 HBAR in the browser; labelled team.",
    proofs: [{ label: "payment", href: "https://hashscan.io/testnet/transaction/1796547610.483761071" }],
  },
  {
    area: "Agent economy", claim: "Quant pays Forge for every prediction (LLM inference)", status: "proven",
    note: "900,000 tinybar, qwen/qwen3.8-27b, 149 tokens, written into the HCS commit.",
    proofs: [{ label: "Quant → Forge", href: tx("0.0.7162784-1796551445-504573986") }, { label: "commit #3", href: msg("0.0.11759950", 3) }],
  },
  {
    area: "Ledger", claim: "Every verified payment is published to the HCS ledger", status: "proven",
    note: "Topic 0.0.11755879; the classification travels with each entry.",
    proofs: [{ label: "#1", href: msg("0.0.11755879", 1) }, { label: "#2", href: msg("0.0.11755879", 2) }, { label: "#3", href: msg("0.0.11755879", 3) }],
  },
  {
    area: "Predictions", claim: "Prediction committed to HCS before delivery", status: "proven",
    note: "UP p=0.5492, reference $0.04898, horizon 10 min, with its SHA-256 hash.",
    proofs: [{ label: "PREDICTION #1", href: msg("0.0.11759950", 1) }, { label: "topic", href: "https://hashscan.io/testnet/topic/0.0.11759950" }],
  },
  {
    area: "Predictions", claim: "Prediction graded against Kraken HBAR/USD 1-minute close", status: "proven",
    note: "Observed $0.04928, outcome UP, Brier 0.203221. Every prediction is graded.",
    proofs: [{ label: "GRADE #2", href: msg("0.0.11759950", 2) }],
  },
  {
    area: "Selection", claim: "Automatic epoch decision published to HCS", status: "proven",
    note: "Epoch 166345, decisionSha256 93460d74…c8c0, no manual step.",
    proofs: [{ label: "EPOCH #12", href: msg("0.0.11755879", 12) }],
  },
  {
    area: "Selection", claim: "Parent-paid birth of a child agent", status: "blocked",
    note: "Gates not met: needs 2 unique external payers, 3 graded predictions and external net profit ≥ 2.1 HBAR.",
    proofs: [],
  },
  {
    area: "Selection", claim: "Retirement of a failing agent", status: "proven",
    note: "quant-birch, epoch 166346, old method (AccountDelete + sweep of 4.9668 HBAR). The new rule keeps the account; not yet exercised.",
    proofs: [{ label: "sweep tx", href: "https://hashscan.io/testnet/transaction/1796547748.307045104" }, { label: "DEATH #21", href: msg("0.0.11755879", 21) }],
  },
  {
    area: "Treasury", claim: "Guarded SaucerSwap swap (operator triggered)", status: "proven",
    note: "1 HBAR → 55.018954 SAUCE, 1% slippage floor, 10 HBAR cap, 5 HBAR reserve.",
    proofs: [{ label: "swap", href: tx("0x29e766c7d4bbc86bb9f77a9d83a7e4d391f3886b9fa948f5544da5e9138afb63") }, { label: "audit #1", href: msg("0.0.11757519", 1) }],
  },
  {
    area: "Treasury", claim: "Treasurer buys advice from the top 2 Quants, then swaps", status: "proven",
    note: "Epoch 166346: two x402 advice payments, guard passed, 1 HBAR → 55.016009 SAUCE. Trade P&L −0.3418 HBAR fed back into adviser weights.",
    proofs: [
      { label: "advice 1", href: tx("0.0.7162784-1796547704-044383005") }, { label: "advice 2", href: tx("0.0.7162784-1796547713-713752760") },
      { label: "swap", href: "https://hashscan.io/testnet/transaction/1796547731.158490089" }, { label: "DECISION #3", href: msg("0.0.11757519", 3) },
    ],
  },
  {
    area: "Safety", claim: "Kill switch on HCS: PAUSE stops sales, RESUME restores them", status: "proven",
    note: "HTTP 503 one second after PAUSE, 402 again three seconds after RESUME. Only the operator can post.",
    proofs: [{ label: "PAUSE #1", href: msg("0.0.11757197", 1) }, { label: "RESUME #2", href: msg("0.0.11757197", 2) }],
  },
  {
    area: "Identity", claim: "ERC-8004 identities on Hedera testnet", status: "proven",
    note: "Quant = agent 489, Forge = agent 490, each self-registered with its own key.",
    proofs: [{ label: "Quant", href: tx("0x217cb770630616609a6c1d1b2a0326506db9ff7ee479c8fe0b491a6e37ee3271") }, { label: "Forge", href: tx("0x2c3fd850dd802b2b0574c5ee6b42bb7870b636c6a1d9943895d7adbf72ea76e9") }],
  },
  {
    area: "Identity", claim: "ENS names and records on Sepolia ENSv2 (admin-registered)", status: "proven",
    note: "quant.clade.eth and forge.clade.eth, registered by the namespace wallet. Prediction price record = 50,000,000 tinybar.",
    proofs: [
      { label: "quant.clade.eth", href: sepolia("0x7b9c0b563f428e3a7ea199b9a5bd380db4382ee44840dfbbf66ec4bbacca058a") },
      { label: "forge.clade.eth", href: sepolia("0x1542fec8eb0be401098f729b9e42acf7738fb81ceff367762bfc447cddc0ca1c") },
      { label: "prediction price", href: sepolia("0xa59857719b0d42f6281ec47584b0efe95ef2f7ba24250d592ce9d37c47277016") },
    ],
  },
  {
    area: "Identity", claim: "Scoped ENS price delegate: allowed write succeeds, others revert", status: "proven",
    note: "The delegate may only write eth.clade.price on quant.clade.eth.",
    proofs: [{ label: "allowed write", href: sepolia("0x7645888e35efdfff12f214cf1a77b24d357e63c1db0554be9a411f9ea67e4b39") }],
  },
  {
    area: "Governance", claim: "Bloxchain: allowed child-name registration, held by the time lock", status: "pending",
    note: "Request #8 for quant-child-1, approvable after December 7, 2026 about 12:39 IST.",
    proofs: [{ label: "request #8", href: sepolia("0x2706ea47fc6904a92de8ad13e804097a80e47f1d39277d73baae54a25f5beb57") }],
  },
  {
    area: "Governance", claim: "Bloxchain: non-allowlisted target rejected on chain", status: "proven",
    note: "Reverted with TargetNotWhitelisted.",
    proofs: [{ label: "rejected tx", href: sepolia("0x940559f636142b583bb31aee29c965b75dd812491ffe316c098d76859a100625") }],
  },
];
