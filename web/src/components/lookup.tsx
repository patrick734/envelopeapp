"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useWalletInput } from "@/lib/envelopes";
import { Section } from "./ui";

/** Open an envelope by its number or its full link, or a wallet's envelopes by its address or .ely name. */
export function Lookup({ index }: { index: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const t = q.replace(/^#/, "");
  const isId = /^\d+$/.test(t);
  const link = t.match(/\/e\/(\d+)(#k=[0-9a-fA-F]{64})?$/);
  const w = useWalletInput(isId || link ? "" : t);
  const go = () => {
    if (link) return router.push(`/e/${link[1]}${link[2] ?? ""}`);
    if (isId) return router.push(`/e/${t}`);
    if (w.address) router.push(`/wallet/${w.address}`);
  };
  const ok = isId || !!link || !!w.address;
  return (
    <Section id="find" index={index} title="Find an envelope">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value.trim())}
          onKeyDown={(e) => e.key === "Enter" && ok && go()}
          placeholder="Envelope link or number, 0x… wallet or name.ely"
          aria-label="find"
          spellCheck={false}
          className="num h-12 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
        />
        <button onClick={go} disabled={!ok} className="btn btn-gold h-12 sm:w-48">
          {w.looking ? "Looking up…" : "Open"}
        </button>
      </div>
      <p className="mt-1.5 text-[12.5px] text-muted">
        Paste a whole link to open and claim it. A wallet&apos;s page lists the envelopes it sent and the ones it got a share of. Everything here is public on-chain, except the links themselves.
      </p>
    </Section>
  );
}
