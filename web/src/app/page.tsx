import { Contracts } from "@/components/contracts";
import { EnvelopeForm } from "@/components/envelope-form";
import { Mine } from "@/components/envelope-list";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";
import { Section } from "@/components/ui";

const STEPS = [
  ["Fill an envelope", "Put in HYPE or any coin on Elysium, add a message, and choose how many people it's for: one, or a group with equal or random shares."],
  ["Send the link", "Share it in a chat, an email or a post. The link holds a one-time key; it's never sent to us or put on-chain."],
  ["They open it", "Whoever has the link claims a share to their wallet, once each. Someone with no HYPE for gas can have a friend claim it straight into their wallet."],
] as const;

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Crypto links on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Send HYPE as a link. <span className="text-gold">No address needed.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            A gift for a friend, a welcome for someone new to Elysium, or a lucky drop for a whole group chat. Whatever nobody claims comes back to you, and you can take
            it back at any time before then.
          </p>
        </div>
        <Section id="make" index="01" title="Make an envelope">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <EnvelopeForm />
            <ol className="space-y-4 self-start border border-line bg-panel-2 p-4">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="num text-[12px] text-sea">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <span className="block text-[14px] font-semibold text-text">{t}</span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-soft">{d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </Section>
        <Mine index="02" />
        <Lookup index="03" />
        <Contracts index="04" />
      </main>
      <Footer />
    </div>
  );
}
