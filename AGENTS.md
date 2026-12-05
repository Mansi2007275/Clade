# Clade implementation guide

## Working rules

- Make small commits with conventional messages (`feat(scope): …`, `fix(scope): …`, `chore: …`, `docs: …`, `test: …`, `ci: …`), one feature or fix per commit.
- Run `pnpm lint`, `pnpm build` and `pnpm test` before each commit. Commit only when all three pass.
- Never commit secrets. Before each commit, run `git status`. Make sure no `.env`, `buyer.env`, `*.key`, `data/` or `*.sqlite` file is staged. Keep private keys outside the repository.
- Use testnets only: Hedera testnet for commerce, Sepolia for ENS. Never use a mainnet key or endpoint.
- Book a transfer only after Hedera Mirror Node has verified it independently. Never invent, seed or fake data. There is no demo mode; the dashboard shows only what the real APIs return.
- Keep the dashboard compatible with the server's Content-Security-Policy: no external scripts, fonts or stylesheets, no inline `style` attributes, and same-origin `fetch` only.

## Skills

- Read [ETHSkills tools](https://ethskills.com/tools/SKILL.md), [indexing](https://ethskills.com/indexing/SKILL.md), and [testing](https://ethskills.com/testing/SKILL.md) for SDK selection, consensus evidence, and financial invariants.
- Read [Scaffold-ETH 2 x402](https://github.com/scaffold-eth/scaffold-eth-2/blob/77d6cb4fc1b059b91a13e941d6a13c0e5408a20f/templates/base/.agents/skills/x402/SKILL.md) before adding a paid route. Apply its v2 request, signed retry, successful-response gating, and settlement checks with the Hedera exact scheme and the existing Express service.
- Read [ETHSkills frontend QA](https://ethskills.com/qa/SKILL.md) when verifying explorer links, loading, empty, and failure states in the dashboard.

## Evidence and execution

Use Hedera testnet for commerce and Sepolia for ENS integration. Keep payer keys out of servers that only issue quotes. A quote and a signed retry are intermediate states. Book settled transfers after independent Mirror Node verification and use transaction IDs to deduplicate entries. Keep external revenue, internal activity, and funding visibly distinct.

Run the TypeScript build and relevant tests before committing each feature. Keep transaction and explorer references with observed results.
