# Harness Trends

[Explore the dashboard](https://harnesstrends.com/) · [Compare agents](https://harnesstrends.com/?compare=codex,claude-code,pi,opencode,kimi-code) · [Methodology](https://harnesstrends.com/?method)

A bilingual dashboard of public distribution counters for AI coding agents. No private session data, analytics scripts or remotely loaded icons.

## Run locally

Use Python 3.10+, Node.js 20+ and Google Chrome with Chinese fonts. Build from a full Git checkout to include dated snapshots. The generated site works offline.

```sh
python3 -m unittest
npm ci --ignore-scripts
npm run build
python3 -m http.server 8000 -d dist
```

## Collection

Run `python3 collect.py` for a fresh public snapshot. A scheduled GitHub Actions workflow checks the data at 10:21 UTC daily, commits new observations and publishes the static site through GitHub Pages. Changes to main publish the committed snapshot. Run the workflow manually to refresh on demand.

Each entry in [data.json](site/data.json) records the public source URL, identifier and UTC retrieval date. npm values span 365 days in chronological order ending on the inclusive top-level end date. Scalar values use the observation date. An error marks a retained observation. Git history preserves snapshots. CSV exports use one row per observation.

Downloads include updates, CI and repeated installations. The share denominator includes all tracked npm packages. No unique user or revenue estimates are inferred. The catalog in collect.py defines the coverage of each independent channel.

## Historical rankings

HTI charts and history.json cover the latest snapshot date and the preceding 90 calendar days where available. /history/ covers all archived dates. Rankings use the current HTI formula with each UTC day’s final snapshot and catalog. versions.json records the original versions and npm cutoffs. Reports use the closing catalog and require npm coverage for both periods. The ranking exports include npm_end, npm_end_7d and npm_end_30d for the current snapshot and exact baseline dates. The cutoff can repeat or advance by several days. New packages and changed sources count toward current report totals with unavailable comparisons shown as dashes. Previews use the current catalog until the edition is published.

## Channel coverage

The [Homebrew rankings](https://harnesstrends.com/?channel=brew#rankings) include standalone CLIs. Search by tool or command, for example [agy](https://harnesstrends.com/?tool=agy). Cross-channel suggestions lead to the full ranking with the matching row highlighted. Only rows visible in the current channel are exported from the ranking. The footer CSV includes every observation.

The [coverage review](COVERAGE.md) records package identity checks and known gaps. See [icon sources](ICONS.md) for artwork and attribution. Run `node --test test_metrics.js test_icons.js` alongside the Python tests when updating the catalog.

The refresh step uses the job's built-in `GITHUB_TOKEN` for GitHub repository metadata. Authorization is scoped to direct requests to the GitHub repository API and excluded from redirects. Local collection works anonymously when this variable is unset.
