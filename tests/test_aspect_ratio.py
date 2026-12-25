# Developed by 3R3BOS
import importlib
import importlib.util
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1]))
import comfy.options
comfy.options.enable_args_parsing()
import nodes
import torch

spec = importlib.util.spec_from_file_location("aspect_ratio_master", ROOT / "nodes/aspect_ratio_master.py")
arm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(arm)


class ResolutionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        for module in ("flux", "hunyuan", "mochi", "sd3", "lt", "cosmos", "hidream_o1", "chroma_radiance", "minimax_h3"):
            for name, node in vars(importlib.import_module("comfy_extras.nodes_" + module)).items():
                if name.startswith("Empty"):
                    nodes.NODE_CLASS_MAPPINGS[node.define_schema().node_id] = node

    def run_node(self, family, **opts):
        return arm.AspectRatioMaster().scout(family, "Middle Quality", "16:9 (Cinematic)", False, 1032, 768,
                                             False, 1, 1.0, "test", **opts)["result"]

    def test_profiles(self):
        json.dumps(arm.AspectRatioMaster.INPUT_TYPES())
        for name, p in arm.PROFILES.items():
            with self.subTest(name=name):
                latent = arm.empty_latent(name, p, 128, 96, 1, 2)
                if not p["channels"]:
                    self.assertIsInstance(latent, arm.ExecutionBlocker)
                    continue
                tensor = latent["samples"]
                if name == "MiniMax H3":
                    tensor = tensor.tensors[0]
                self.assertEqual(tensor.ndim, 5 if p["temporal"] else 4)
                self.assertEqual(tuple(tensor.shape[:2]), (2, p["channels"]))
                self.assertEqual(tuple(tensor.shape[-2:]), (96 // p["factor"], 128 // p["factor"]))

    def test_presets(self):
        for name, size in [("SDXL 1.0", (1344, 768)), ("Qwen", (1664, 928)), ("Wan Video", (1280, 720)),
                           ("MiniMax H3", (1344, 768)), ("Mochi", (848, 480)), ("HiDream-O1", (2560, 1440))]:
            self.assertEqual(self.run_node(name, make_latent=False)[:2], size)
        for old, new in arm.LEGACY.items():
            self.assertEqual(arm.resolve_profile(old, None), new)
            self.assertIn(new, arm.PROFILES)

    def test_image(self):
        image = torch.empty((1, 600, 800, 3))
        self.assertEqual(self.run_node("SDXL 1.0", image=image, size_mode="Closest preset")[:2], (1152, 896))
        self.assertEqual(self.run_node("SDXL 1.0", image=image, size_mode="Match image", flip_source=True)[:2], (600, 800))
        self.assertEqual(self.run_node("SDXL 1.0", image=image, size_mode="Image ratio", megapixels=0.48)[:2], (800, 600))
        self.assertEqual(self.run_node("Flux.2 D", size_mode="Long side", edge=1024)[2]["samples"].shape, (1, 128, 36, 64))
        self.assertEqual(arm.dimensions(arm.PROFILES["Wan Video"], (1, 1), 1, 1, "Custom", 1032, 768, 1, 1, 0), (1040, 768))

    def test_temporal(self):
        wan = self.run_node("Wan Video", frames=80)
        self.assertEqual(wan[2]["samples"].shape, (1, 16, 21, 90, 160))
        self.assertEqual(wan[4], 81)
        h3 = self.run_node("MiniMax H3", seconds=5, fps=30, segment_frames=64)
        self.assertEqual(h3[4], 124)
        self.assertEqual(h3[5], 124 / 24)
        self.assertEqual(h3[7], 2)
        self.assertEqual(h3[2]["samples"].tensors[0].shape, (1, 24, 37, 48, 84))
        self.assertEqual(self.run_node("LTXV2", frames=96)[2]["samples"].shape[2], 13)

    def test_preview_header(self):
        entries = {key: {"shape": [96, 32]} for key in (
            "video_patch_proj.weight", "condition_proj.weight", "final_layer.video_out.weight",
            "adaln_t_table", "rope.inv_freq",
            "blocks.0.attn.q_norm.weight", "blocks.0.attn.qkv_proj.weight", "blocks.0.mlp.fc1.weight",
        )}
        with patch.object(arm.folder_paths, "get_full_path", return_value="test.safetensors") as resolve, \
                patch.object(arm.comfy.utils, "safetensors_header") as header:
            self.assertIsNone(arm.preview_profile("input", "test.safetensors"))
            self.assertIsNone(arm.preview_profile("checkpoints", "test.ckpt"))
            resolve.assert_not_called()
            header.return_value = json.dumps(entries)
            self.assertEqual(arm.preview_profile("diffusion_models", "test.safetensors"), "MiniMax H3 Image")
            entries.update({"audio_patch_proj.weight": {"shape": [32]}, "final_layer.audio_out.weight": {"shape": [32]}})
            header.return_value = json.dumps({"model.diffusion_model." + k: v for k, v in entries.items()})
            self.assertEqual(arm.preview_profile("checkpoints", "test.safetensors"), "MiniMax H3")

    def test_auto(self):
        for config, fmt, family in [("QwenImage", "Wan21", "Qwen"), ("WAN21_T2V", "Wan21", "Wan Video"),
                                    ("Flux2", "Flux2", "Flux.2 D"), ("Unknown", "Unknown", "Dimensions only")]:
            objects = {"model_config": type(config, (), {})(), "latent_format": type(fmt, (), {})()}
            model = type("Model", (), {"get_model_object": staticmethod(objects.__getitem__)})()
            self.assertEqual(arm.resolve_profile(arm.AUTO, model), family)


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0]])

