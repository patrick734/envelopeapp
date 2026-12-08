"use client";

import Link from "next/link";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { IS_LIVE } from "@/config/site";
import { useNames } from "@/lib/coins";
import { short } from "@/lib/format";
import { useMounted, useNow } from "@/lib/hooks";
import { allIds, amountText, status, toneClass, useEnvelopes, useTokenMeta, useWalletIds, type Envelope } from "@/lib/envelopes";
import { dateText } from "./send";
import { Section } from "./ui";

/** Envelopes as rows: message, amount, sender, how many claimed, status. */
function EnvelopeRows({ list, empty }: { list: Envelope[]; empty: string }) {
  const names = useNames(list.map((e) => e.sender));
  const meta = useTokenMeta(list.map((e) => e.token));
  const now = useNow();
  const mounted = useMounted();
  if (!list.length) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line border border-line">
      {list.map((e) => {
        const m = meta(e.token);
        const st = status(e, mounted ? now : 0);
        return (
          <Link key={e.id.toString()} href={`/e/${e.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-3 hover:bg-panel-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] text-text">
                <span className="num text-[12px] text-dim">#{e.id.toString()} </span>
                {e.memo || "Envelope"}
              </span>
              <span className="num block text-[11.5px] text-muted">
                from {names(e.sender) ?? short(e.sender)}
                {mounted ? ` · ${dateText(e.createdAt)}` : ""}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <span className="num text-[13px] text-text">
                {amountText(e.amount, m.decimals)} {m.symbol}
              </span>
              <span className={`chip ${toneClass[st.tone]}`}>{st.text}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/** The connected wallet's envelopes. */
export function Mine({ index }: { index: string }) {
  const { address } = useAccount();
  const off = !IS_LIVE ? "This fills in once the contract is live." : !address ? "Connect your wallet to see your envelopes." : null;
  return (
    <Section id="mine" index={index} title="Your envelopes">
      {off ? <p className="text-[13px] text-muted">{off}</p> : <WalletEnvelopes wallet={address!} you />}
    </Section>
  );
}

/** Any wallet's envelopes: sent, and received. */
export function WalletEnvelopes({ wallet, you = false }: { wallet: Address; you?: boolean }) {
  const ids = useWalletIds(wallet);
  const { list, loading } = useEnvelopes(allIds(ids.sent, ids.got));
  if (!IS_LIVE) return <p className="text-[13px] text-muted">Envelopes appear here once the contract is live.</p>;
  if (ids.loading || loading) return <p className="text-[13px] text-muted">Loading…</p>;
  const sent = list.filter((e) => ids.sent.includes(e.id));
  const got = list.filter((e) => ids.got.includes(e.id));
  const groups: [string, Envelope[], string][] = [
    [you ? "Sent by you" : "Sent", sent, you ? "You haven't made an envelope yet." : "None."],
    [you ? "Opened by you" : "Received", got, you ? "Envelopes you claim from show up here." : "None."],
  ];
  return (
    <div className="space-y-5">
      {groups.map(([title, l, empty]) => (
        <div key={title}>
          <span className="label mb-2 block">
            {title}
            {l.length ? ` · ${l.length}` : ""}
          </span>
          <EnvelopeRows list={l} empty={empty} />
        </div>
      ))}
    </div>
  );
}
