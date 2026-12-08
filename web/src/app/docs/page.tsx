import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const E = SITE.envelope;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Envelopes does",
      body: (
        <p>
          An envelope holds HYPE or any coin on Elysium (chain {ELYSIUM.id}) behind a link. Whoever has the link claims a share to their wallet; you don&apos;t need their address,
          and they don&apos;t even need HYPE for gas if a friend claims it for them. What nobody claims goes back to the sender.
        </p>
      ),
    },
    {
      id: "make",
      title: "Making an envelope",
      body: (
        <Bullets
          items={[
            <>
              <b>Message</b> (optional): up to {E.maxText} characters, shown when the link is opened. It&apos;s public on-chain, so don&apos;t put anything private in it.
            </>,
            <>
              <b>What&apos;s inside</b>: HYPE, or any coin on Elysium (paste its address and approve it first). Coins that take a cut on transfer are refused, so what you put in is
              exactly what can be claimed.
            </>,
            <>
              <b>How many people</b>: 1 to {E.maxShares}. Each wallet can claim once.
            </>,
            <>
              <b>Split</b>: equal shares, or random (&quot;lucky&quot;) shares, each between 1 unit and twice the average of what&apos;s left, the last share taking the rest. The
              random order is set from a public seed when the envelope is made, so it&apos;s for fun, not a secret.
            </>,
            <>
              <b>Open for</b>: claims stop after this. You can take back what&apos;s left at any time; after it expires, anyone can send the rest back to you.
            </>,
          ]}
        />
      ),
    },
    {
      id: "link",
      title: "How the link works",
      body: (
        <Bullets
          items={[
            <>
              When you make an envelope, your browser creates a one-time key. Only the key&apos;s address goes on-chain; the key itself is only in the link, after the{" "}
              <span className="num">#</span>, which browsers never send to any server.
            </>,
            <>To claim, the page uses the key to sign the wallet the share should go to, and the claim is sent from a connected wallet. The contract checks the signature.</>,
            <>Because the signature names the receiving wallet, someone who sees a claim on its way can&apos;t redirect it to themselves.</>,
            <>
              Anyone with the link can claim, with as many wallets as there are shares left. Send it only to the people it&apos;s for. For a big group, random shares and a short
              expiry limit what one person could take.
            </>,
            <>The link is kept in the sender&apos;s browser so they can copy it again. If it&apos;s lost, nobody can claim; the sender takes back what&apos;s left.</>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          The fee is taken only from HYPE as it&apos;s claimed: 0.5% of each share at launch, never above 2%, and fixed for each envelope when it&apos;s made. Coin envelopes,
          returns to the sender, and making and closing envelopes are free. The fee goes to the fee vault, which sends it only to the treasury. The owner of the contracts can change
          the fee for envelopes made later, and nothing else. ${t} is Envelopes&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Envelopes", SITE.addresses.envelopes],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <span className="num">create(token, amount, shares, random, claimKey, expiresAt, memo)</span> returns the envelope&apos;s id (<span className="num">token</span>{" "}
          <span className="num">address(0)</span> is HYPE, sent with the call). <span className="num">claim(id, wallet, signature)</span>, where the signature is the link key
          signing <span className="num">claimHash(id, wallet)</span> as a personal message; anyone can submit it. <span className="num">close(id)</span>,{" "}
          <span className="num">withdraw(wallet, tokens)</span>. Reads: <span className="num">getEnvelope(s)</span>, <span className="num">getClaims</span>,{" "}
          <span className="num">sentBy</span>, <span className="num">claimedBy</span>, <span className="num">hasClaimed</span>, <span className="num">owed(Many)</span>,{" "}
          <span className="num">envelopeCount</span>. Events: <span className="num">Created</span>, <span className="num">Claimed</span>, <span className="num">Closed</span>,{" "}
          <span className="num">Paid</span>, <span className="num">Withdrawn</span>. Links look like <span className="num">/e/&lt;id&gt;#k=&lt;key&gt;</span>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Send HYPE or any coin as a link: one person or a group claims it, and what&apos;s left comes back to the sender.</p>}
      sections={sections}
    />
  );
}
