import { SITE } from "@/config/site";

/** The Envelopes mark: an envelope (orange) closed with a seal (teal). Drawn on a 64 grid; the cut-outs use the panel colour. */
export const ORANGE = "#FF8A4C";
export const TEAL = "#2DD4BF";
export const CUT = "#0A0D10";
export const MARK: [string, string][] = [
  ["M6 16h52v38H6z", ORANGE],
  ["M6 16l26 21 26-21v7L32 44 6 23z", CUT],
  ["M32 28.5a11.5 11.5 0 1 1 0 23a11.5 11.5 0 1 1 0-23z", CUT],
  ["M32 31a9 9 0 1 1 0 18a9 9 0 1 1 0-18z", TEAL],
  ["M32 35.5l1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3-2.2-2.1 3-.4z", CUT],
];

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(255,138,76,0.4))" } : undefined}>
      {MARK.map(([d, fill], i) => (
        <path key={i} d={d} fill={fill} />
      ))}
    </svg>
  );
}

/** The brand name as a logo, in orange. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
