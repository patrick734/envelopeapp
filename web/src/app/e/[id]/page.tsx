import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnvelopeView } from "@/components/envelope-view";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { SITE } from "@/config/site";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  // Links carry a key after #; the browser never sends it here, and the page tells search engines not to keep it.
  return { title: `Envelope #${id} · ${SITE.brand.name}`, description: "Someone sent you an envelope on Elysium. Open the link to claim it.", robots: { index: false } };
}

export default async function EnvelopePage({ params }: Props) {
  const { id } = await params;
  if (!/^\d{1,12}$/.test(id)) notFound();
  return (
    <div>
      <Header />
      <main className="mx-auto max-w-[1240px] px-4 py-6 pb-16 sm:px-6">
        <EnvelopeView id={BigInt(id)} />
      </main>
      <Footer />
    </div>
  );
}
