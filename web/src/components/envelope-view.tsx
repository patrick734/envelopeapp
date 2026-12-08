"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import type { Address, Hex } from "viem";
import { useAccount } from "wagmi";
import { ELYSIUM, IS_LIVE } from "@/config/site";
import { envelopes, useNames } from "@/lib/coins";
import { short } from "@/lib/format";
import { explain, useMounted, useNow, useReadyWallet } from "@/lib/hooks";
import {
  HYPE,
  amountText,
  equalShare,
  feeOn,
  isOpen,
  keyAddress,
  keyFromHash,
  linkFor,
  same,
  savedKey,
  signClaim,
  status,
  toneClass,
  useClaims,
  useEnvelope,
  useOwed,
  useTokenMeta,
  useWalletInput,
  type Claim,
  type Envelope,
  type TokenMeta,
} from "@/lib/envelopes";
import { Note, dateText, until, useSend } from "./send";

type Who = (w: Address) => string;
type Send = ReturnType<typeof useSend>;

/** The link's #fragment, which only this browser ever sees. */
const useHash = () =>
  useSyncExternalStore(
    (cb) => {
      window.addEventListener("hashchange", cb);
      return () => window.removeEventListener("hashchange", cb);
    },
    () => window.location.hash,
    () => "",
  );

/** One envelope: what's in it, claiming a share with the link, sharing the link, closing it, and every claim. */
export function EnvelopeView({ id }: { id: bigint }) {
  const { address } = useAccount();
  const now = useNow();
  const mounted = useMounted();
  const hash = useHash();
  const { e, loading } = useEnvelope(id);
  const claims = useClaims(id, !!e);
  const names = useNames(e ? [e.sender, ...claims.map((c) => c.wallet)] : []);
  const meta = useTokenMeta(e ? [e.token] : []);
  // Kept above the boxes so their messages stay on screen after the box they came from goes away.
  const claim = useSend();
  const close = useSend();
  if (!IS_LIVE) return <p className="panel p-5 text-[14px] text-soft">Envelopes appear here once the contract is live.</p>;
  if (loading) return <p className="panel p-5 text-[14px] text-muted">Loading envelope #{id.toString()}…</p>;
  if (!e) return <p className="panel p-5 text-[14px] text-soft">There&apos;s no envelope #{id.toString()}.</p>;

  const who: Who = (w) => (names(w) ?? short(w)) + (same(w, address) ? " (you)" : "");
  const m = meta(e.token);
  const t = mounted ? now : 0;
  const open = isOpen(e, t);
  const st = status(e, t);
  const isSender = same(address, e.sender);
  const fromLink = keyFromHash(hash);
  const pk: Hex | undefined = fromLink ?? (mounted ? savedKey(e.claimKey) : undefined);
  const keyOk = !!pk && same(keyAddress(pk), e.claimKey);

  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="label">Envelope #{e.id.toString()}</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">{e.memo || "An envelope for you"}</h1>
            <p className="num mt-1 text-[12px] text-muted">
              from{" "}
              <Link href={`/wallet/${e.sender}`} className="text-soft hover:text-sea">
                {who(e.sender)}
              </Link>{" "}
              · {mounted ? dateText(e.createdAt) : ""}
            </p>
          </div>
          <span className={`chip ${toneClass[st.tone]}`}>
            <span className="dot !h-1.5 !w-1.5" />
            {st.text}
          </span>
        </div>
        <div className="mt-4 border border-gold/40 bg-panel-2 px-3.5 py-3">
          <span className="label block">Inside</span>
          <p className="num mt-1 text-[28px] font-semibold text-gold sm:text-[36px]">
            {amountText(e.amount, m.decimals)} <span className="text-[18px] text-soft sm:text-[22px]">{m.symbol}</span>
          </p>
          <div className="mt-2 h-1.5 w-full bg-line">
            <div className="h-1.5 bg-gold" style={{ width: `${(e.claims / e.shares) * 100}%` }} />
          </div>
          <p className="num mt-1.5 text-[12px] text-muted">
            {e.claims} of {e.shares} claimed{e.left > 0n ? ` · ${amountText(e.left, m.decimals)} ${m.symbol} left` : ""}
          </p>
          {e.token !== HYPE && (
            <p className="num mt-1 break-all text-[11.5px] text-muted">
              coin{" "}
              <a href={`${ELYSIUM.explorer}/address/${e.token}`} target="_blank" rel="noreferrer" className="hover:text-sea">
                {e.token}
              </a>
            </p>
          )}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-4">
          <Fact label="Shares" value={e.shares === 1 ? "One person" : e.random ? `${e.shares} random` : `${e.shares} × ${amountText(equalShare(e), m.decimals)}`} />
          <Fact label="Who can claim" value="Anyone with the link" />
          <Fact label={e.closedAt ? "Closed" : "Open until"} value={!mounted ? "…" : e.closedAt ? dateText(e.closedAt) : `${dateText(e.expiresAt)}${open ? ` (${until(e.expiresAt, now)})` : ""}`} accent={!e.closedAt && !open} />
          <Fact label="Fee" value={e.token === HYPE ? `${e.feeBps / 100}% of each share` : "None"} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <Claims e={e} m={m} claims={claims} who={who} mounted={mounted} />
        <div className="space-y-4">
          {pk && !keyOk && (
            <div className="panel space-y-1 border-amber/50 p-4 sm:p-5">
              <span className="label block !text-amber">Wrong link</span>
              <p className="text-[13px] text-soft">This link&apos;s key doesn&apos;t open envelope #{e.id.toString()}. Ask the sender for the whole link again.</p>
            </div>
          )}
          {open && keyOk && <ClaimBox e={e} m={m} pk={pk!} claims={claims} claim={claim} />}
          {open && !pk && !isSender && (
            <div className="panel space-y-1 p-4 sm:p-5">
              <span className="label block">Claiming</span>
              <p className="text-[13px] text-soft">You need the whole link from the sender to claim, including the part after #.</p>
            </div>
          )}
          {!open && fromLink && keyOk && <Done e={e} m={m} claims={claims} />}
          <Note msg={claim.msg} />
          {isSender && !e.closedAt && <LinkBox e={e} pk={keyOk ? pk : undefined} />}
          {!e.closedAt && (isSender || !open) && <CloseBox e={e} m={m} who={who} isSender={isSender} expired={!open} close={close} />}
          {close.msg && (
            <div className="panel p-4 sm:p-5">
              <Note msg={close.msg} />
            </div>
          )}
          <OwedBox token={e.token} m={m} />
        </div>
      </div>
    </div>
  );
}

function Fact({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0 border border-line bg-panel-2 px-3 py-2.5">
      <span className="label block truncate">{label}</span>
      <span className={`num mt-1 block truncate text-[13.5px] ${accent ? "text-amber" : "text-soft"}`}>{value}</span>
    </div>
  );
}

/** Claiming a share: to the connected wallet, or to any other wallet (so a friend can pay the gas for someone new). */
function ClaimBox({ e, m, pk, claims, claim }: { e: Envelope; m: TokenMeta; pk: Hex; claims: Claim[]; claim: Send }) {
  const { address } = useAccount();
  const { ensure } = useReadyWallet();
  const [connectErr, setConnectErr] = useState<string | null>(null);
  const [other, setOther] = useState(false);
  const [toIn, setToIn] = useState("");
  const typed = useWalletInput(other ? toIn : "");
  const to = other ? typed.address : address;
  const mine = claims.find((c) => same(c.wallet, to));
  const problem = other && !to ? (typed.looking ? "Looking up the wallet…" : "Enter the wallet to send it to.") : mine ? `That wallet already got ${amountText(mine.amount, m.decimals)} ${m.symbol} from this envelope.` : null;

  const doClaim = () =>
    claim.run(
      async (w) => w({ ...envelopes, functionName: "claim", args: [e.id, to!, await signClaim(pk, e.id, to!)] }),
      other ? "Claimed. The share went to that wallet." : "Claimed. It's in your wallet.",
    );

  return (
    <div className="panel space-y-3 border-gold/40 p-4 sm:p-5">
      <span className="label block !text-gold">Open the envelope</span>
      <p className="text-[13px] text-soft">
        {e.shares === 1
          ? `It holds ${amountText(e.left, m.decimals)} ${m.symbol}.`
          : e.random
            ? `${e.shares - e.claims} random shares are left. Each wallet can take one.`
            : `${e.shares - e.claims} shares of ${amountText(equalShare(e), m.decimals)} ${m.symbol} are left. Each wallet can take one.`}
      </p>
      {other && (
        <input
          value={toIn}
          onChange={(ev) => setToIn(ev.target.value.trim())}
          placeholder="0x… or name.ely"
          aria-label="claim to"
          spellCheck={false}
          className="num h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
        />
      )}
      {!address ? (
        <button type="button" onClick={() => void ensure().catch((err) => setConnectErr(explain(err)))} className="btn btn-gold h-11 w-full">
          Connect wallet to claim
        </button>
      ) : (
        <button type="button" onClick={() => void doClaim()} disabled={!!problem || !!claim.busy} className="btn btn-gold h-11 w-full">
          {claim.busy ?? (other ? "Claim to that wallet" : "Claim to my wallet")}
        </button>
      )}
      {problem && !claim.busy && <p className="text-[12px] text-muted">{problem}</p>}
      {connectErr && <p className="text-[12px] text-amber">{connectErr}</p>}
      <button type="button" onClick={() => setOther(!other)} className="text-[12px] text-sea hover:underline">
        {other ? "Claim to my own wallet instead" : "Claiming for someone else? Send it to their wallet"}
      </button>
      <p className="text-[11.5px] leading-relaxed text-muted">
        No HYPE for gas? Send this link to a friend who has some: they can claim it straight into your wallet. Your share goes only to the wallet named in the claim.
      </p>
    </div>
  );
}

/** The envelope is closed but this visitor has its link. */
function Done({ e, m, claims }: { e: Envelope; m: TokenMeta; claims: Claim[] }) {
  const { address } = useAccount();
  const mine = claims.find((c) => same(c.wallet, address));
  return (
    <div className="panel space-y-1 p-4 sm:p-5">
      <span className="label block">{mine ? "You got your share" : "Too late"}</span>
      <p className="text-[13px] text-soft">
        {mine
          ? `${amountText(mine.amount - feeOn(e, mine.amount), m.decimals)} ${m.symbol} went to your wallet.`
          : e.claims === e.shares
            ? "Every share of this envelope has been claimed."
            : "This envelope is closed, so nothing more can be claimed."}
      </p>
    </div>
  );
}

/** The sender's link, to copy again. */
function LinkBox({ e, pk }: { e: Envelope; pk?: Hex }) {
  const [copied, setCopied] = useState(false);
  if (!pk)
    return (
      <div className="panel space-y-1 p-4 sm:p-5">
        <span className="label block">Your link</span>
        <p className="text-[12.5px] text-muted">
          This browser doesn&apos;t have this envelope&apos;s link. It only exists in the link itself; if it&apos;s lost, nobody can claim, and you can take back what&apos;s left below.
        </p>
      </div>
    );
  const link = linkFor(window.location.origin, e.id, pk);
  const copy = () =>
    navigator.clipboard
      .writeText(link)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  return (
    <div className="panel space-y-2 p-4 sm:p-5">
      <span className="label block">Your link</span>
      <p className="num break-all border border-line bg-panel-2 px-3 py-2 text-[11.5px] text-soft">{link}</p>
      <button type="button" onClick={() => void copy()} className="btn btn-gold h-10 w-full">
        {copied ? "Copied" : "Copy link"}
      </button>
      <p className="text-[11.5px] leading-relaxed text-muted">
        Anyone with this link can claim, so send it only to the people it&apos;s for. It isn&apos;t stored anywhere but this browser; save it somewhere if you&apos;ll need it on another device.
      </p>
    </div>
  );
}

/** The sender can take back what's left at any time; after it expires anyone can send the rest back. */
function CloseBox({ e, m, who, isSender, expired, close }: { e: Envelope; m: TokenMeta; who: Who; isSender: boolean; expired: boolean; close: Send }) {
  const [sure, setSure] = useState(false);
  const run = () => void close.run((w) => w({ ...envelopes, functionName: "close", args: [e.id] }), `Closed. ${amountText(e.left, m.decimals)} ${m.symbol} went back to the sender.`).then(() => setSure(false));
  if (!isSender)
    return (
      <div className="panel space-y-2 border-amber/50 p-4 sm:p-5">
        <span className="label block !text-amber">Expired</span>
        <p className="text-[12.5px] text-muted">
          Nobody can claim any more. Anyone can send the {amountText(e.left, m.decimals)} {m.symbol} left back to {who(e.sender)}; whoever presses the button gets nothing.
        </p>
        <button type="button" onClick={run} disabled={!!close.busy} className="btn h-10 w-full">
          {close.busy ?? "Return the rest to the sender"}
        </button>
      </div>
    );
  return (
    <div className="panel space-y-2 p-4 sm:p-5">
      <span className="label block">{expired ? "It expired" : "Take it back"}</span>
      {!sure ? (
        <button type="button" onClick={() => setSure(true)} disabled={!!close.busy} className="btn h-10 w-full">
          Take back the {amountText(e.left, m.decimals)} {m.symbol} left
        </button>
      ) : (
        <div className="space-y-2">
          <p className="text-[12.5px] text-amber">The envelope closes and nobody can claim from it any more, even with the link.</p>
          <div className="flex gap-2">
            <button type="button" onClick={run} disabled={!!close.busy} className="btn h-10 flex-1 border-amber/60 text-amber">
              {close.busy ?? "Yes, take it back"}
            </button>
            <button type="button" onClick={() => setSure(false)} className="btn h-10">
              Back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Every claim, in order. */
function Claims({ e, m, claims, who, mounted }: { e: Envelope; m: TokenMeta; claims: Claim[]; who: Who; mounted: boolean }) {
  const best = e.random && claims.length > 1 ? claims.reduce((a, b) => (b.amount > a.amount ? b : a)) : undefined;
  return (
    <div className="panel space-y-3 self-start p-4 sm:p-5">
      <span className="label block">Claimed</span>
      {!claims.length ? (
        <p className="text-[13px] text-muted">Nobody has opened it yet.</p>
      ) : (
        <div className="divide-y divide-line border border-line">
          {claims.map((c, i) => (
            <div key={i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="min-w-0">
                <Link href={`/wallet/${c.wallet}`} className="num block truncate text-[12.5px] text-soft hover:text-sea">
                  {who(c.wallet)}
                </Link>
                <span className="num block text-[11.5px] text-muted">{mounted ? dateText(c.at) : ""}</span>
              </span>
              <span className="num text-[13px] text-gold">
                {c === best && <span className="mr-2 text-[11px] text-sea">luckiest</span>}
                {amountText(c.amount, m.decimals)} {m.symbol}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Payments the connected wallet didn't accept wait in the contract until it withdraws them. */
function OwedBox({ token, m }: { token: Address; m: TokenMeta }) {
  const { address } = useAccount();
  const [owed] = useOwed(address, [token]);
  const w = useSend();
  if (!address || !owed?.amount) return w.msg ? <Note msg={w.msg} /> : null;
  return (
    <div className="panel space-y-2 border-amber/50 p-4 sm:p-5">
      <span className="label block !text-amber">Waiting for you</span>
      <p className="text-[12.5px] text-muted">
        {amountText(owed.amount, m.decimals)} {m.symbol} couldn&apos;t be pushed to your wallet, so it&apos;s kept for you here.
      </p>
      <button type="button" onClick={() => void w.run((x) => x({ ...envelopes, functionName: "withdraw", args: [address, [token]] }), "Withdrawn.")} disabled={!!w.busy} className="btn h-10 w-full">
        {w.busy ?? "Withdraw"}
      </button>
      <Note msg={w.msg} />
    </div>
  );
}
