# Clade live verification log

Every entry links to public on-chain evidence. Testnet only. Earlier evidence from December 5, 2026 (a different fleet) is in [docs/EVIDENCE.md](docs/EVIDENCE.md).

## Step 0: fresh fleet (December 6, 2026)

The original fleet's keys (operator 0.0.11742879) were not available on this machine, so a new fleet was bootstrapped from the operator's own portal account. The earlier fleet and its HCS history remain on-chain unchanged.

| Item | ID | Evidence |
|---|---|---|
| Operator (HCS payer, control operator) | 0.0.11729829 | [HashScan](https://hashscan.io/testnet/account/0.0.11729829) |
| Quant account (1 HBAR seed) | 0.0.11755877 | [creation tx](https://hashscan.io/testnet/transaction/0.0.11729829-1796527181-728144618) · [account](https://hashscan.io/testnet/account/0.0.11755877) |
| Forge account (1 HBAR seed) | 0.0.11755878 | [creation tx](https://hashscan.io/testnet/transaction/0.0.11729829-1796527184-182733729) · [account](https://hashscan.io/testnet/account/0.0.11755878) |
| HCS ledger + genealogy topic (submit key = operator key) | 0.0.11755879 | [HashScan](https://hashscan.io/testnet/topic/0.0.11755879) · [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11755879) |

Checks run:
- Mirror Node shows both accounts with exactly 1.00 HBAR and the topic's submit key equal to the operator key.
- `pnpm preflight` confirms every configured key controls its account (operator, Quant, Forge) without printing keys.
- Forge inference: one real call through `src/inference.ts` to Groq `qwen/qwen3.8-27b` returned a valid `REVIEW` assessment for SAUCE (0.0.1183558) in 280 ms.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (82/82) and `pnpm build` pass.

## Step 0: agents live behind a fixed public URL (December 6, 2026)

`pnpm agents:start` runs Quant (127.0.0.1:4021, public) and Forge (127.0.0.1:4022, reached through Quant's same-origin proxy). A free ngrok dev domain forwards to port 4021.

| Check | Result |
|---|---|
| `GET https://shallot-bulb-chastise.ngrok-free.dev/health` | `{"payments":"x402","forge":true,"paidDecisions":true}` |
| `GET /a/quant/tokens/0.0.1183558` (unsigned) | HTTP 402, quote 5,000,000 tinybar (0.05 HBAR) to Quant 0.0.11755877, resource = the public HTTPS URL, Blocky402 fee payer 0.0.7162784 |
| `POST /a/forge/assess` with an empty body | HTTP 400 validation (route is live) |
| Browser request from `https://clade-snowy.vercel.app` | CORS preflight allows `ngrok-skip-browser-warning`; `GET /api/fleet` returns JSON with `Access-Control-Allow-Origin` set to the Vercel origin |

## #6 ERC-8004 identities on Hedera testnet (December 6, 2026)

Registry: [0x8004A818BFB912233c491871b3d84c89A494BD9e](https://hashscan.io/testnet/contract/0.0.7919997) (contract 0.0.7919997, chain 296). Each agent signed its own registration with its own key, after the command re-checked the live x402 quote on the exact public endpoint.

| Agent | agentId | Owner wallet (Hedera account) | Registered endpoint | ENS claim | Registration |
|---|---|---|---|---|---|
| Clade Quant | **489** | 0x43a491b65B8142F40E428d3659f0A990f47BbfB0 (0.0.11755877) | https://shallot-bulb-chastise.ngrok-free.dev/a/quant/decide | quant.clade.eth | [HashScan](https://hashscan.io/testnet/transaction/0x217cb770630616609a6c1d1b2a0326506db9ff7ee479c8fe0b491a6e37ee3271) · [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/contracts/results/0x217cb770630616609a6c1d1b2a0326506db9ff7ee479c8fe0b491a6e37ee3271) |
| Clade Forge | **490** | 0x095A26a287959e47b1b6f8d278922a87E6B1d9aA (0.0.11755878) | https://shallot-bulb-chastise.ngrok-free.dev/a/forge/assess | forge.clade.eth | [HashScan](https://hashscan.io/testnet/transaction/0x2c3fd850dd802b2b0574c5ee6b42bb7870b636c6a1d9943895d7adbf72ea76e9) · [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/contracts/results/0x2c3fd850dd802b2b0574c5ee6b42bb7870b636c6a1d9943895d7adbf72ea76e9) |

Checks run:
- `pnpm identity:register --verify <hash>` re-read both receipts and the registry: `getAgentWallet` equals the owner and `tokenURI` advertises exactly the registered x402 endpoint.
- Mirror Node: both contract results `SUCCESS` on 0.0.7919997, senders 0x…b36165 (0.0.11755877) and 0x…b36166 (0.0.11755878); gas used 546,112 and 523,368.
- Gas funding: 5 HBAR from the operator to each agent, Mirror Node verified ([Quant](https://hashscan.io/testnet/transaction/0.0.11729829-1796531979-393976247), [Forge](https://hashscan.io/testnet/transaction/0.0.11729829-1796531988-508464945)).
- `CLADE_QUANT_AGENT_ID=489` and `CLADE_FORGE_AGENT_ID=490` were written to `.env` by the script.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (82/82) pass.

## #7 ENS namespace and agent records on Sepolia ENSv2 (December 6, 2026)

Namespace **clade.eth**, owned by the operator's Sepolia wallet 0x71aEE14669EaF0a2f55b783Eed64Ad12B66177ee, registered for 1 year (expiry 1828069164). It was created by `pnpm ens:setup clade.eth --send` (`src/ens-setup.ts`), which reads every record value live:
- the agent wallet and description from the ERC-8004 identity on Hedera testnet
- the Hedera account from Mirror Node
- the price from the agent's own x402 quote

ENSv2 contracts are the "Sepolia (ENSv2)" set from docs.ens.domains, checked on-chain before use:
- The live Universal Resolver 0xeEeE…EeEe has `ROOT_REGISTRY` = 0xB458…C43f.
- That root's `getSubregistry("eth")` = ETHRegistry 0xD4eB…A8B4.
- `ETHRegistrar.ETH_REGISTRY()` returns the same address.
- All of these are source-verified on Sourcify.

| Step | Contract | Transaction |
|---|---|---|
| UserRegistry for clade.eth subnames | [0xF2639A43F86a67598221E0d84DEdFc66f3dBC704](https://sepolia.etherscan.io/address/0xF2639A43F86a67598221E0d84DEdFc66f3dBC704) | [0x82a8eef4…](https://sepolia.etherscan.io/tx/0x82a8eef4fecd5e4ba66114c611513a8d2b4c07392780fac1bc383d41151f3350) |
| Mint 8.000021 MockUSDC (ENS's Sepolia rent token) | 0x240b…14aa | [0x71bedecd…](https://sepolia.etherscan.io/tx/0x71bedecd7b97e7f5bbd2013a2c039ab2753340e69c43ff351da825a759fb6cb9) |
| Approve ETHRegistrar | 0x240b…14aa | [0x384720e5…](https://sepolia.etherscan.io/tx/0x384720e539ed6a527df6dc40ae6c814c572e38912089330958f70f71d99356ea) |
| Commit clade.eth | ETHRegistrar 0xf633…a3d3 | [0x78a2ea51…](https://sepolia.etherscan.io/tx/0x78a2ea517e083857a2c2a383f6cdb437f6c5c919356f8fad5aac97a976a838a6) |
| Register clade.eth (1 year, subregistry = the UserRegistry) | ETHRegistrar 0xf633…a3d3 | [0x17aa71f0…](https://sepolia.etherscan.io/tx/0x17aa71f02cd38289125b3b8d9f6feea79651345385ee0975a20d7431b6571978) |
| Quant resolver created with its records | [0x987FbCE0ae2f83a3b5C32afA289AC43D192C5d90](https://sepolia.etherscan.io/address/0x987FbCE0ae2f83a3b5C32afA289AC43D192C5d90) | [0x1b117a28…](https://sepolia.etherscan.io/tx/0x1b117a2869282e0d21b72feb0d8e27627f85610660c50803fdae11e6d8412a64) |
| Register quant.clade.eth | UserRegistry | [0x7b9c0b56…](https://sepolia.etherscan.io/tx/0x7b9c0b563f428e3a7ea199b9a5bd380db4382ee44840dfbbf66ec4bbacca058a) |
| Forge resolver created with its records | [0x4920cd6C229869bBca80B6462E6519085cC44b4A](https://sepolia.etherscan.io/address/0x4920cd6C229869bBca80B6462E6519085cC44b4A) | [0xa1f8797c…](https://sepolia.etherscan.io/tx/0xa1f8797ca61ffcab67c656be183e0234404740449714db984d2ee7b73f98a0f8) |
| Register forge.clade.eth | UserRegistry | [0x1542fec8…](https://sepolia.etherscan.io/tx/0x1542fec8eb0be401098f729b9e42acf7738fb81ceff367762bfc447cddc0ca1c) |

Records published per agent:
- `agent-context`
- `agent-endpoint[x402]`
- `eth.clade.price`, `eth.clade.status`, `eth.clade.agent-id`, `eth.clade.hedera-account`
- the ENSIP-25 ERC-8004 verification key
- addresses for coin types 60 and 296 (the agent wallet)
- `payment-preference` = HBAR on Hedera testnet

| Name | Resolves to (through the live Universal Resolver) |
|---|---|
| quant.clade.eth | agent 489, Hedera 0.0.11755877, `…/a/quant/decide`, price 5,000,000 tinybar |
| forge.clade.eth | agent 490, Hedera 0.0.11755878, `…/a/forge/assess`, price 1,000,000 tinybar |

Purchase by ENS name: `pnpm buy quant.clade.eth 0.0.1183558`.
- **How it ran:** the buyer found Quant only through ENS. It checked the ENS ↔ ERC-8004 ↔ Mirror Node bindings, capped the payment at the ENS price, and paid over x402.
- **Buyer:** the team's Forge account 0.0.11755878, so this is **internal activity, not external revenue**.
- **Payments, both Mirror Node `SUCCESS`, both fees paid by Blocky402 0.0.7162784:**
  - Settlement [0.0.7162784-1796533244-739967362](https://hashscan.io/testnet/transaction/0.0.7162784-1796533244-739967362): 5,000,000 tinybar, 0.0.11755878 → 0.0.11755877.
  - Quant's own paid inference call to Forge [0.0.7162784-1796533247-476061963](https://hashscan.io/testnet/transaction/0.0.7162784-1796533247-476061963): 1,000,000 tinybar, 0.0.11755877 → 0.0.11755878.
- **Response:** a SAUCE report with a `REVIEW` assessment and an HBAR forecast.

Checks run:
- `pnpm preflight`: every #7 row and every ENSv2 contract-code row PASS.
- `pnpm typecheck`, `pnpm lint`, `pnpm test` (85/85) and `pnpm build` pass.

## #11 Fleet kill switch on HCS (December 6, 2026)

- **Control topic:** [0.0.11757197](https://hashscan.io/testnet/topic/0.0.11757197), created by `pnpm control create` ([tx](https://hashscan.io/testnet/transaction/0.0.11729829-1796534388-553709262)).
- **Who can post:** only the operator 0.0.11729829. The topic's submit key is the operator key, and the agents also ignore any message whose payer isn't `CLADE_CONTROL_OPERATOR`.
- **What was tested:** `POST /a/quant/decide` on the public URL, with the agents polling the topic through Mirror Node.

| Time (UTC+5:30) | Action | Result on the public endpoint |
|---|---|---|
| 10:50:44 | (before) | HTTP 402 x402 quote |
| 10:50:52 | `pnpm control pause`: [message #1](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11757197/messages/1) · [tx](https://hashscan.io/testnet/transaction/0.0.11729829-1796534440-938542543) | HTTP 503 at 10:50:53 (1 s later) |
| 10:51:00 | `pnpm control resume`: [message #2](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11757197/messages/2) · [tx](https://hashscan.io/testnet/transaction/0.0.11729829-1796534452-520742897) | HTTP 402 quote again at 10:51:03 (3 s later) |

Both control messages were read back from Mirror Node through the same parser the agents use (`mirrorVerified: true`).

## HCS ledger: every verified payment published automatically (December 6, 2026)

The epoch worker now publishes every Mirror Node–verified settlement from each agent's own ledger to the HCS ledger topic [0.0.11755879](https://hashscan.io/testnet/topic/0.0.11755879), up to 5 per 30-second tick. Each message carries:
- the Hedera transaction ID
- payer, payee and kind (revenue or cost)
- the amount and the consensus timestamp
- the classification: `team` for any account in `CLADE_TEAM_ACCOUNTS`, otherwise `independent`

| HCS message | Settlement | Entry |
|---|---|---|
| [#1](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11755879/messages/1) | 0.0.7162784-1796533247-476061963 | Quant cost: 0.01 HBAR to Forge for inference (team) |
| [#2](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11755879/messages/2) | 0.0.7162784-1796533244-739967362 | Quant revenue: 0.05 HBAR from Forge (team) |
| [#3](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11755879/messages/3) | 0.0.7162784-1796533247-476061963 | Forge revenue: 0.01 HBAR from Quant (team) |

## Genesis Quants (builder funded, recorded as BOOTSTRAP, not births)

`pnpm fleet:add-quants quant-alder:4500000 quant-birch:8000000 --send`
- **Funding:** the operator created two more Quants, each with its own fresh key and EVM alias, a 5 HBAR seed and its own starting price.
- **Recording:** `pnpm fleet:record-bootstrap` recorded both as builder-funded BOOTSTRAP genealogy events, verified on Mirror Node. These are not parent-funded births.

| Agent | Account | Start price | Creation |
|---|---|---|---|
| quant-alder | 0.0.11757415 | 0.045 HBAR | [tx](https://hashscan.io/testnet/transaction/0.0.11729829-1796535643-847691596) |
| quant-birch | 0.0.11757416 | 0.08 HBAR | [tx](https://hashscan.io/testnet/transaction/0.0.11729829-1796535648-087036818) |

**First paid decisions** (operator buyer, so `team`):
- quant-alder [0.0.7162784-1796535972-013061181](https://hashscan.io/testnet/transaction/0.0.7162784-1796535972-013061181)
- quant-birch [0.0.7162784-1796535984-046527271](https://hashscan.io/testnet/transaction/0.0.7162784-1796535984-046527271)

Each decision carries an HBAR/USD forecast (target 07:00 UTC) that the selector grades at the next epoch close.

## Treasurer and guardrails (#9 setup)

`pnpm treasury:setup 25 --send` created the following, with the key stored in `.env` and never printed:
- Treasury account [0.0.11757517](https://hashscan.io/testnet/account/0.0.11757517), EVM 0x30fdaad7b0ed062888dfa3c36e0730bd5f23760f ([creation](https://hashscan.io/testnet/transaction/0.0.11729829-1796536162-367555258))
- Audit topic [0.0.11757519](https://hashscan.io/testnet/topic/0.0.11757519)

Builder top-up: 10 HBAR ([tx](https://hashscan.io/testnet/transaction/0.0.11729829-1796536213-948767932)).

Guards checked live against the SaucerSwap V1 testnet router `0.0.19264` and the HBAR/SAUCE pool:
- `pnpm treasury 2000000000 --simulate`: refused, over `CLADE_TREASURY_MAX_NOTIONAL_TINYBAR` (10 HBAR). This guard is new and now enforced in code.
- `pnpm treasury 100000000 --simulate` at a 25 HBAR balance: `blocked`. The 1 HBAR swap plus the padded 1.95 HBAR gas fee breaks the 10% spending rule.
- At 35 HBAR: `simulated`.
  - Quote: 55,018,954 SAUCE atomic. Minimum out: 54,468,765 (1% slippage).
  - Reserve: 5 HBAR kept. Fee cap: 3 HBAR.
- `pnpm treasury 100000000 --send` with `CLADE_TREASURY_DRY_RUN=true`: refused before signing. This guard is new and now enforced in code.

## #12 Scoped ENS price delegate: allowed write succeeds, forbidden writes revert (December 6, 2026)

`pnpm ens:delegate quant --send` (`src/ens-delegate.ts`):
- **Delegate wallet:** a fresh Sepolia wallet, 0xbcD6380FdC2B20da93a28328A904Cf3bd9B00412, funded with 0.01 ETH by the namespace wallet. Its key is stored in `.env` and never printed.
- **Permission:** the namespace wallet (resolver admin) granted it `ROLE_SET_TEXT` scoped to the single record key `eth.clade.price`, on Quant's own resolver only. It used `grantSetterRoles`, because the resolver blocks plain `grantRoles`.

| Check | Result |
|---|---|
| Grant on quant resolver 0x987F…5d90 | [0x567ce640…](https://sepolia.etherscan.io/tx/0x567ce640f98f69d3692116da6014c5d2f54169f58fc6e4ad4f253361be994868); `roles(keccak256("eth.clade.price"), delegate)` = 16 = exactly `ROLE_SET_TEXT` |
| Delegate writes `eth.clade.price` on quant.clade.eth | **Success** [0x7645888e…](https://sepolia.etherscan.io/tx/0x7645888e35efdfff12f214cf1a77b24d357e63c1db0554be9a411f9ea67e4b39) (value = the live quote, 5,000,000 tinybar) |
| Delegate writes `agent-endpoint[x402]` on quant.clade.eth (eth_call) | **Reverts** `EACUnauthorizedAccountRoles` (0x4b27a133) |
| Delegate writes `eth.clade.price` on forge.clade.eth's resolver (eth_call) | **Reverts** `EACUnauthorizedAccountRoles` (0x4b27a133) |

With `CLADE_ENS_PRICE_DELEGATES` set, the epoch worker now runs `ens-price --auto` each epoch, so the selector's price decision is written to ENS by the agent's delegate.

## #5 / #16 First automatic epoch (epoch 166345, closed 06:00 UTC December 6, 2026)

`pnpm agents:start` closed the epoch with no manual step. The selector:
1. read every agent's balance at the close from Mirror Node
2. reconciled every payment in the window
3. ranked the three Quants
4. published the decision hash to HCS as [message #12](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11755879/messages/12) (`EPOCH`, `decisionSha256` 93460d74…c8c0)

What the decision shows:
- **Revenue:** outside revenue is **0 for every agent**. Every payment so far came from a team account, and team payments are never counted as revenue.
- **Prices:** following the rule "no outside orders, so the price drops 10% within bounds", quant-birch went 8,000,000 → 7,200,000 and Forge 1,000,000 → 900,000. Quant and quant-alder were already at the 4,500,000 floor.
- **Children:** none (`childCandidate: null`). No agent has outside profit to fund one.
- **Skill:** forecasts made at 11:25 have a 07:00 UTC target, so they will be graded at the next close.
- **ENS:** the scoped ENS price delegate then wrote the new price to quant.clade.eth on its own ([Sepolia tx](https://sepolia.etherscan.io/tx/0x5125338432398640f2acc24a5f23345cd1ad67e30c7457f59639bc4c8770009c)).

Browser check (https://clade-snowy.vercel.app/dashboard):
- Settlements lists all 6 payments as Verified and labeled `team`.
- Fleet decisions shows "Epoch 166345" linked to HCS message #12, with each agent's next quote, balance and "Ungraded" skill.
- No console errors.

## #9 First real guarded treasury swap on SaucerSwap (December 6, 2026)

The operator set `CLADE_TREASURY_DRY_RUN=false` and triggered `pnpm treasury 100000000 --send 0x30fd…760f`.
- **Who triggered it:** the operator. This first swap ran without paid advice, because the Quants' forecasts are graded only from the 14:30 IST epoch on. From then on, the epoch worker's automatic swaps buy two paid Quant opinions first (#17).
- **Guards applied on the real send:**
  - live SaucerSwap route check (router `0.0.19264`, factory, HBAR/SAUCE pool)
  - 1% slippage floor from the live quote
  - 10 HBAR notional cap
  - 5 HBAR reserve kept
  - fee within the 3 HBAR cap and the 10% spending rule
  - kill-switch check (control topic 0.0.11757197)
  - daily limit of 3 swaps

| Field | Value |
|---|---|
| EVM tx | [0x29e766c7…afb63](https://hashscan.io/testnet/transaction/0x29e766c7d4bbc86bb9f77a9d83a7e4d391f3886b9fa948f5544da5e9138afb63) |
| Hedera tx | 0.0.7314364-1796537521-626665906 (consensus 1796537525.567032495) |
| Treasury | 0.0.11757517 |
| Input | 100,000,000 tinybar (1 HBAR) |
| Received | 55,018,954 SAUCE atomic (55.02 SAUCE, 6 decimals). Equal to the quote and above the 54,468,765 minimum |
| Network fee charged | 147,533,730 tinybar (1.475 HBAR); padded estimate 1.99 HBAR, cap 3 HBAR |
| State | `verified` on Mirror Node |

## #8 Bloxchain governed registrations on Sepolia (December 6, 2026)

`pnpm governance:setup --send`, `pnpm governance:register … --send`, and `CLADE_BLOX_PENDING_REQUEST=8 pnpm governance:reject --send`.

**Governed account:** `0x77A2F6f7961354CFA27619d61d1bd12f0F0D97eF`
- An official BasicFactory clone (`isClone` = true; factory `0xd0B7…8Da8` from `@bloxchain/contracts` official-deployed-addresses.json).
- Owner: the namespace wallet `0x71aE…77ee`.
- Time lock: 86,400 s (1 day, the BasicAccount minimum).

| Step | Proof |
|---|---|
| Mint (owner sends `cloneBloxDeterministic`) | [0x0111af08…](https://sepolia.etherscan.io/tx/0x0111af0833d28d09a370f812aacc68d86664d4334e26b663a4b725755a6bf6f3) |
| Guard batch (owner-signed meta-tx, sent by the broadcaster): register `register(string,address,address,address,uint256,uint64)` as `CLADE_ENS_REGISTER`, allowlist only UserRegistry `0xF263…C704` | [0x18477315…](https://sepolia.etherscan.io/tx/0x18477315374ef578ed22c2d42a11cc32cd0b3961a14db8256cce7316ef4fc9e6) |
| Role `CLADE_REQUESTER` (`0x244E…517B`): EXECUTE_TIME_DELAY_REQUEST on `executeWithTimeLock` and `register` only | [0xbb62d028…](https://sepolia.etherscan.io/tx/0xbb62d0281a200ed512ab6ba680a4c8ec7daf01f14e5b66b76a58b1d3f7be8dc6) |
| Role `CLADE_APPROVER` (`0x4FEA…8a88`): EXECUTE_TIME_DELAY_APPROVE on `approveTimeLockExecution` and `register` only | [0xa8c985b1…](https://sepolia.etherscan.io/tx/0xa8c985b1e496740e76be27c9da70226d1c0ad47c0d9cb59e86ff202dccc2c836) |
| UserRegistry gives the governed account ROLE_REGISTRAR (nothing else) | [0x81133266…](https://sepolia.etherscan.io/tx/0x811332668707381c61a05bece9aed03fd2028e27bcb1033030ca1e747f4dbdef) |

**Allowed operation, held by the time lock.** The requester asked to register `quant-child-1` with request id 8 ([0x2706ea47…](https://sepolia.etherscan.io/tx/0x2706ea47fc6904a92de8ad13e804097a80e47f1d39277d73baae54a25f5beb57)).
- `pnpm governance:verify` reports `state: "held"` with `releaseTime` 1796624976 (December 7, 2026, about 12:39 IST).
- It can only complete after `pnpm governance:approve 8 …` is signed by the approver after that time, so it is **not completed** before the December 6 deadline.

**Rejected operations.** Each was checked with `eth_call` from the real wallet, and the error is decoded from the Bloxchain ABI:

| Attempt | Rejected with |
|---|---|
| Requester points `register` at the .eth registry (not allowlisted). **Also sent on chain and reverted:** [0x940559f6…](https://sepolia.etherscan.io/tx/0x940559f636142b583bb31aee29c965b75dd812491ffe316c098d76859a100625) | `TargetNotWhitelisted(0xD4eB…A8B4, 0x85f3e643)` |
| Requester calls an unregistered function (`UserRegistry.grantRootRoles` to itself) | `ResourceNotFound(0x072d5d77…)` |
| Broadcaster (no requester role) requests `register` | `NoPermission(0x6985…f5c5)` |
| Requester tries to approve its own request #8 | `NoPermission(0x244E…517B)` |
| Approver approves #8 before the time lock ends | `BeforeReleaseTime(1796624976, 1796538672)` |

After all attempts, `findOwner("attacker")` = `0x0000…0000`.

**Two notes, also in FEEDBACK.md:**
- The early batch attempts (inner FAILED) came from gas. The account catches a failed inner batch, so the client gas estimate passes even when the batch itself runs out of gas. Fix: a fixed outer gas limit, one role per batch, and `waitForTransactionAndAssertInner`.
- `TransactionEvent.functionHash` is the governed execution selector, not the handler. `src/governance.ts` and its test now match the chain.

## Render standby and browser QA (December 6, 2026, about 13:00 IST)

**Render (free plan):** https://clade-a7r0.onrender.com, branch `live-testnet`, commit 3b756cd. The log shows `{"epochWorker":"off (standby host)"}`, so it serves the agents but never closes epochs, publishes, retires or swaps.

**Render checks:**
- `/health` 200; `/` and `/dashboard/` 200.
- `/a/quant/tokens/0.0.1183558`, `/a/quant-alder/...` and `POST /a/quant/decide` return 402 with an x402 v2 quote.
- `/api/control` reads the same kill-switch topic (sequence 2, not paused).
- **End-to-end paid purchase against Render** (team operator as buyer): tx `0.0.7162784-1796541719-484480917`, 0.05 HBAR, Mirror Node `SUCCESS` at 1796541729.394912104. The SAUCE token report was delivered, and Render's ledger and dashboard show it as Verified (team).

**Browser checks (Chrome):**

| Flow | Result |
|---|---|
| Landing page (Vercel) | Loads, no console errors, proof links open Mirror Node |
| Dashboard (Vercel → ngrok API) | `/api/ledger` and `/api/fleet` 200. Settlements show Verified with HashScan and Mirror Node links. Fleet decisions show epoch 166345 with HCS #12. Genealogy lists team-funded additions (HCS #4, #5). No console errors |
| Download CSV (#15) | Downloads directly. 6 CSV rows = 6 JSON entries, none missing |
| Token report on Vercel | Empty field is blocked by validation. With a token it points to the agents' dashboard for wallet payment (by design) |
| Token report on the agents' dashboard (#4) | Shows the live quote "0.045 HBAR to 0.0.11755877" and Connect wallet. **The HashPack signature is the operator's step** |
| Render dashboard | Loads, shows the test purchase Verified, no console errors |
| Treasury audit panel | Lists AI-advised decisions only. The operator-triggered #9 swap is published on audit topic 0.0.11757519 but is not an advised decision, so the panel fills after the first automatic epoch swap |

## #4 Browser wallet checkout (December 6, 2026, 14:30 IST)

The operator's own testnet wallet paid in the browser through the dashboard's WalletConnect checkout. The payment went through the agents' public dashboard (the ngrok origin), and the SAUCE token report was delivered on the page.

| Field | Value |
|---|---|
| Transaction | [0.0.7162784-1796547595-378454583](https://hashscan.io/testnet/transaction/1796547610.483761071) · [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/transactions/0.0.7162784-1796547595-378454583) |
| Result | `SUCCESS`, consensus 1796547610.483761071 |
| Transfer | 0.0.11759719 → Quant 0.0.11755877, 4,500,000 tinybar (0.045 HBAR, the epoch-adjusted price). The facilitator paid the network fee |
| Dashboard | "Your payment is verified on Mirror Node"; settlement row Verified |

The payer is the builder's own wallet, so it is **not** an outside buyer. It showed as `unclassified` (not counted as external revenue). It was then added to `CLADE_TEAM_ACCOUNTS` so it is labeled `team`. External buyers stay at 0.

Note: HashPack refused to connect to the free hosting domains (`ngrok-free.dev`, `onrender.com`) and showed "Malicious dApp". Adding them to the Reown project's domain allowlist did not change that. The successful payment came from a different testnet wallet. A custom domain would avoid the HashPack block.

## quant-birch retirement: old method (AccountDelete) (December 6, 2026, epoch 166346)

quant-birch (0.0.11757416) was paused by the selector in epoch 166346, because it had no outside orders for two epochs. It was then retired with the **old method**, which deleted the account with AccountDelete and swept the HBAR to the treasury. The new rule keeps the account (see below). This retirement happened before that change.

| Field | Value |
|---|---|
| AccountDelete + sweep | [0.0.11757416-1796547743-568992747](https://hashscan.io/testnet/transaction/1796547748.307045104) |
| Swept to treasury 0.0.11757517 | 496,680,227 tinybar |
| DEATH on HCS | [topic 0.0.11755879 #21](https://hashscan.io/testnet/topic/0.0.11755879/message/21) |

## P0-1 Paid HBAR/USD prediction, committed to HCS before delivery (December 6, 2026, about 14:50 IST)

| Step | Proof |
|---|---|
| Prediction topic created (submit key = operator) | [0.0.11759950](https://hashscan.io/testnet/topic/0.0.11759950), [create tx](https://hashscan.io/testnet/transaction/0.0.11729829@1796548570.658813618) |
| Price in ENS: `eth.clade.prediction-price` = 50,000,000 tinybar on `quant.clade.eth` | [Sepolia tx 0xa5985771…](https://sepolia.etherscan.io/tx/0xa59857719b0d42f6281ec47584b0efe95ef2f7ba24250d592ce9d37c47277016) |
| `GET /a/quant/predict` without payment | HTTP 402, payTo 0.0.11755877, amount 50000000 (read from ENS) |
| **TEAM TEST PURCHASE** (operator 0.0.11729829, internal, not external revenue) | [payment 0.0.7162784-1796548890-220797104](https://hashscan.io/testnet/transaction/0.0.7162784@1796548890.220797104) |
| PREDICTION commit (HBAR/USD UP, p=0.5492, ref $0.04898, horizon 10 min), sent before the response | [topic 0.0.11759950 #1](https://hashscan.io/testnet/topic/0.0.11759950/message/1) |

## P0-4 Grade on HCS (Kraken HBAR/USD 1-minute)

| Prediction | Observed at horizon | Outcome | Brier | GRADE message |
|---|---|---|---|---|
| #1 (UP 0.5492, ref $0.04898) | $0.04928 | UP | 0.203221 | [topic 0.0.11759950 #2](https://hashscan.io/testnet/topic/0.0.11759950/message/2) |

Source: `https://api.kraken.com/0/public/OHLC?pair=HBARUSD&interval=1` (also documented in the README under "Grading source"). Accuracy counts only after 3 graded predictions (`CLADE_BIRTH_MIN_GRADED_PREDICTIONS`).

## P0-5 Code changes (no on-chain proof yet)

- Fitness is 40/35/15/10 and deterministic (`fitnessScores` in `src/selector.ts`, tested).
- Birth gates are 2 external payers, 3 graded predictions, real external net profit ≥ 1 HBAR seed + 1.1 HBAR fee cap, and two epochs of solvency.
- Retirement no longer deletes the account. It sweeps by transfer, the endpoint returns 410, and `ens:retire` marks the ENS record.
- **Not yet proven on chain:** no birth (0 external payers so far), and no no-delete retirement (no Quant is paused right now).

## P1-6 Treasurer epoch 166346: paid advice, guarded swap, audit on HCS

This decision used the **old** vote rule (skill-weighted P(UP) > 0.5) because it ran at 14:30 IST, before the BUY/SELL/HOLD rule went in. From the next epoch on, the rule is: both advisers UP above `CLADE_TREASURY_SIGNAL_THRESHOLD` → BUY; both DOWN → SELL (recorded, no trade, because the treasury only has the HBAR→SAUCE path); otherwise HOLD.

| Step | Proof |
|---|---|
| Advice payment to quant 0.0.11755877 (4,500,000 tinybar) | [0.0.7162784-1796547704-044383005](https://hashscan.io/testnet/transaction/0.0.7162784-1796547704-044383005) |
| Advice payment to quant-alder 0.0.11757415 (4,500,000 tinybar) | [0.0.7162784-1796547713-713752760](https://hashscan.io/testnet/transaction/0.0.7162784-1796547713-713752760) |
| Guard `passed`. SaucerSwap swap: 1 HBAR → 55.016009 SAUCE, fee 25,178,825 tinybar | [0.0.7314364-1796547723-815444883](https://hashscan.io/testnet/transaction/1796547731.158490089) |
| Audit (advisers, decision, guard, tx) on `CLADE_TREASURY_AUDIT_TOPIC` | [topic 0.0.11757519 #3](https://hashscan.io/testnet/topic/0.0.11757519/message/3) |

Fix needed to publish it: `CLADE_HCS_MAX_FEE_TINYBAR` was 0.01 HBAR, below the current HCS submit fee (about $0.0008, roughly 0.016 HBAR), so the audit failed with `INSUFFICIENT_TX_FEE`. The cap is now 0.05 HBAR. The publisher (`src/hcs.ts`) also re-signs a failed queued message instead of getting stuck on it.

## P0-2 The Quant pays Forge for every prediction (December 6, 2026, about 15:30 IST)

Before committing a prediction, the Quant pays Forge from its own account through x402 (`POST /a/forge/explain`). Forge asks the LLM for a short rationale and returns the provider's own token usage. Both sides are booked: the Quant books a cost, and Forge books revenue through its x402 settlement. The Forge payment, the model and the token count go into the HCS commit.

| Field | Value |
|---|---|
| Buyer purchase (**TEAM TEST**, internal) | [0.0.7162784-1796551439-716496747](https://hashscan.io/testnet/transaction/0.0.7162784@1796551439.716496747) |
| Quant → Forge x402 payment, 900,000 tinybar | [0.0.7162784-1796551445-504573986](https://hashscan.io/testnet/transaction/0.0.7162784-1796551445-504573986) |
| Model / tokens | `qwen/qwen3.8-27b` (Groq), 96 prompt + 53 completion = 149 tokens |
| LLM USD cost | `null`: Groq's per-token price is not configured (`CLADE_LLM_USD_PER_MILLION_INPUT/OUTPUT`). The groq.com/pricing page could not be read (it renders with JavaScript). No estimate is used |
| PREDICTION commit including `forge: {tx, model, tokens}` | [topic 0.0.11759950 #3](https://hashscan.io/testnet/topic/0.0.11759950/message/3) |

## P0-3 Ledger status, revenue types, fleet P&L (live `/api/ledger`)

- Every entry has a `status` (`pending` → `hcs_confirmed` → `tx_verified`) and a `type` (`external` / `internal` / `builder_topup` / `cost_external`). Totals count only `tx_verified` entries.
- Live values at 15:40 IST: fleet external revenue **0**. Internal transfers removed: 18,700,000 tinybar. Builder top-ups, shown separately and not counted as profit: 110,000,000 tinybar (the builder's own test purchases). Unique external payers: **0**.
- The dashboard shows the Fleet P&L panel (`#fleet-pnl`), the status and type for each entry, and the CSV export.

## `pnpm demo` run 1 (15:10–15:40 IST): stopped at step 2, as designed

The demo printed the fleet and the 402 quote from ENS. It then waited for an external purchase. The only new purchase was the team test from 0.0.11729829, which the demo reported as "internal, not counted". After 30 minutes it stopped with "No external prediction purchase within 30 minutes". It never paid with its own key. **Blocked on: a real outside buyer.**

## Governed child name: live state on the dashboard (December 6, 2026, 16:00 IST)

`GET /api/governance` reads Bloxchain request #8 from Sepolia (cached for 60 s). The dashboard section `#lineage` shows:

```
{"account":"0x77A2F6f7961354CFA27619d61d1bd12f0F0D97eF","requestId":"8","state":"pending_timelock",
 "releaseTime":1796624976,"chainTime":1796553048,"label":"quant-child-1",
 "requestTx":"0x2706ea47fc6904a92de8ad13e804097a80e47f1d39277d73baae54a25f5beb57"}
```

It is approvable after 1796624976 (December 7, 2026, about 12:39 IST) with `pnpm governance:approve 8 quant-child-1 <owner> <resolver>`. The same section compares parent and child performance from the latest epoch. It shows "No child yet" because no birth has passed the gates.

## P1-6 Trade P&L feedback (`pnpm treasury:pnl`, 16:00 IST)

Each published swap is marked to market through the same SaucerSwap V1 router: `getAmountsOut(SAUCE → WHBAR)`.

| Epoch | HBAR in | Value of the SAUCE now | Fee + advice | P&L | Adviser trade score |
|---|---|---|---|---|---|
| 166346 | 100,000,000 | 100,000,174 | 34,178,825 | **−34,178,651 tinybar** | 0.0.11755877: −1, 0.0.11757415: −1 |

At the next epoch the treasurer ranks advisers by skill × (1 + 0.25 × trade score) (`chooseAdvisers` in `src/treasury-advice.ts`). Both advisers lost on this trade, so both rank at 0.75× until a profitable trade.
