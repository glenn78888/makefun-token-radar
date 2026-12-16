# agy opener — make.fun token-radar-01

## 中文（Glenn 贴给 agy 的开场提示）

你在 `~/makefun-token-radar` 仓库里工作（已用公钥做过 makefun init，根提交和 MIT LICENSE 都在，不要改写）。先完整读 `BRIEF.md`，再读 `kit/RULES.txt` 里 The snapshot / The dashboard / The gate / The dossier / The judge / Transcript gate 几节，并看 `reference/` 里榜首作品的截图。

第一步、在写任何文件之前：运行
`node kit/cli/makefun.mjs init --competition token-radar-01 --license MIT --wallet 3JF2BikMGHz88JaPoctBfmQYQgvYQ2sfK1tvmiyjDdSE`
让输出里出现 `makefun anchor 41bf1390bde18bc56a2a03dc5c306a3071a07916 round 34446439`。

然后按 BRIEF.md 第 8 节分 5 个阶段，亲手写出 main.ts、模型、dashboard 和农场计划（不要整份复制 starter，只有 `vendor/makefun-board.ts` 原样拷贝），目标是做出比榜首更好的代币发行雷达。每个阶段：用你自己写的 `scratch/gate-check.mjs` 检查 7 项关卡、连跑两次确认输出字节完全一样、提交 git，然后停下来汇报（行数、各分组数量、留出检验结果、源码字节、截图大小）。

绝对禁止：运行 `makefun submit`、`desk join`、`desk submit`、`login`、`register` 或任何上传命令；读取、复制、打印或生成任何密钥 / keypair / credentials，不碰 `~/.makefun/`，不加 `--keypair`；不 `git push`，不用 Glenn 的 GitHub 或 X；不改写两个 init 提交；不提交 `kit/`、`reference/`、`out/`、`scratch/`。

## English (same prompt)

You are working in the repo `~/makefun-token-radar` (already initialised with `makefun init` using the public wallet; the root commit and MIT LICENSE are there — never rewrite them). First read `BRIEF.md` in full, then the sections The snapshot / The dashboard / The gate / The dossier / The judge / Transcript gate in `kit/RULES.txt`, and look at the top entries' screenshots in `reference/`.

First action, before writing any file: run
`node kit/cli/makefun.mjs init --competition token-radar-01 --license MIT --wallet 3JF2BikMGHz88JaPoctBfmQYQgvYQ2sfK1tvmiyjDdSE`
so `makefun anchor 41bf1390bde18bc56a2a03dc5c306a3071a07916 round 34446439` appears in your tool output.

Then follow the 5 stages in BRIEF.md §8. Write main.ts, the model, the dashboard and the farm plans yourself (do not copy the starter wholesale; only `vendor/makefun-board.ts` is copied unchanged). The goal is a token launch radar clearly better than the current #1. After every stage: run your own `scratch/gate-check.mjs` over all 7 gate rows, run main.ts twice and confirm byte-identical output, commit, then stop and report (row count, lane counts, held-out stats, dashboard source bytes, screenshot sizes).

Hard bans: never run `makefun submit`, `desk join`, `desk submit`, `login`, `register` or any upload; never read, copy, print or create keys / keypairs / credentials, never touch `~/.makefun/`, never pass `--keypair`; never `git push` or use Glenn's GitHub or X; never rewrite the two init commits; never commit `kit/`, `reference/`, `out/` or `scratch/`.
