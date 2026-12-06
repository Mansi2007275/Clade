// pnpm prediction:setup [price tinybar] [--send]
//
// Prepares paid predictions: creates the HCS prediction topic (submit key = the operator, so only Clade can post
// commits and grades) and publishes the prediction price as the ENS text record eth.clade.prediction-price on
// quant.<root>, signed by the namespace wallet. The Quant reads its x402 price from that record.
import { Client, Hbar, PrivateKey, TopicCreateTransaction } from "@hiero-ledger/sdk";
import { BaseError, createWalletClient, getAddress, http, parseAbi, toHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { packetToBytes } from "viem/ens";
import { networkClient, universalResolver, validPrice } from "./ens.ts";
import { setEnvValues } from "./env-file.ts";

const key = "eth.clade.prediction-price";

async function setup() {
  const args = process.argv.slice(2);
  const send = args.includes("--send");
  const price = validPrice(args.find((arg) => arg !== "--send") ?? "50000000");
  const root = process.env.CLADE_ENS_ROOT;
  const resolverValue = process.env.CLADE_ENS_QUANT_RESOLVER;
  if (!root || !resolverValue) throw new Error("Run pnpm ens:setup first");
  const name = `quant.${root}`;
  const client = networkClient();
  const current = await client.getEnsText({ name, key, universalResolverAddress: universalResolver, strict: true }).catch(() => null);
  const plan = { topic: process.env.CLADE_PREDICTION_TOPIC ?? "(will be created)", ensName: name, key, current, next: price };
  if (!send) { console.log(JSON.stringify(plan, null, 2)); return; }
  const proof: Record<string, unknown> = { ensName: name, key, price };

  if (!process.env.CLADE_PREDICTION_TOPIC) {
    const operator = process.env.CLADE_HCS_OPERATOR!;
    const operatorKey = PrivateKey.fromStringECDSA(process.env.CLADE_HCS_OPERATOR_KEY!);
    const hedera = Client.forTestnet().setOperator(operator, operatorKey);
    const response = await new TopicCreateTransaction().setTopicMemo("Clade HBAR/USD predictions and grades")
      .setSubmitKey(operatorKey.publicKey).setMaxTransactionFee(new Hbar(5)).execute(hedera);
    const topic = (await response.getReceipt(hedera)).topicId!.toString();
    await setEnvValues({ CLADE_PREDICTION_TOPIC: topic, CLADE_PREDICTION_HORIZON_MIN: "10", CLADE_PREDICTION_LOOKBACK_MIN: "5" });
    proof.topic = { topic, tx: `https://hashscan.io/testnet/transaction/${response.transactionId}` };
    hedera.close();
  } else proof.topic = process.env.CLADE_PREDICTION_TOPIC;

  if (current !== price) {
    const admin = privateKeyToAccount(process.env.CLADE_SEPOLIA_PRIVATE_KEY as Hex);
    const wallet = createWalletClient({ chain: sepolia, account: admin, transport: http(process.env.CLADE_SEPOLIA_RPC, { timeout: 15_000 }) });
    const { request } = await client.simulateContract({ account: admin, address: getAddress(resolverValue),
      abi: parseAbi(["function setText(bytes name, string key, string value)"]), functionName: "setText",
      args: [toHex(packetToBytes(name)), key, price] });
    const hash = await wallet.writeContract(request);
    if ((await client.waitForTransactionReceipt({ hash })).status !== "success") throw new Error(`setText reverted: https://sepolia.etherscan.io/tx/${hash}`);
    proof.ensTx = `https://sepolia.etherscan.io/tx/${hash}`;
  } else proof.ensTx = "already set";
  console.log(JSON.stringify(proof, null, 2));
}

try { await setup(); } catch (error) {
  console.error(error instanceof BaseError ? error.shortMessage : error instanceof Error ? error.message : "Prediction setup failed");
  process.exitCode = 1;
}
