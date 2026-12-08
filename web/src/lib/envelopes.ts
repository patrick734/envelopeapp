"use client";

import { encodeAbiParameters, formatUnits, keccak256, parseUnits, type Address, type Hex } from "viem";
import { privateKeyToAccount, privateKeyToAddress } from "viem/accounts";
import { useReadContract, useReadContracts } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { elyResolverAbi, erc20Abi } from "./abis";
import { envelopes, ZERO } from "./coins";

export const HYPE = ZERO;
export const BPS = 10_000;

export type Envelope = {
  id: bigint;
  sender: Address;
  token: Address; // ZERO = HYPE
  claimKey: Address;
  amount: bigint;
  left: bigint;
  createdAt: number;
  expiresAt: number;
  closedAt: number; // 0 while open
  shares: number;
  claims: number;
  feeBps: number;
  random: boolean;
  memo: string;
};

export type Claim = { wallet: Address; amount: bigint; at: number };

type Raw = Omit<Envelope, "id"> & { seed: Hex };

export const toEnvelope = (id: bigint, r: Raw): Envelope => ({
  id,
  sender: r.sender,
  token: r.token,
  claimKey: r.claimKey,
  amount: r.amount,
  left: r.left,
  createdAt: Number(r.createdAt),
  expiresAt: Number(r.expiresAt),
  closedAt: Number(r.closedAt),
  shares: Number(r.shares),
  claims: Number(r.claims),
  feeBps: Number(r.feeBps),
  random: r.random,
  memo: r.memo,
});

export const isOpen = (e: Envelope, now: number) => !e.closedAt && (!now || now < e.expiresAt);
/** The fee on a claimed share (HYPE only). */
export const feeOn = (e: Envelope, share: bigint) => (e.token === HYPE ? (share * BigInt(e.feeBps)) / BigInt(BPS) : 0n);
/** What an equal share is (the last one takes any remainder). */
export const equalShare = (e: Envelope) => e.amount / BigInt(e.shares);

/** Where an envelope stands, in words and a colour, by the viewer's clock (0 before the page has a clock). */
export function status(e: Envelope, now: number): { text: string; tone: "gold" | "sea" | "amber" | "dim" } {
  if (e.closedAt) return e.claims === e.shares ? { text: "All claimed", tone: "gold" } : { text: `Closed · ${e.claims} of ${e.shares} claimed`, tone: "dim" };
  if (now && now >= e.expiresAt) return { text: "Expired · rest can go back", tone: "amber" };
  return { text: `Open · ${e.shares - e.claims} of ${e.shares} left`, tone: "sea" };
}

export const toneClass = { gold: "border-gold/60 text-gold", sea: "border-sea/50 text-sea", amber: "border-amber/60 text-amber", dim: "text-muted" } as const;

// ------------------------------------------------------------------ the link's key

const KEY = /^0x[0-9a-fA-F]{64}$/;

/** The key carried in a link's #fragment (never sent to any server), or undefined. */
export function keyFromHash(hash: string): Hex | undefined {
  const k = new URLSearchParams(hash.replace(/^#/, "")).get("k") ?? "";
  const pk = k.startsWith("0x") ? k : `0x${k}`;
  return KEY.test(pk) ? (pk as Hex) : undefined;
}

export const keyAddress = (pk: Hex) => privateKeyToAddress(pk);
export const linkFor = (origin: string, id: bigint, pk: Hex) => `${origin}/e/${id}#k=${pk.slice(2)}`;

/** The link's key signs which wallet gets the share; the contract checks it (see Envelopes.claimHash). */
export function signClaim(pk: Hex, id: bigint, wallet: Address) {
  const hash = keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "uint256" }, { type: "uint256" }, { type: "address" }],
      [SITE.addresses.envelopes as Address, BigInt(ELYSIUM.id), id, wallet],
    ),
  );
  return privateKeyToAccount(pk).signMessage({ message: { raw: hash } });
}

/** Keys of envelopes you made, kept in this browser only (by the key's address) so you can copy the link again. */
const STORE = "envelope-keys";
export function saveKey(pk: Hex) {
  try {
    const all = JSON.parse(localStorage.getItem(STORE) || "{}");
    all[keyAddress(pk).toLowerCase()] = pk;
    localStorage.setItem(STORE, JSON.stringify(all));
  } catch {}
}
export function savedKey(claimKey: Address): Hex | undefined {
  try {
    const pk = JSON.parse(localStorage.getItem(STORE) || "{}")[claimKey.toLowerCase()];
    return typeof pk === "string" && KEY.test(pk) && same(keyAddress(pk as Hex), claimKey) ? (pk as Hex) : undefined;
  } catch {
    return undefined;
  }
}

// -------------------------------------------------------------------- reads

export function useEnvelope(id: bigint) {
  const q = useReadContract({ ...envelopes, functionName: "getEnvelope", args: [id], query: { enabled: IS_LIVE, refetchInterval: 8_000, retry: 1 } });
  return { e: q.data ? toEnvelope(id, q.data as Raw) : undefined, loading: q.isLoading && IS_LIVE };
}

export function useClaims(id: bigint, enabled = true) {
  const q = useReadContract({ ...envelopes, functionName: "getClaims", args: [id], query: { enabled: IS_LIVE && enabled, refetchInterval: 8_000 } });
  return ((q.data as readonly { wallet: Address; amount: bigint; at: number }[] | undefined) ?? []).map((c) => ({ ...c, at: Number(c.at) }));
}

export function useEnvelopes(ids: readonly bigint[]) {
  const q = useReadContract({ ...envelopes, functionName: "getEnvelopes", args: [ids], query: { enabled: IS_LIVE && ids.length > 0, refetchInterval: 15_000 } });
  const list = ((q.data as readonly Raw[] | undefined) ?? []).map((r, i) => toEnvelope(ids[i], r));
  return { list, loading: q.isLoading && ids.length > 0 };
}

/** A wallet's envelopes, newest first: ones it sent, and ones it got a share of. */
export function useWalletIds(wallet?: Address) {
  const fns = ["sentBy", "claimedBy"] as const;
  const q = useReadContracts({
    contracts: fns.map((functionName) => ({ ...envelopes, functionName, args: [wallet ?? ZERO] as const })),
    query: { enabled: IS_LIVE && !!wallet, refetchInterval: 15_000 },
  });
  const ids = (i: number) => ((q.data?.[i]?.result as readonly bigint[] | undefined) ?? []).slice().reverse().slice(0, SITE.envelope.listed);
  return { sent: ids(0), got: ids(1), loading: q.isLoading };
}

/** What's waiting for a wallet (payments its wallet didn't accept), per coin. */
export function useOwed(wallet: Address | undefined, tokens: readonly Address[]) {
  const q = useReadContract({
    ...envelopes,
    functionName: "owedMany",
    args: [wallet ?? ZERO, tokens],
    query: { enabled: IS_LIVE && !!wallet && tokens.length > 0, refetchInterval: 15_000 },
  });
  const r = (q.data as readonly bigint[] | undefined) ?? [];
  return tokens.map((token, i) => ({ token, amount: r[i] ?? 0n }));
}

/** An amount in a coin's own decimals, kept short. */
export function amountText(v: bigint, decimals = 18) {
  const x = Number(formatUnits(v, decimals));
  return x.toLocaleString("en-US", { maximumFractionDigits: x >= 1000 ? 2 : x >= 1 ? 4 : 6 });
}

/** Parses a typed amount in a coin's decimals; undefined if it isn't a number that fits (0 allowed with `zero`). */
export function toUnits(text: string, decimals: number, zero = false) {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  try {
    const v = parseUnits(t, decimals);
    return (zero ? v >= 0n : v > 0n) && v < 2n ** 128n ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Every id in the lists, once, newest first. */
export const allIds = (...lists: (readonly bigint[])[]) => [...new Set(lists.flat().map(String))].map(BigInt).sort((a, b) => (a > b ? -1 : 1));

export type TokenMeta = { symbol: string; decimals: number; ok: boolean };

/** Ticker and decimals for each coin (HYPE for the zero address). `ok` is false until the coin answers as a token. */
export function useTokenMeta(tokens: readonly Address[]) {
  const list = [...new Set(tokens.map((t) => t.toLowerCase()))].filter((t) => t !== HYPE) as Address[];
  const q = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((address) => [
      { address, abi: erc20Abi, functionName: "symbol" as const, chainId: ELYSIUM.id },
      { address, abi: erc20Abi, functionName: "decimals" as const, chainId: ELYSIUM.id },
    ]),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  return (t: Address): TokenMeta => {
    if (t === HYPE) return { symbol: "HYPE", decimals: 18, ok: true };
    const i = list.indexOf(t.toLowerCase() as Address);
    const sym = q.data?.[2 * i]?.result as string | undefined;
    const dec = q.data?.[2 * i + 1]?.result as number | undefined;
    return { symbol: sym ? `$${sym}` : `${t.slice(0, 6)}…`, decimals: dec ?? 18, ok: sym != null && dec != null };
  };
}

const ELY = /^[a-z0-9-]+\.ely$/i;
const HEX = /^0x[0-9a-fA-F]{40}$/;

/** A wallet typed as 0x… or name.ely. Undefined until it resolves. */
export function useWalletInput(text: string) {
  const t = text.trim();
  const label = ELY.test(t) ? t.slice(0, -4).toLowerCase() : null;
  const q = useReadContract({
    address: SITE.elyNames.resolver,
    abi: elyResolverAbi,
    functionName: "resolve",
    args: [label ?? ""],
    chainId: ELYSIUM.id,
    query: { enabled: !!label, staleTime: 60_000 },
  });
  const r = q.data as Address | undefined;
  const address = HEX.test(t) ? (t as Address) : label && r && r !== ZERO ? r : undefined;
  const looking = !!label && q.isLoading;
  return { address, looking, unknown: !!t && !looking && !address };
}

export const textBytes = (s: string) => new TextEncoder().encode(s).length;
export const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const daysText = (d: number) => (d === 1 ? "1 day" : `${d} days`);
