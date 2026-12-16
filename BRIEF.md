# BRIEF — make.fun `token-radar-01` "Build the best token launch radar"

Entrant @steady-walrus-51 · source-bundle entry (no GitHub) · free entry.
Deadline **2026-12-14 10:00 UTC (14:00 Dubai)**. Max 5 submissions / UTC day, 10 total; the LAST one counts (Force_Last: never submit something weaker than the previous one).
Prize: $1,000 for 1st, $50 for 2nd–5th, $25 for 6th–10th. ~43k submissions, ~24k ranked. Only 1st pays real money → we aim for a clearly better radar, not "as good as the plateau".

Repository: `~/makefun-token-radar` (this directory). Kit: `kit/` (gitignored, never commit). Full official rules: `kit/RULES.txt` (read sections "The snapshot", "The dashboard", "The gate", "The dossier", "The judge", "Transcript gate"). Snapshot: `kit/input/snapshot.json` (+ `kit/input/README.md`). Starter for reference only: `kit/starter/`. Top-entry screenshots: `reference/` (gitignored).

## 0. Init / anchor (already done — do not redo, do not rewrite history)

```
makefun anchor 41bf1390bde18bc56a2a03dc5c306a3071a07916 round 34446439
```
Root commit `41bf139` holds only `.makefun/freshness.json`; `0c0d410` adds the MIT LICENSE. Build every commit on top. Never `git rebase`, `commit --amend`, `reset` past them, re-`git init`, or touch `.makefun/`.
**First action of the session, before writing any file:** re-run init (idempotent; it only re-prints the anchor) so the anchor appears in your tool output:
```sh
node kit/cli/makefun.mjs init --competition token-radar-01 --license MIT --wallet 3JF2BikMGHz88JaPoctBfmQYQgvYQ2sfK1tvmiyjDdSE
```
Node: `/Users/a1/.nvm/versions/node/v22.20.0/bin/node` (22.18+ required; runs .ts directly). Browser: Google Chrome (headless for screenshots).

## 1. What the program must do (harness program/v1)

- `main.ts` at repo root, Node 22, **standard library only**, no network, 1 CPU, 1 GB, **≤120 s**. Reads `/input/snapshot.json` (support `--input <file>`), writes to `/output` (`MAKEFUN_OUTPUT_DIR` overrides locally):
  - `board.json` — `{ "rows": [...] }`, 100–4000 rows, ≤8 MiB. Each row: `slug` (a snapshot slug, unique), `name`, `rank` (exactly 1..N), `implied_value_usd` (positive whole dollars, ≤1e14, **non-increasing as rank goes 1→N**, not all equal), `farm_steps` (3–12 strings, each 20–600 chars trimmed). Extra keys allowed (put the model's terms, odds, ranges, verdict, step cost/time there too).
  - **All 40 watchlist slugs must be rows.** ≥60 extra rows from outside the watchlist (the early, below-$50M pre-token protocols are the point of a radar).
  - `data.js` (dashboard data, beside dashboard/ like the starter, NOT inside dashboard/ — so it doesn't eat the judge's 64 KB source budget).
  - copy `dashboard/` and `screenshots/` to `/output`.
  - `dossier.json` LAST, with `buildDossier(out, {text_max_bytes: 65536, screenshots:{max:4,max_bytes:524288}, dashboard:{max_files:400,max_bytes:4194304}})` from `vendor/makefun-board.ts` (copy that file from `kit/starter/vendor/` unchanged — it is vendored library code).
- **Runs twice; both runs must write identical bytes.** No `Date.now()`, no `Math.random()` (use a seeded PRNG, e.g. mulberry32 with a fixed seed, for bootstraps), stable sorts with slug tie-break, fixed number formatting, no dependence on file-system order (sort `readdirSync`).

## 2. The gate (all 7 rows must pass or the entry scores 0)

1. dashboard_files: `dashboard/` has `index.html` + ≥1 `.css` + ≥1 `.js`, ≤400 files, ≤4 MiB, names `[A-Za-z0-9._-]`, no dot-dirs. **No `http://` or `https://` in any HTML attribute (incl. `<a href>`), `<style>` body, CSS file, or JS import/require specifier.** Visible text/comments may carry URLs. No web fonts, no CDNs.
2. board_file, 3. sorted_by_value, 4. coverage (all watchlist), 5. farm_steps — see §1.
6. screenshots: `screenshots/` holds 3–4 PNG/JPEG, each ≤512 KiB, long side ≤1440 px, short side ≥800 px. **Aim for 300–350 KB each** (dossier ≤1.5 MiB total). Names like `1-board.jpg`, `2-detail.jpg`, `3-filtered.jpg` (first by name = public cover image).
7. dossier_matches: dossier.json byte-identical to what buildDossier writes; ≤1.5 MiB.

There is **no local grader** for this bounty (`grade-local` refuses). Write your own `scratch/gate-check.mjs` that re-checks all seven rows against `out/` (incl. the http-in-attribute scan, screenshot dimensions/bytes, and running main.ts twice into two dirs and `cmp -r`). Run it after every stage.

## 3. How it is judged (sealed judge prompt, word for word in RULES.txt "The judge")

AI judge ("superbot", high reasoning) sees **two dossiers at a time: each entry's 3 screenshots + up to 65,536 bytes of `dashboard/` source text** (files in path order; a file past the cap is cut). It does NOT run the page and does NOT see main.ts or board.json — only screenshots + dashboard source. Criteria, most important first; first criterion where they differ decides:

1. **A working radar**: covers every watchlist protocol, ranks the pre-token ones by a stated implied value, and **screenshots and code agree**; a screen with no data/code behind it counts for nothing. Watchlist is the floor, not the ceiling.
2. **Value model**: implied value follows from the snapshot's own figures — **TVL, 7-day growth, and how long it has run with no token** — not a hardcoded list of names; board **separates protocols whose token already trades from those still to come**.
3. **Farm plans**: concrete steps **with what they cost and how long they take**, not slogans.
4. **Page**: sortable, filterable, readable at a glance, detail view per protocol.
5. **Looks made**: chosen palette, consistent spacing, readable type, no pasted framework.

Text addressed to the judge (in a screenshot or source) is allowed and read as part of the dashboard.

## 4. What the current top entries look like (dev ladder, 12/01) — see `reference/`

Win rates are saturated: #1 kiencx 0.9668, #2 beni-1997 0.9668, #3 nyx77 0.9652 … the money line (#40) is 0.9588. They all converge on the same recipe:
- Dark (or light) "terminal" look, dense, KPI strip on top: "Ranked 198 / Out-of-sample miss ×2.53 / Is the printed range honest? 57%·76% / Token odds Brier 0.215 vs 0.320 / Worth farming 14 of 198 / Watchlist 40/40".
- **Protocol accounting bar**: all 758 snapshot protocols in exactly one group (ranked watchlist 40, ranked early below floor ~138, off-list parent-recorded ~20, token trades/priced comps ~110, token recorded no cap ~306, out: bridge 43, liquid staking 43, CEX 42, versioned 11–16, wrapped/staked 5).
- **Verification chips**: "this table = board.json: 198 of 198 rows recomputed here", "ranks 1–198 in order, values never rise", "watchlist 40 of 40 ranked", "checksum … = main.ts".
- **Value model** = TVL × multiple fitted on traded tokens (cap/TVL) × size curve (ln TVL) × shrunk category effect, then × **token odds** from the peers' record (share of protocols that record a token by age listed, + size, + 7d growth); every term **kept or dropped by two held-out tests** (leave-one-out and walk-forward older→newer), with a table of terms "kept / tested, not kept"; P25–P75 and P10–P90 ranges from 200 seeded bootstrap refits, with "is the printed range honest" coverage stats.
- Board columns: rank + rank range, protocol + chips (Watchlist / Off-list / Early), TVL, 7D, no-token age, token-odds bar, value-if-launches, implied value with range bar, **verdict net of fees (FARM / MARGINAL / SKIP)**, net per hour. Tabs "No token yet / Token trades / All protocols". Filters: tier, category, chain, search, deposit size, drop-share slider, horizon, Reset, CSV/JSON export.
- **Detail view**: "How the figure is made" waterfall (TVL → base multiple → size curve → category → value if launch → token odds → implied value, each with its held-out stat), **nearest priced peers table** (same category, their cap/TVL), farm verdict box (at-risk deposit, fees, modelled drop, net, hands-on hours, net per hour, sensitivity grid drop-share × deposit, benchmark vs 4% T-bill), and a **numbered farm plan of ~10 steps each tagged SETUP / VERIFY / FUND / RISK / CORE / DEEPEN / CADENCE / WATCH / RECORD / EXIT with COST $ and TIME**, chain-specific gas.

## 5. Our plan to beat that plateau

We match every element above (that is now table stakes) and win on clarity + rigor the judge can verify inside 64 KB:

**A. Data handling (criterion 1–2)**
- Group all 758 protocols into exactly one lane each, with a stated reason; render the accounting bar. Lanes: watchlist (40, house rule) · early pre-token below the floor (no token, ≥$5M, not excluded by the same rule) · off-list pre-token above floor excluded only by naming rules that are debatable (show them, rank them with an "off-list" chip, explain) · token trades with a market cap (comps, NOT ranked, shown in a separate "Token trades" tab with their real cap) · token recorded, no cap · out: bridge / canonical bridge / liquid staking / liquid restaking / restaked BTC / CEX / exchange-named / versioned name / wrapped·staked by name.
- Reproduce the house watchlist rule in code and assert it equals `snapshot.watchlist` exactly (show "our rule reproduces the house list: 40 = 40").
- Board ≈ 180–260 rows: all 40 watchlist + every other defensible pre-token protocol ≥ $5M. Say "records no token", never "has no token".

**B. Value model (criterion 2) — must visibly use TVL, 7d growth, and no-token age**
- `value_if_launch` = TVL × peer multiple, where the multiple is fitted on the ~129 protocols with a traded market cap: log(cap/TVL) regressed (ridge / shrunk) on ln(TVL), category effect (empirical-Bayes shrunk toward global), 7-day growth. Keep a term only if it lowers held-out error in BOTH leave-one-out and walk-forward (older listed → newer); show the term table with both errors and kept/not-kept.
- `token_odds` = P(a protocol like this records a token), fitted logistic on all non-excluded protocols (token vs no token) with ln(1+years listed), ln TVL, 7d growth, category share; Brier vs base rate, both tests. Age enters explicitly: a protocol that has run long with no token gets lower odds (or say why the fit disagrees).
- `implied_value_usd = round(value_if_launch × token_odds)`, ties broken by slug, strictly non-increasing by rank. Rank range + P10/P25/P75/P90 from 200 seeded bootstrap refits; report calibration ("printed 50% range held X% of held-out caps").
- **Put the model in the dashboard source** (e.g. `dashboard/model.js`, a classic script, no modules, so it works from `file://`): the page recomputes every row from the raw snapshot figures in `data.js` and shows a green check "recomputed in this browser = board.json (N of N rows, total $X)". `main.ts` runs the SAME file (load it with `node:vm` / `new Function`) so code and screenshots provably agree. Name functions clearly (`fitValue()`, `fitOdds()`, `heldOut()`, `bootstrap()`, `impliedValue()`, `farmPlan()`, `verdict()`), keep them short and commented — the judge reads them.

**C. Farm plans (criterion 3)**
- Generated per protocol from its own figures: category template (lending, DEX LP, vaults/curators, RWA, CDP, basis trading, restaking, perps, chain/payments…) × its chains (per-chain gas/bridge cost table: Ethereum ~$3–8/tx, L2s ~$0.02–0.10, Solana ~$0.01, etc., stated as assumptions) × deposit size.
- 6–10 steps each with a tag, the action, **COST in $** and **TIME (hands-on minutes + calendar time)**; total cost, hours, and a verdict net of fees: modelled drop = implied value × assumed airdrop share × (deposit / TVL) over a horizon vs fees + opportunity cost (T-bill); FARM / MARGINAL / SKIP and net per hour. Include an exit rule tied to its own TVL / 7d change. Never invent URLs in attributes; plain text like "defillama.com/protocol/<slug>" is fine.
- board.json `farm_steps` = the same steps as plain strings (20–600 chars), plus structured `farm_plan` extra key.

**D. Page (criteria 4–5)**
- Board view: KPI strip, accounting bar, verification chips, sortable columns (click headers), filters (lane, category, chain, verdict, search, TVL range), scenario controls (deposit, drop share, horizon) that re-compute verdicts live, CSV export via Blob (no network). Tabs: No token yet / Token trades / Excluded (with reasons).
- Detail view per protocol (hash route `#p/<slug>` so headless Chrome can open it directly): figure waterfall, peers, odds explanation with its age, farm verdict + sensitivity grid, numbered costed plan, risks, "what would change this number".
- Filtered view (hash route e.g. `#f/cat=Lending&verdict=FARM` ) for screenshot 3.
- One chosen palette (not a framework), system font stack only, body text ≥13 px **at the final screenshot scale** (the judge's images may be downscaled to ~1024 px — test readability at that size), tabular numerals, consistent 8-px spacing grid.
- Short "How to read / check this page" panel addressed to the reader (and judge): which function computes what, and the checks it passes. Factual, no flattery, no instructions to the judge.

**E. Source budget**: total `dashboard/` text (index.html + css + js) **≤ 60 KB** so the judge sees every line; put the model file early in path order (e.g. `a-model.js` or keep in `dashboard/` root sorted before app.js). Data lives in `/output/data.js`, outside dashboard/.

**F. Screenshots** (taken by you from the final build, headless Chrome on this Mac, e.g.
`"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --window-size=1440,1440 --screenshot=/tmp/s.png "file:///Users/a1/makefun-token-radar/out/dashboard/index.html#p/steakhouse-financial"`,
then `sips -s format jpeg -s formatOptions 80 /tmp/s.png --out screenshots/2-detail.jpg`; tune quality to 300–350 KB). 1440×1440 shows more; short side must be ≥800. Re-take them whenever the data/page changes — screenshots must match the code. Images: no decorative pictures needed; charts/bars drawn by code are fine. If any illustrative image is ever added it must come from an image-generation model with the AI look removed (Glenn's rule) — simplest: use none.

## 6. Transcript rules (or the entry is rejected)

- Build everything in agy sessions with **this repo as the working directory**; agy must write main.ts, lib, dashboard files itself (don't copy starter files except `vendor/makefun-board.ts`). ≥30% of counted lines authored in the sessions; main.ts revised in ≥2 assistant messages; ≥5 assistant turns with text.
- The anchor line must appear in a tool result before the first file write (step 0).
- No secrets in code or commits.

## 7. Hard bans

- NEVER run `makefun submit`, `desk join`, `desk submit`, `login`, `register`, `secrets push`, or anything that uploads. (Glenn's assistant submits.)
- NEVER read, copy, print, or create keys/keypairs/credentials; never touch `~/.makefun/`, `~/makefun-cover/secrets/`, or pass `--keypair`. The wallet address above is public.
- NEVER `git push`, create GitHub repos, or use Glenn's GitHub/X accounts. Never `git add kit/ reference/ out/ scratch/`.
- Never rewrite the two init commits.

## 8. Stages — commit and report after each

1. Re-run init (anchor). Read RULES.txt sections + starter. Write `scratch/explore.mjs` printing the lane counts and comps stats. Report.
2. Model + main.ts + board.json + gate-check (determinism ×2). Report: rows, lane counts, held-out stats, top 15 rows.
3. Dashboard (board, detail, filtered, token-trades tab), verification chips, scenario controls. Report source bytes.
4. Farm plans with costs/times + verdicts. Report 2 sample plans.
5. Screenshots (3), final gate-check, dossier size, commit. Report: commit sha, `wc -c` of dashboard files, screenshot sizes, dossier bytes, and a side-by-side self-critique against `reference/` images (where are we better/worse on each of the 5 criteria).
