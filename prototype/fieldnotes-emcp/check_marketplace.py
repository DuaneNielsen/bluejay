"""Check the Fieldnotes marketplace over loopback without installing plugins."""

import io
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile


def download(path):
    with urlopen("http://127.0.0.1:17430" + path, timeout=5) as response:
        return response.read()


class MarketplaceTest(unittest.TestCase):
    def test_shallow_clone_matches_bundle(self):
        url = "http://127.0.0.1:17430/marketplace.git"
        with tempfile.TemporaryDirectory() as directory:
            subprocess.run(["git", "clone", "--depth=1", url, directory], check=True)

            def git(*args):
                return subprocess.check_output(["git", *args], cwd=directory, text=True).strip()

            self.assertEqual(git("rev-parse", "--is-shallow-repository"), "true")
            self.assertEqual(git("ls-remote", "origin", "HEAD").split()[0], git("rev-parse", "HEAD"))
            with ZipFile(io.BytesIO(download("/marketplace/bundle.zip"))) as bundle:
                self.assertCountEqual(git("ls-files").splitlines(), bundle.namelist())
                for path in bundle.namelist():
                    self.assertEqual((Path(directory) / path).read_bytes(), bundle.read(path))

    def test_survey_plugin(self):
        catalog = json.loads(download("/marketplace/marketplace.json"))
        self.assertEqual(catalog["name"], "fieldnotes-local")
        plugin = next(p for p in catalog["plugins"] if p["name"] == "survey-briefing")
        self.assertEqual(plugin["warnings"], [])
        with ZipFile(io.BytesIO(download(plugin["archive"]))) as archive:
            self.assertIn("skills/survey-briefing/SKILL.md", archive.namelist())
            self.assertNotIn(".mcp.json", archive.namelist())
            for client in ("claude", "codex", "antigravity"):
                manifest = json.loads(archive.read(f".{client}-plugin/plugin.json"))
                self.assertEqual(manifest["name"], plugin["name"])
                self.assertEqual(manifest["version"], plugin["version"])

        with ZipFile(io.BytesIO(download("/marketplace/bundle.zip"))) as bundle:
            for path in (".claude-plugin", ".agents/plugins"):
                index = json.loads(bundle.read(path + "/marketplace.json"))
                self.assertEqual(index["name"], catalog["name"])
                source = next(p["source"] for p in index["plugins"] if p["name"] == plugin["name"])
                root = source if isinstance(source, str) else source["path"]
                self.assertEqual(root, "./plugins/survey-briefing")
                self.assertIn(root[2:] + "/skills/survey-briefing/SKILL.md", bundle.namelist())


if __name__ == "__main__":
    unittest.main()
