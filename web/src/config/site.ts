/**
 * Every setting for the Envelopes site lives here. Until the Envelopes contract's address is set, the site shows its
 * pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Envelopes",
    ticker: "GIFT",
    tagline: "Send HYPE or any coin on Elysium as a link. One person or a whole group claims it, even to a brand-new wallet, and what's left comes back to you.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    envelopes: "0xfcf544E5e12d386Cb4E95fF33C6bF5a23E2DDdf4" as `0x${string}` | "",
    feeVault: "0xD181558F7701EF07f4D86a489FF6459bD12eB95f" as `0x${string}` | "",
    /** The $GIFT token, once launched on Montra. */
    token: "0x0c04ffc898a658077ed16016d416a4cfd9ad10b9" as `0x${string}` | "",
  },
  /** Block Envelopes was deployed at. */
  deployBlock: 20130679,

  /** ElyNames on Elysium, for typing wallets as name.ely and showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  envelope: {
    /** Must match the contract's limits. */
    maxText: 140,
    maxShares: 200,
    /** Share counts offered on the form (any number up to maxShares can be typed). */
    shareChoices: [1, 3, 5, 10, 20],
    /** How long claims stay open, in days from now. */
    expiryDays: [1, 3, 7, 30, 90],
    defaultExpiryDays: 7,
    /** Envelopes listed per group on a wallet's page. */
    listed: 50,
  },

  links: {
    /** The site's own address: share cards and links on X use it. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://envelopes.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once the Envelopes contract's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.envelopes);
