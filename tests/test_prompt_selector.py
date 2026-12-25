# Developed by 3R3BOS
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1]))
import comfy.options
comfy.options.enable_args_parsing()

spec = importlib.util.spec_from_file_location("prompt_selector", ROOT / "nodes/prompt_selector.py")
prompts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prompts)


class PromptTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.db = root / "user" / "prompts_db.json"
        self.legacy = root / "prompts_db.json"
        self.enterContext(patch.multiple(prompts, DB_PATH=self.db, LEGACY=self.legacy))
        self.items = [{"id":"a", "name":"Light", "prompt":"soft light"},
                      {"id":"b", "name":"Sky", "prompt":"blue sky"}]
        self.data = {"Style":{"_meta":{"color":"#00b4d8"}, "General":self.items}}
        self.node = prompts.PromptSelector()

    def test_legacy_migration(self):
        self.legacy.write_text(json.dumps(self.data))
        self.assertEqual(self.node.build_prompt('["b","a"]'), ("blue sky, soft light",))
        self.assertEqual(self.db.read_bytes(), self.legacy.read_bytes())
        self.assertEqual(self.node.build_prompt('[{"id":"b","weight":1.25,"locked":true},"a"]'),
                         ("(blue sky:1.25), soft light",))
        self.assertEqual(self.node.build_prompt('["a"]', " custom "), ("custom",))

    def test_conflict_and_backup(self):
        _, version = prompts._library()
        prompts._library(self.data, version)
        data, current = prompts._library()
        before = self.node.IS_CHANGED('["a"]')
        data["categories"]["Style"]["General"][0]["prompt"] = "updated"
        prompts._library(data, current)
        with self.assertRaises(prompts.web.HTTPConflict):
            prompts._library(self.data, current)
        self.assertEqual(self.node.build_prompt('["a"]'), ("updated",))
        self.assertNotEqual(before, self.node.IS_CHANGED('["a"]'))
        self.assertEqual(json.loads(self.db.with_suffix(".bak1.json").read_bytes())["categories"], self.data)

    def test_invalid_import(self):
        _, version = prompts._library()
        self.items.append(self.items[0])
        with self.assertRaises(ValueError):
            prompts._library(self.data, version)
        self.assertFalse(self.db.exists())
        self.items.pop()
        self.items[0]["thumbnail"] = "https://example.invalid/a.png"
        with self.assertRaises(ValueError):
            prompts._library(self.data, version)

    def test_failed_write(self):
        _, version = prompts._library()
        with patch.object(prompts.os, "replace", side_effect=OSError("write error")):
            with self.assertRaises(OSError):
                prompts._library(self.data, version)
        self.assertEqual(list(self.db.parent.iterdir()), [])


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0]])

