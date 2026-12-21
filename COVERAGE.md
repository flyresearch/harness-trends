# CLI coverage review · 2026-12-21

This pass covers the standalone CLI gap in the Homebrew channel. We screened the public [cask index](https://formulae.brew.sh/api/cask.json) and [formula index](https://formulae.brew.sh/api/formula.json) by name and description, then inspected the selected package metadata, upstream links and executable targets. The two indexes contained 7,961 casks and 8,800 formulae at review time. The catalog is curated and does not claim complete market coverage.

## Added

| Product | Homebrew counter | Executable or project identity |
|---|---|---|
| [Antigravity CLI](https://antigravity.google/docs/getting-started/?tab=cli) | [cask/antigravity-cli](https://formulae.brew.sh/cask/antigravity-cli) | `agy` wrapper. Excludes `antigravity`, `antigravity-ide` and Google's install scripts. |
| [Cursor CLI](https://cursor.com/blog/cli) | [cask/cursor-cli](https://formulae.brew.sh/cask/cursor-cli) | `cursor-agent`, separate from the editor. |
| [Kiro CLI](https://kiro.dev/docs/cli/installation/) | [cask/kiro-cli](https://formulae.brew.sh/cask/kiro-cli) | `kiro-cli`, separate from the IDE. |
| [Grok Build](https://grok.com/product/build) | [cask/grok-build](https://formulae.brew.sh/cask/grok-build) | `grok` from the CLI package. Excludes `grok-build-app` and the unrelated `grok` formula. |
| [Goose CLI](https://github.com/aaif-goose/goose) | [formula/block-goose-cli](https://formulae.brew.sh/formula/block-goose-cli) | The AAIF project. Excludes the desktop cask and the database migration formula named `goose`. GitHub stars cover the whole project. |
| [Devin CLI](https://docs.devin.ai/cli) | [cask/devin-cli](https://formulae.brew.sh/cask/devin-cli) | `devin` from Cognition. Excludes the desktop cask. |
| [Muse Code](https://dev.meta.ai/products/muse-code) | [cask/muse-code](https://formulae.brew.sh/cask/muse-code) | Meta's `muse` binary. |
| [Junie](https://github.com/JetBrains/junie) | [cask/junie](https://formulae.brew.sh/cask/junie) | JetBrains distributes the `junie` binary inside the app bundle. GitHub stars cover the product repository. |

Each new channel gets its own dated observation. For Homebrew the metric is the exact package's rolling 30-day install counter. A package can include multiple commands. The counter measures package installs, not command invocations, unique people or all distribution paths. The npm sample remains unchanged.

## Candidates and exclusions

- Hermes Agent and OpenClaw have general-purpose agent counters. Their package totals include non-coding use. WorkBuddy also targets office automation. Keep those separate from the coding leaderboard pending a distinct category.
- The [CodeBuddy CLI](https://www.codebuddy.ai/docs/cli/quickstart) uses a different package from the CodeBuddy IDE casks. The Homebrew formula named `amp` is an unrelated editor. Neither is a valid proxy for CLI installs.
- Letta Code, MiMo Code, jcode, AtomCode, ForgeCode, VTCode and Zot surfaced as additional candidates. They remain outside this release pending individual cross-channel and artwork reviews. Review CodeBuddy's npm distribution in that pass as well.
- Keep desktop products, wrappers, orchestrators, dashboards and unrelated namesakes out of CLI counts. A missing channel is untracked and must never be interpreted as zero.
