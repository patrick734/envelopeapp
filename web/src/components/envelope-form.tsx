"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isAddress, parseEventLogs, type Address } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { useAccount, useBalance, useReadContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { envelopesAbi, erc20Abi } from "@/lib/abis";
import { envelopes, ZERO } from "@/lib/coins";
import { explain, useReadyWallet } from "@/lib/hooks";
import { HYPE, amountText, keyAddress, saveKey, textBytes, toUnits, useTokenMeta } from "@/lib/envelopes";
import { Note, chip, useSend } from "./send";

const input = "h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60";
const daysText = (d: number) => (d === 1 ? "1 day" : `${d} days`);

/** Make an envelope: a message, an amount of HYPE or a coin, how many shares, equal or random, how long it stays open. */
export function EnvelopeForm() {
  const router = useRouter();
  const { address } = useAccount();
  const E = SITE.envelope;
  const [memo, setMemo] = useState("");
  const [amountIn, setAmountIn] = useState("");
  const [coinMode, setCoinMode] = useState<"hype" | "coin">("hype");
  const [coinIn, setCoinIn] = useState("");
  const [sharesIn, setSharesIn] = useState("1");
  const [random, setRandom] = useState(false);
  const [days, setDays] = useState<number>(E.defaultExpiryDays);
  const feeBps = Number((useReadContract({ ...envelopes, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined) ?? 0);
  const send = useSend();
  const approve = useSend();
  const { ensure } = useReadyWallet();
  const [connectErr, setConnectErr] = useState<string | null>(null);

  const token: Address | undefined = coinMode === "hype" ? HYPE : isAddress(coinIn.trim()) ? (coinIn.trim() as Address) : undefined;
  const meta = useTokenMeta(token && token !== HYPE ? [token] : []);
  const m = token ? meta(token) : undefined;
  const amount = m?.ok ? toUnits(amountIn, m.decimals) : undefined;
  const shares = /^\d{1,3}$/.test(sharesIn.trim()) ? Number(sharesIn.trim()) : 0;
  const isHype = token === HYPE;
  const hype = useBalance({ address, chainId: ELYSIUM.id, query: { enabled: !!address && isHype } }).data?.value;
  const coinQ = useReadContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [address ?? ZERO], chainId: ELYSIUM.id, query: { enabled: !!address && !!token && !isHype } });
  const allowQ = useReadContract({
    address: token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [address ?? ZERO, SITE.addresses.envelopes as Address],
    chainId: ELYSIUM.id,
    query: { enabled: !!address && !!token && !isHype },
  });
  const balance = isHype ? hype : (coinQ.data as bigint | undefined);
  const allowance = (allowQ.data as bigint | undefined) ?? 0n;
  const sym = m?.ok ? m.symbol : "";

  const problem = !IS_LIVE
    ? "Envelopes isn't live yet."
    : textBytes(memo.trim()) > E.maxText
      ? `Keep the message to ${E.maxText} characters.`
      : coinMode === "coin" && !token
        ? "Paste the coin's address."
        : !m?.ok
          ? "That address isn't a coin on Elysium."
          : !amount
            ? "Enter the amount."
            : shares < 1 || shares > E.maxShares
              ? `Choose 1 to ${E.maxShares} shares.`
              : amount < BigInt(shares)
                ? "That's too little to split that many ways."
                : address && balance != null && balance < amount
                  ? `Your wallet has ${amountText(balance, m.decimals)} ${sym}.`
                  : null;
  const needsApproval = !isHype && !!address && !!amount && allowance < amount;

  const make = () => {
    // The link's key is made here, in this browser. Only its address goes on-chain; the key itself only ever travels
    // inside the link you share.
    const pk = generatePrivateKey();
    saveKey(pk);
    const now = Math.floor(Date.now() / 1000);
    return send
      .run(
        (w) =>
          w({
            ...envelopes,
            functionName: "create",
            args: [token!, amount!, shares, shares > 1 && random, keyAddress(pk), now + days * 86_400, memo.trim()],
            value: isHype ? amount : undefined,
          }),
        "Your envelope is ready. Opening it…",
      )
      .then((r) => {
        if (!r) return;
        const ev = parseEventLogs({ abi: envelopesAbi, logs: r.logs, eventName: "Created" })[0];
        if (ev) router.push(`/e/${ev.args.id}#k=${pk.slice(2)}`);
      });
  };
  const connect = async () => {
    try {
      await ensure();
    } catch (e) {
      setConnectErr(explain(e));
    }
  };

  const each = amount && shares > 0 ? amount / BigInt(shares) : 0n;
  return (
    <div className="space-y-4">
      <div>
        <span className="label block">Message (optional)</span>
        <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="e.g. Happy birthday! · Welcome to Elysium · Thanks for coming" aria-label="message" className={`mt-1.5 ${input}`} />
      </div>

      <div className="space-y-1.5">
        <span className="label block">What&apos;s inside</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setCoinMode("hype")} className={chip(coinMode === "hype")}>
            HYPE
          </button>
          <button type="button" onClick={() => setCoinMode("coin")} className={chip(coinMode === "coin")}>
            Another coin
          </button>
        </div>
        {coinMode === "coin" && <input value={coinIn} onChange={(e) => setCoinIn(e.target.value.trim())} placeholder="0x… coin address" aria-label="coin" spellCheck={false} className={`num ${input}`} />}
        <div className="flex items-center gap-2">
          <input value={amountIn} onChange={(e) => setAmountIn(e.target.value)} placeholder="0.0" inputMode="decimal" aria-label="amount" className={`num ${input}`} />
          <span className="num w-24 flex-none truncate text-[13px] text-soft">{sym || "—"}</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <span className="label block">How many people</span>
          <div className="flex flex-wrap items-center gap-2">
            {E.shareChoices.map((n) => (
              <button key={n} type="button" onClick={() => setSharesIn(String(n))} className={chip(shares === n)}>
                {n}
              </button>
            ))}
            <input
              value={sharesIn}
              onChange={(e) => setSharesIn(e.target.value.replace(/\D/g, "").slice(0, 3))}
              inputMode="numeric"
              aria-label="shares"
              className="num h-8 w-16 border border-line bg-panel-2 px-2 text-[13px] outline-none focus:border-gold/60"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <span className="label block">Split</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setRandom(false)} className={chip(!random || shares <= 1)}>
              Equal
            </button>
            <button type="button" onClick={() => setRandom(true)} disabled={shares <= 1} className={`${chip(random && shares > 1)} disabled:opacity-40`}>
              Random (lucky)
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="label block">Open for</span>
        <div className="flex flex-wrap gap-2">
          {E.expiryDays.map((d) => (
            <button key={d} type="button" onClick={() => setDays(d)} className={chip(days === d)}>
              {daysText(d)}
            </button>
          ))}
        </div>
      </div>

      {amount && shares > 0 && m && !problem && (
        <div className="border border-line bg-panel-2 px-3.5 py-3 text-[13px] leading-relaxed text-soft">
          {shares === 1 ? (
            <>
              One person claims all <b className="text-gold">{amountText(amount, m.decimals)} {sym}</b>.
            </>
          ) : random ? (
            <>
              {shares} people each get a random share of <b className="text-gold">{amountText(amount, m.decimals)} {sym}</b>, up to twice the average of what&apos;s left.
            </>
          ) : (
            <>
              {shares} people each get <b className="text-gold">{amountText(each, m.decimals)} {sym}</b>.
            </>
          )}{" "}
          Anyone with the link can claim, once per wallet, for {daysText(days)}. You can take back what&apos;s left at any time.{" "}
          {isHype ? `${feeBps / 100}% of each share goes to the fee vault as it's claimed; what comes back to you is free.` : "No fee on coin envelopes."}
        </div>
      )}

      {!address ? (
        <button type="button" onClick={() => void connect()} className="btn btn-gold h-11 w-full">
          Connect wallet
        </button>
      ) : needsApproval && !problem ? (
        <button
          type="button"
          onClick={() =>
            void approve.run(
              (w) => w({ address: token!, abi: erc20Abi, functionName: "approve", args: [SITE.addresses.envelopes as Address, amount!], chainId: ELYSIUM.id }),
              `${sym} approved. Now make the envelope.`,
            )
          }
          disabled={!!approve.busy}
          className="btn btn-gold h-11 w-full"
        >
          {approve.busy ?? `Approve ${amountText(amount!, m!.decimals)} ${sym}`}
        </button>
      ) : (
        <button type="button" onClick={() => void make()} disabled={!!problem || !!send.busy} className="btn btn-gold h-11 w-full">
          {send.busy ?? "Make the envelope"}
        </button>
      )}
      {problem && !send.busy && <p className="text-[12px] text-muted">{problem}</p>}
      {connectErr && <p className="text-[12px] text-amber">{connectErr}</p>}
      <Note msg={approve.msg} />
      <Note msg={send.msg} />
    </div>
  );
}
