"""Collect public counters only. All npm packages share one date window."""

import json
import re
import time
import os
from datetime import date, datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

today = datetime.now(timezone.utc).date()
file = Path("site/data.json")
# Display | npm master | VS Code | GitHub | Cask or formula | PyPI
catalog = """Codex|@openai/codex|openai.chatgpt|openai/codex|cask/codex|
Claude Code|@anthropic-ai/claude-code|anthropic.claude-code|anthropics/claude-code|cask/claude-code|
Pi|@earendil-works/pi-coding-agent||earendil-works/pi|formula/pi-coding-agent|
OpenCode|opencode-ai||anomalyco/opencode|formula/opencode|
GitHub Copilot|@github/copilot|github.copilot|github/copilot-cli|cask/copilot-cli|
DeepSeek Harness|@deepseek-ai/dsh||deepseek-ai/deepseek-harness|cask/deepseek-harness|
Gemini CLI|@google/gemini-cli|google.geminicodeassist|google-gemini/gemini-cli|formula/gemini-cli|
Oh My Pi|@oh-my-pi/pi-coding-agent||can1357/oh-my-pi||
Kimi Code|@moonshot-ai/kimi-code|moonshot-ai.kimi-code|MoonshotAI/kimi-code|formula/kimi-code|
Qwen Code|@qwen-code/qwen-code|qwenlm.qwen-code-vscode-ide-companion|QwenLM/qwen-code|formula/qwen-code|
Amp|@ampcode/cli||||
Cline|cline|saoudrizwan.claude-dev|cline/cline|formula/cline|
Factory Droid|@factory/cli||Factory-AI/factory|cask/droid|
Kilo Code|@kilocode/cli|kilocode.Kilo-Code|Kilo-Org/kilocode||
Kimi CLI (legacy)|||MoonshotAI/kimi-cli|formula/kimi-cli|kimi-cli
Aider|||Aider-AI/aider|formula/aider|aider-chat
Mistral Vibe|||mistralai/mistral-vibe|formula/mistral-vibe|mistral-vibe
OpenHands CLI|||OpenHands/OpenHands-CLI||openhands
Antigravity CLI||||cask/antigravity-cli|
Cursor CLI||||cask/cursor-cli|
Kiro CLI||||cask/kiro-cli|
Grok Build||||cask/grok-build|
Goose CLI|||aaif-goose/goose|formula/block-goose-cli|
Devin CLI||||cask/devin-cli|
Muse Code||||cask/muse-code|
Junie|||JetBrains/junie|cask/junie|"""
products = {
    row.split("|")[0]: dict(
        zip(["npm", "vs", "gh", "brew", "py"], row.split("|")[1:], strict=True)
    )
    for row in catalog.splitlines()
}
urls = {
    "npm": "https://api.npmjs.org/downloads/range/{}:{}/{}",
    "vs": "https://marketplace.visualstudio.com/items?itemName={}",
    "gh": "https://api.github.com/repos/{}",
    "brew": "https://formulae.brew.sh/api/{}.json",
    "py": "https://pypistats.org/packages/{}",
}


def count(n):
    if type(n) is not int or n < 0:
        raise ValueError("counter")
    return n


def parse(t, n, raw, first, end):
    if t == "vs":
        m = re.search(r"([\d,]+)\s+installs\b", raw.decode(), re.I)
        if not m:
            raise ValueError("missing counter")
        return int(m[1].replace(",", ""))
    if t == "py":
        m = re.search(r"Downloads last month:\s*([0-9,]+)", raw.decode())
        if not m:
            raise ValueError("missing counter")
        return int(m[1].replace(",", ""))
    a = json.loads(raw)
    if t == "npm":
        days = a["downloads"]
        if (
            a["package"] != n
            or len(days) != (end - first).days + 1
            or any(
                x["day"] != (first + timedelta(days=i)).isoformat()
                for i, x in enumerate(days)
            )
        ):
            raise ValueError("incomplete period")
        return [count(x["downloads"]) for x in days]
    if t == "gh":
        return count(a["stargazers_count"])
    if t == "brew":
        kind, name = n.split("/")
        if a.get({"cask": "token", "formula": "name"}[kind]) != name:
            raise ValueError("unexpected brew token")
        return count(a["analytics"]["install"]["30d"][name])
    raise ValueError("channel")


def counter_request(channel, url):
    req = Request(
        url,
        headers={
            "User-Agent": "HarnessTrends/1.0 (+https://github.com/flyresearch/harness-trends)"
        },
    )
    if channel == "gh" and url.startswith("https://api.github.com/repos/"):
        token = os.environ.get("GITHUB_TOKEN")
        if token:
            req.add_unredirected_header("Authorization", "Bearer " + token)
    return req


def request(job):
    name, t, n, first, end = job
    url = urls[t].format(first, end, n) if t == "npm" else urls[t].format(n)
    d = {"id": n, "url": url, "asof": str(today)}
    for attempt in range(3):
        try:
            with urlopen(counter_request(t, url), timeout=15) as r:
                value = parse(t, n, r.read(6000000), first, end)
            return name, t, dict(d, value=value)
        except Exception as e:
            reason = (
                "HTTP " + str(e.code) if isinstance(e, HTTPError) else type(e).__name__
            )
            if reason in ("HTTP 403", "HTTP 404", "HTTP 429"):
                break
            if attempt < 2:
                time.sleep(2**attempt)
    return name, t, dict(d, error=reason)


def reusable(channel, previous, item):
    if channel == "npm" or previous.get("id") != item["id"] or "value" not in previous:
        return False
    if not previous.get("asof"):
        return False
    age = (today - date.fromisoformat(previous["asof"])).days
    return 0 <= age <= 7


def refresh():
    old = json.loads(file.read_text()) if file.exists() else {}
    with urlopen(
        "https://api.npmjs.org/downloads/point/last-week/@openai/codex", timeout=20
    ) as r:
        end = date.fromisoformat(json.load(r)["end"])
    if not 1 <= (today - end).days <= 4 or str(end) < old.get("end", ""):
        raise ValueError("unexpected npm date")
    first = end - timedelta(days=364)
    report = {
        "end": str(end),
        "date": str(today),
        "products": {name: {} for name in products},
    }
    jobs = [
        (name, t, n, first, end)
        for name, row in products.items()
        for t, n in row.items()
        if n
    ]
    failed = []
    with ThreadPoolExecutor(5) as pool:
        for name, t, item in pool.map(request, jobs):
            if "error" in item:
                print(name, t, item["error"])
                prev = old.get("products", {}).get(name, {}).get(t, {})
                if not reusable(t, prev, item):
                    failed.append((name, t))
                else:
                    item = dict(prev, error=item["error"])
            report["products"][name][t] = item
    if failed:
        raise ValueError(f"Incomplete sample {failed}")
    if not sum(
        row["npm"]["value"][-1] for row in report["products"].values() if "npm" in row
    ):
        raise ValueError("Empty final day")
    tmp = file.with_suffix(".tmp")
    tmp.write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n")
    os.replace(tmp, file)
    print(end, len(jobs))


if __name__ == "__main__":
    refresh()
