# Developed by 3R3BOS
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1]))
import comfy.options
comfy.options.enable_args_parsing()
import nodes
import torch

spec = importlib.util.spec_from_file_location("image_comparer", ROOT / "nodes/image_comparer_slider.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ComparerTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.enterContext(patch.object(module.folder_paths, "get_temp_directory", return_value=temp.name))
        self.compare = module.ImageComparerSlider().compare_images

    def test_cache_and_order(self):
        images = torch.rand((2, 256, 512, 3))
        original = images.clone()
        records = self.compare(images, image_20=images[:1], image_3=images)["ui"]["slider_images"]
        self.assertEqual([(r["slot_index"],r["batch_index"]) for r in records], [(0,0),(0,1),(2,0),(2,1),(19,0)])
        second = self.compare(images)["ui"]["slider_images"]
        self.assertNotEqual(second[0]["subfolder"],records[0]["subfolder"])
        self.assertTrue(torch.equal(images,original))
        for entry in records:
            folder = self.root / entry["subfolder"]
            with Image.open(folder / entry["filename"]) as img:
                self.assertEqual(img.size,(512,256))
            with Image.open(folder / entry["thumbnail"]) as img:
                self.assertEqual(img.size,(256,128))

    def test_formats(self):
        for c, mode in [(1,"L"),(3,"RGB"),(4,"RGBA")]:
            tensor = torch.full((1,8,16,c),0.5,dtype=torch.bfloat16)
            result = self.compare(tensor)["ui"]["slider_images"][0]
            self.assertEqual(result["filename"],result["thumbnail"])
            with Image.open(self.root / result["subfolder"] / result["filename"]) as img:
                self.assertEqual(img.mode,mode)
                self.assertEqual(img.convert("RGB").getpixel((0,0)),(127,127,127))

    def test_interruption(self):
        module.mm.interrupt_current_processing()
        with self.assertRaises(module.mm.InterruptProcessingException):
            self.compare(torch.rand(1,64,64,3))


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0]])

