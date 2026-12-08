# Envelopes ($GIFT)

Send HYPE or any coin as a link on **Elysium mainnet** (chain 99901). You fill an envelope, choose how many people it's
for (one, or a group with equal or random shares) and get a link. Whoever has the link claims a share to their wallet:
no address needed up front, and someone with no HYPE for gas can have a friend claim it straight into their wallet. What
nobody claims comes back to the sender.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Envelopes`, `EnvelopesFeeVault`, tests (incl. a fuzz test and a fork test), deploy and verify scripts |
| `web/` | Next.js site: make an envelope (HYPE or a coin, with approval), each envelope's page (claim with the link to your wallet or someone else's, your link to copy, take back what's left, return after expiry, every claim, withdraw), your envelopes (sent, opened), find (by link, number, wallet or name), wallet pages, docs, terms, privacy |
| `brand/` | Token image, X profile picture and banner, and the script that renders them |

## How it works

- **The link.** When an envelope is made, the browser creates a one-time key. Only its address (`claimKey`) goes
  on-chain; the key travels only inside the link, after the `#`, which browsers never send to a server. The sender's
  browser keeps it in local storage so they can copy the link again.
- **Making.** `create(token, amount, shares, random, claimKey, expiresAt, memo)`: HYPE sent with the call or a coin
  approved first (coins that take a cut on transfer are refused), 1–200 shares, at least 1 unit per share, open for up
  to a year, a message up to 140 bytes.
- **Claiming.** `claim(id, wallet, signature)`: the link's key signs `claimHash(id, wallet)` (the contract, chain, id
  and wallet) as a personal message. Anyone can submit it, and the signature names the receiving wallet, so a claim seen
  in flight can't be redirected. Each wallet claims once per envelope.
- **Shares.** Equal: `amount / shares`, the last taking the remainder. Random: each between 1 unit and twice the average
  of what's left, always leaving 1 unit per share still to come; the last takes the rest. The order comes from a seed set
  when the envelope is made. It's public, so random shares are for fun, not a secret draw.
- **Closing.** `close(id)`: the sender at any time, anyone once it has expired; what's left goes back to the sender.
- **Wallets that refuse payments.** HYPE is pushed with a gas limit; if a wallet refuses it or burns the gas, the amount
  is kept for that wallet (`owed`) and it calls `withdraw(wallet, tokens)` later. No wallet can block a claim or a close.
- **Fees.** `feeBps` (0.5% at launch, capped at 2%) is fixed per envelope when it's made and taken only from HYPE as
  it's claimed. Returns to the sender and coin envelopes are free. It goes to `EnvelopesFeeVault`, which sends only to
  the treasury.
- **Reading.** `getEnvelope(s)`, `getClaims`, `sentBy`, `claimedBy`, `hasClaimed`, `owed(Many)`, `envelopeCount`;
  events `Created`, `Claimed`, `Closed`, `Paid`, `Withdrawn`.
- **Owner:** can change only the fee for envelopes made later. It can't change an envelope or move anyone's money.

A link works like cash: anyone who has it can claim, with as many wallets as there are shares left. The site says to
send it only to the people it's for.

## Tests

```bash
cd contracts && npm install && forge test        # 11 tests incl. a fuzz test: any amount, shares, split, fee and claims add up
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract EnvelopesFork -vv
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, a 2 HYPE envelope sent one share to a brand-new wallet with no HYPE (a friend submitted the claim) and one
to a live Jointly 2-of-3 wallet, 0.995 HYPE each with 0.01 to the vault; a random 1,000,000 $ROOM envelope was claimed
by three wallets and closed by its sender, who got the rest back.

The site was also tested end to end on a fork with browser wallets:
- the form turned off random shares for one person, refused 2 wei for 3 people, and showed 3 × 3 HYPE for 9;
- a 10 HYPE envelope for one person: opened without the key the page asked for the whole link, a wrong key was called
  out, and with the link the claim paid 9.95 HYPE to the claimer and 0.05 to the vault;
- a random 5 HYPE envelope for 5: one wallet claimed a share into a brand-new wallet with no HYPE, then its own; the page
  then said that wallet already had one; the luckiest share was marked; the sender saw the link again without the `#`;
- a 1,000,000 $ROOM envelope for 4: approved and made, one share of 250,000 claimed with no fee, and the sender took back
  the other 750,000;
- after the random envelope expired there was no claim button, and a stranger returned what was left to the sender;
- the lists showed 3 sent and 2 opened; pasting a whole link into Find opened it with its key; the new wallet's page
  listed its envelope;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <envelopes>`.
3. **Fill in `web/src/config/site.ts`** (`envelopes`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $GIFT**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $GIFT launches**: set `addresses.token`.
