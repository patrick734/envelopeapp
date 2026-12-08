"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts({ index }: { index: string }) {
  const a = SITE.addresses;
  const rows: [string, string][] = [
    ["Envelopes", a.envelopes],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "An envelope's HYPE or coins sit in the Envelopes contract until they're claimed or go back to the sender. Nobody else can move them, including the Envelopes team.",
    "A claim needs a signature from the key in the link, naming the wallet the share goes to. A claim seen in flight can't be pointed at another wallet.",
    "Each wallet can claim once per envelope. Shares are equal, or random between 1 unit and twice the average of what's left; they always add up to what was put in.",
    "The sender can close an envelope at any time and take back what's left. Once it expires, anyone can send the rest back to the sender.",
    "The fee is set when an envelope is made (0.5% now, never above 2%) and is taken only from HYPE as it's claimed. Returns and coin envelopes are free.",
    "The team can change only the fee for envelopes made later. Nobody can change an envelope once it's made.",
  ];
  return (
    <Section id="contracts" index={index} title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="divide-y divide-line self-start border border-line">
          {rows.map(([label, addr]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="text-[13px] text-soft">{label}</span>
              {addr ? (
                <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                  {addr} ↗
                </a>
              ) : (
                <span className="num text-[11.5px] text-dim">at launch</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
