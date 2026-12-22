import unittest
from unittest.mock import patch
from urllib.request import HTTPRedirectHandler
import json
from datetime import date
import collect as c


class Tests(unittest.TestCase):
    def test_batch(self):
        d = json.loads(c.file.read_text())
        end = date.fromisoformat(d["end"])
        self.assertLess(end, date.fromisoformat(d["date"]))
        self.assertEqual(set(d["products"]), set(c.products))
        for name, row in d["products"].items():
            self.assertEqual(
                {k: v["id"] for k, v in row.items()},
                {k: v for k, v in c.products[name].items() if v},
            )
            for k, v in row.items():
                self.assertLessEqual(v["asof"], d["date"])
                if k == "npm":
                    self.assertEqual(len(v["value"]), 365)
                    self.assertIn(":" + d["end"] + "/", v["url"])
                    list(map(c.count, v["value"]))
                else:
                    c.count(v["value"])

    @patch.object(c, "today", date(2026, 12, 22))
    def test_retention_limit(self):
        item = {"id": "example"}
        old = dict(item, value=0, asof="2026-12-15")
        self.assertTrue(c.reusable("gh", old, item))
        self.assertFalse(c.reusable("npm", old, item))
        self.assertFalse(c.reusable("gh", dict(old, id="other"), item))
        for day in ("2026-12-14", "2026-12-23"):
            self.assertFalse(c.reusable("gh", dict(old, asof=day), item))

    def test_invalid(self):
        for v in [-1, None, True, "3"]:
            self.assertRaises(ValueError, c.count, v)
        day = date(2026, 1, 1)
        for raw in [
            b'{"package":"x","downloads":[]}',
            b'{"package":"x","downloads":[{"day":"2026-01-02","downloads":0}]}',
        ]:
            self.assertRaises(ValueError, c.parse, "npm", "x", raw, day, day)
        self.assertRaises(ValueError, c.parse, "vs", "x", b"new layout", day, day)

    def test_counters(self):
        for channel, raw in [
            ("vs", b"1,234 installs"),
            ("py", b"Downloads last month: 1,234"),
            ("gh", b'{"stargazers_count":1234}'),
            ("brew", b'{"name":"x","analytics":{"install":{"30d":{"x":1234}}}}'),
        ]:
            self.assertEqual(c.parse(channel, "formula/x", raw, None, None), 1234)

    def test_cli_identity(self):
        key = c.products["Antigravity CLI"]["brew"]
        self.assertEqual(key, "cask/antigravity-cli")
        self.assertEqual(c.products["Goose CLI"]["brew"], "formula/block-goose-cli")
        payload = {
            "token": "antigravity-cli",
            "analytics": {"install": {"30d": {"antigravity-cli": 123}}},
        }
        self.assertEqual(c.parse("brew", key, json.dumps(payload), None, None), 123)
        for wrong in ["antigravity", "antigravity-ide", "cursor-cli"]:
            self.assertRaises(
                ValueError,
                c.parse,
                "brew",
                key,
                json.dumps(dict(payload, token=wrong)),
                None,
                None,
            )
        self.assertRaises(
            ValueError,
            c.parse,
            "brew",
            "formula/antigravity-cli",
            json.dumps(payload),
            None,
            None,
        )

    def test_distinct_packages(self):
        for channel in c.urls:
            ids = [r[channel].lower() for r in c.products.values() if r[channel]]
            self.assertEqual(len(ids), len(set(ids)), channel)

    @patch.dict("os.environ", {"GITHUB_TOKEN": "test-only"})
    def test_token_scope(self):
        repo = c.counter_request("gh", "https://api.github.com/repos/org/project")
        self.assertEqual(repo.get_header("Authorization"), "Bearer test-only")
        redirected = HTTPRedirectHandler().redirect_request(
            repo, None, 302, "Found", {}, "https://example.org/new"
        )
        self.assertIsNone(redirected.get_header("Authorization"))
        for k, url in c.urls.items():
            if k != "gh":
                self.assertIsNone(c.counter_request(k, url).get_header("Authorization"))
        self.assertIsNone(
            c.counter_request(
                "gh", "https://api.github.com.example.org/repos/x/y"
            ).get_header("Authorization")
        )
