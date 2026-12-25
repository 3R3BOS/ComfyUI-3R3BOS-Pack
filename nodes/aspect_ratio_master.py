# Developed by 3R3BOS
import asyncio
import json
import math
import struct

import numpy as np
import torch
from aiohttp import web
from PIL import Image, ImageDraw, ImageFont

import comfy.model_management as mm
import comfy.model_detection
import comfy.supported_models
import comfy.utils
import folder_paths
import nodes
from comfy_execution.graph_utils import ExecutionBlocker
from server import PromptServer

# Middle Quality uses the sizes below when available. Other presets use decimal MP.
XL = {"1:1": (1024, 1024), "5:4": (1152, 896), "4:3": (1152, 896),
      "3:2": (1216, 832), "16:9": (1344, 768), "2:1": (1408, 704), "21:9": (1536, 640)}
QWEN = {"1:1": (1328, 1328), "16:9": (1664, 928), "3:2": (1584, 1056)}
O1 = {"1:1": (2048, 2048), "4:3": (2304, 1728), "16:9": (2560, 1440),
      "3:2": (2496, 1664), "21:9": (3104, 1312), "5:4": (2304, 1792)}
IMAGE = (0.6, 1.048576, 2.097152)
VIDEO = (0.4096, 0.9216, 2.0736)
LARGE = (1.048576, 4.194304, 6.291456)
RATIOS = [
    "1:1 (Square)", "4:3 (Photo)", "3:4 (Portrait)",
    "16:9 (Cinematic)", "9:16 (Stories)", "21:9 (Ultrawide)",
    "9:21 (Tower)", "3:2 (DSLR)", "2:3 (Classic)",
    "2:1 (Univisium)", "1:2 (Portrait Extra)", "5:4 (Medium)", "4:5 (Social)",
    "7:5 (Print)", "5:7 (Print)", "3:1 (Banner)", "1:3 (Banner)", "32:9 (Dual)", "9:32 (Dual)",
]
PROFILES = {}


def register(names, channels, factor, multiple, mp=IMAGE, sizes=None, temporal=0, native=None):
    profile = dict(channels=channels, factor=factor, multiple=multiple, mp=mp, sizes=sizes or {},
                   temporal=temporal, native=native)
    for name in names:
        PROFILES[name] = profile


register(["SD 1.4", "SD 1.5", "SD 1.5 LCM", "SD 1.5 Hyper", "SD 2.0", "SD 2.1", "SDXL Turbo"],
         4, 8, 8, (0.196608, 0.262144, 0.589824))
register(["SD 2.0 768", "SD 2.1 768", "SD 2.1 Unclip"], 4, 8, 8, (0.262144, 0.589824, 1.048576))
register(["SDXL 0.9", "SDXL 1.0", "SDXL 1.0 LCM", "SDXL Lightning", "SDXL Hyper", "SDXL Distilled",
          "Pony", "Illustrious", "NoobAI", "Kolors", "Playground v2"], 4, 8, 8, sizes=XL)
register(["AuraFlow", "Pony V7", "PixArt a", "PixArt E", "Hunyuan 1"], 4, 8, 16)
register(["SD 3", "SD 3.5", "SD 3.5 Large", "SD 3.5 Large Turbo", "SD 3.5 Medium",
          "Flux.1 S", "Flux.1 D", "Flux.1 Krea", "Flux.1 Kontext", "ZImageTurbo", "ZImageBase",
          "Chroma", "HiDream", "Lumina", "OmniGen2", "Boogu", "Boogu Turbo", "Kandinsky 5 Image",
          "LongCat Image"], 16, 8, 16, native="EmptySD3LatentImage")
register(["Flux.2 D", "Flux.2 Klein 9B", "Flux.2 Klein 9B-base", "Flux.2 Klein 4B", "Flux.2 Klein 4B-base",
          "Flux.3", "Flux.3 Klein", "Flux.3 Klein-base", "MOSS Image", "MOSS Image Turbo", "Fibo 2.0",
          "Fibo 2.0 Turbo", "Ideogram 4.0", "Ideogram 4.6", "Lens", "Lens Turbo", "MageFlow",
          "MageFlow Turbo", "Ernie", "Ernie Turbo"], 128, 16, 16, native="EmptyFlux2LatentImage")
register(["Qwen", "Qwen Image Edit"], 16, 8, 16, (1.048576, 1.763584, 2.359296), QWEN, -1)
register(["Qwen 2.1", "Qwen 2.1 Turbo"], 64, 16, 32)
register(["Anima", "Anima Turbo", "Krea 2", "Krea 2 Turbo", "Joy Image", "Ming Image Design 0.1"],
         16, 8, 16, temporal=-1)
register(["SANA-1.5"], 32, 32, 32)
register(["Hunyuan Image 2.1"], 64, 32, 32, LARGE, native="EmptyHunyuanImageLatent")
register(["HiDream-O1"], 3, 1, 32, LARGE, O1, native="EmptyHiDreamO1LatentImage")
register(["Chroma Radiance", "Z-Image Pixel Space"], 3, 1, 16, native="EmptyChromaRadianceLatentImage")
register(["MiniMax H3 Image"], 24, 16, 32, LARGE, temporal=-1)

# temporal: 0 for BCHW, -1 for one BCTHW frame, positive for video stride. H3 uses 17k+5.
register(["Wan Video", "Wan Video 14B t2v", "Wan Video 14B i2v 720p", "Wan Video 2.2 I2V-A14B",
          "Wan Video 2.2 T2V-A14B", "Cosmos Predict 2"], 16, 8, 16, VIDEO, temporal=4)
register(["Wan Video 1.3B t2v", "Wan Video 14B i2v 480p"], 16, 8, 16,
         (0.262144, 0.39936, 0.9216), {"16:9": (832, 480)}, 4)
register(["Wan Video 2.2 TI2V-5B"], 48, 16, 32, VIDEO, {"16:9": (1280, 704)}, 4)
register(["Hunyuan Video"], 16, 8, 16, VIDEO, temporal=4, native="EmptyHunyuanLatentVideo")
register(["Hunyuan Video 1.5"], 32, 16, 32, VIDEO, temporal=4, native="EmptyHunyuanVideo15Latent")
register(["NVIDIA Cosmos 1"], 16, 8, 16, VIDEO, {"16:9": (1280, 704)}, 8, "EmptyCosmosLatentVideo")
register(["Mochi"], 12, 8, 16, (0.262144, 0.40704, 0.9216), {"16:9": (848, 480)}, 6, "EmptyMochiLatentVideo")
register(["LTXV", "LTXV2", "LTXV 2.3", "LTXV 2.5"], 128, 32, 32, (0.262144, 0.856064, 2.0736),
         temporal=8, native="EmptyLTXVLatentVideo")
register(["CogVideoX"], 16, 8, 16, (0.262144, 0.3456, 0.9216), {"3:2": (720, 480)}, 4)
register(["MiniMax H3"], 24, 16, 32, (0.4096, 1.032192, 2.0736), {"16:9": (1344, 768)}, 17)

# Size-only profiles leave latent creation to the downstream node.
register(["Dimensions only", "Other", "Grok", "Imagen4", "Krea 3", "MAI", "Nano Banana", "ODOR",
          "OpenAI", "Upscaler", "Qwen 2", "Qwen 3", "Stable Cascade", "Reve", "Muse Image", "Seedream",
          "Wan Image 2.7", "Ming Image Design Layer 0.1", "Ideogram 4.5", "Hunyuan3D"], 0, 1, 1)
register(["Flux 3 Video", "HappyHorse", "HappyWan", "Muse Video", "Sora 2", "Veo 3", "Gemini Omni",
          "Wan Video 2.5 T2V", "Wan Video 2.5 I2V", "Wan Video 2.7", "Wan Video 3.0", "Vidu Q1",
          "Kling", "Seedance"], 0, 1, 1, VIDEO, temporal=1)
register(["SVD", "SVD XT"], 0, 1, 8, (0.262144, 0.589824, 1.048576), {"16:9": (1024, 576)}, 1)

AUTO = "Auto (connect MODEL)"
DEFAULT = "Wan Video"
LEGACY = {
    "Wan Video (V2.x/V2.5)": DEFAULT, "NVIDIA Cosmos (Gen/Predict)": "NVIDIA Cosmos 1",
    "Hunyuan Video (V1/V2/V1.5)": "Hunyuan Video", "Mochi 1 (HD/Standard)": "Mochi",
    "HiDream (Video/Dynamic)": "HiDream", "LTX Video / LTX-2": "LTXV",
    "Flux.1 / Flux.2 [Klein]": "Flux.1 D", "Z-Image Family (Base/Turbo/Edit)": "ZImageBase",
    "SANA-1.5 / SANA-Video": "SANA-1.5", "OmniGen / OmniGen2": "OmniGen2",
    "Krea 2 (Turbo/Raw)": "Krea 2", "Aura Flow": "AuraFlow", "Lumina / Lumina-Next": "Lumina",
    "PixArt Alpha/Sigma": "PixArt E", "Hunyuan Image 1.0": "Hunyuan 1",
    "Hunyuan Image 2.1 (2K)": "Hunyuan Image 2.1", "SDXL (Base/Turbo/Lightning)": "SDXL 1.0",
    "Pony / Pony V7": "Pony", "Kolors (Kwai)": "Kolors", "Illustrious / NoobAI": "Illustrious",
    "SD 3.5 (Large/Turbo)": "SD 3.5 Large", "SD 3.0": "SD 3", "SD 1.5 / LCM": "SD 1.5",
}
FORMATS = {
    "SD15": "SD 1.5", "SDXL": "SDXL 1.0", "SDXL_Playground_2_5": "Playground v2",
    "Flux": "Flux.1 D", "Flux2": "Flux.2 D", "Ideogram46": "Ideogram 4.6", "SD3": "SD 3",
    "Wan21": DEFAULT, "Wan22": "Wan Video 2.2 TI2V-5B", "MiniMaxH3AV": "MiniMax H3",
    "MiniMaxH3Video": "MiniMax H3 Image", "LTXV": "LTXV", "LTXAV": "LTXV2", "Mochi": "Mochi",
    "HunyuanVideo": "Hunyuan Video", "HunyuanVideo15": "Hunyuan Video 1.5",
    "HunyuanImage21": "Hunyuan Image 2.1", "Cosmos1CV8x8x8": "NVIDIA Cosmos 1",
    "QwenImage21": "Qwen 2.1", "MingImage": "Ming Image Design 0.1", "CogVideoX": "CogVideoX",
    "CogVideoX1_5": "CogVideoX", "ChromaRadiance": "Chroma Radiance", "HiDreamO1Pixel": "HiDream-O1",
    "ZImagePixelSpace": "Z-Image Pixel Space",
}
CONFIGS = {"QwenImage": "Qwen", "Krea2": "Krea 2", "Anima": "Anima", "JoyImage": "Joy Image",
           "Flux3": "Flux.3", "Fibo2": "Fibo 2.0", "MOSSImage": "MOSS Image", "ZImage": "ZImageBase", "AuraFlow": "AuraFlow",
           "SVD_img2vid": "SVD", "Stable_Cascade_C": "Stable Cascade", "Stable_Cascade_B": "Stable Cascade",
           "SD20": "SD 2.1", "PixArtAlpha": "PixArt a", "PixArtSigma": "PixArt E", "HiDream": "HiDream"}


class _WeightShape:
    """Shape-only view for ComfyUI's architecture detector."""
    __slots__ = ("shape",)

    def __init__(self, entry):
        self.shape = entry["shape"]

    @property
    def ndim(self):
        return len(self.shape)

    def size(self, dim):
        return self.shape[dim]


def preview_profile(folder, filename):
    if folder not in ("diffusion_models", "checkpoints") or not isinstance(filename, str) or not filename.lower().endswith(".safetensors"):
        return None
    path = folder_paths.get_full_path(folder, filename)
    if not path:
        return None
    header = comfy.utils.safetensors_header(path)
    if not header:
        return None
    entries = json.loads(header)
    metadata = entries.pop("__metadata__", {})
    weights = {key: _WeightShape(entry) for key, entry in entries.items()}
    prefix = comfy.model_detection.unet_prefix_from_state_dict(weights)
    if not any(key.startswith(prefix) for key in weights):
        prefix = ""
    config = comfy.model_detection.detect_unet_config(weights, prefix, metadata=metadata)
    if config:
        for cls in comfy.supported_models.models:
            if cls.matches(config, weights, unet_key_prefix=prefix):
                return CONFIGS.get(cls.__name__, FORMATS.get(cls.latent_format.__name__))
    return None


async def model_preview(request):
    try:
        name = await asyncio.to_thread(preview_profile, request.query.get("folder"), request.query.get("filename"))
    except (OSError, ValueError, KeyError, TypeError, IndexError, AttributeError, struct.error):
        # The loader can still identify the model at execution time.
        name = None
    return web.json_response({"profile": name}, headers={"Cache-Control": "no-store"})


if hasattr(PromptServer, "instance") and hasattr(PromptServer.instance, "routes"):
    PromptServer.instance.routes.get("/3r3bos/model_preview")(model_preview)


def resolve_profile(name, model):
    if name != AUTO:
        return LEGACY.get(name, name)
    if model is None:
        raise ValueError("Connect a MODEL for Auto or select a model family.")
    config = type(model.get_model_object("model_config")).__name__
    fmt = type(model.get_model_object("latent_format")).__name__
    return CONFIGS.get(config, FORMATS.get(fmt, "Dimensions only"))


def dimensions(profile, ratio, quality, scale, mode, width, height, megapixels, edge, multiple):
    step = math.lcm(profile["multiple"], multiple or 1)
    x, y = ratio
    if mode == "Custom":
        w, h = width, height
    elif mode == "Long side" or mode == "Short side":
        unit = edge / (max(x, y) if mode == "Long side" else min(x, y))
        w, h = x * unit, y * unit
    else:
        key = f"{max(x, y)}:{min(x, y)}"
        if mode == "Preset" and quality == 1 and key in profile["sizes"]:
            w, h = profile["sizes"][key]
            if x < y:
                w, h = h, w
        else:
            mp = megapixels if mode in ("Megapixels", "Image ratio", "Custom ratio") else profile["mp"][quality]
            unit = math.sqrt(mp * 1_000_000 / (x * y))
            w, h = x * unit, y * unit
    return tuple(max(1, math.floor(v * scale / step + 0.5)) * step for v in (w, h))


def empty_latent(name, profile, width, height, frames, batch):
    if not profile["channels"]:
        return ExecutionBlocker("Dimensions only. Connect width and height to the model's own latent node.")
    if name == "MiniMax H3":
        if "EmptyMiniMaxH3LatentAV" not in nodes.NODE_CLASS_MAPPINGS:
            return ExecutionBlocker("MiniMax H3 requires the native ComfyUI H3 nodes. Update ComfyUI.")
        # Older ComfyUI builds may lack the H3 module.
        from comfy_extras.nodes_minimax_h3 import _empty_av_latent
        latent, _ = _empty_av_latent(width, height, frames, batch)
        return latent
    if profile["native"]:
        cls = nodes.NODE_CLASS_MAPPINGS.get(profile["native"])
        if cls is None:
            return ExecutionBlocker(f"Update ComfyUI to enable {profile['native']}.")
        args = dict(width=width, height=height, batch_size=batch)
        if profile["temporal"] > 0:
            args["length"] = frames
        latent, = cls.execute(**args).result
        return latent
    channels, factor, stride = profile["channels"], profile["factor"], profile["temporal"]
    if channels == 4 and factor == 8:
        latent, = nodes.EmptyLatentImage().generate(width, height, batch)
        return latent
    shape = [batch, channels]
    if stride:
        shape.append(1 + (frames - 1) // stride if stride > 0 else 1)
    shape.extend((height // factor, width // factor))
    return {"samples": torch.zeros(shape, device=mm.intermediate_device())}


def pil2tensor(image):
    return torch.from_numpy(np.array(image).astype(np.float32) / 255.0).unsqueeze(0)


class AspectRatioMaster:
    @classmethod
    def INPUT_TYPES(s):
        priority = [AUTO, "Dimensions only", DEFAULT, "MiniMax H3", "MiniMax H3 Image", "SDXL 1.0",
                    "Flux.1 D", "Flux.2 Klein 9B", "Qwen", "ZImageTurbo"]
        names = priority + sorted(PROFILES.keys() - set(priority)) + list(LEGACY)
        return {
            "required": {
                "use_custom_ratio": ("BOOLEAN", {"default": False, "label_on": "CUSTOM ON", "label_off": "CUSTOM OFF"}),
                "custom_width": ("INT", {"default": 1024, "min": 1, "max": 16384, "step": 1}),
                "custom_height": ("INT", {"default": 1024, "min": 1, "max": 16384, "step": 1}),
                "model_arch": (names, {"default": DEFAULT, "profiles": PROFILES, "legacy": LEGACY, "auto": AUTO}),
                "performance_mode": (["Low Quality", "Middle Quality", "High Quality"], {"default": "Middle Quality"}),
                "aspect_ratio": (RATIOS, {"default": "16:9 (Cinematic)"}),
                "use_batch": ("BOOLEAN", {"default": False, "label_on": "BATCH ON", "label_off": "BATCH OFF"}),
                "batch_size": ("INT", {"default": 1, "min": 1, "max": 64}),
                "custom_scale_factor": ("FLOAT", {"default": 1.0, "min": 0.05, "max": 8.0, "step": 0.05}),
            },
            "optional": {
                "model": ("MODEL", {"tooltip": "Auto reads the model architecture to choose a profile."}),
                "image": ("IMAGE", {"tooltip": "Image ratio uses the MP target. Match image uses the source size."}),
                "size_mode": (["Preset", "Megapixels", "Long side", "Short side", "Image ratio", "Match image", "Closest preset", "Custom ratio"],),
                "megapixels": ("FLOAT", {"default": 1.0, "min": 0.01, "max": 256.0, "step": 0.01}),
                "edge": ("INT", {"default": 1024, "min": 1, "max": 32768}),
                "multiple": (["0", "8", "16", "32", "64", "128"], {"default": "0", "tooltip": "0 = model alignment. Other values also respect the model grid."}),
                "frames": ("INT", {"default": 1, "min": 1, "max": 65536, "tooltip": "Rounded up to the next valid video length."}),
                "fps": ("FLOAT", {"default": 24.0, "min": 0.01, "max": 240.0, "step": 0.01}),
                "seconds": ("FLOAT", {"default": 0.0, "min": 0.0, "max": 3600.0, "step": 0.1, "tooltip": "0 uses frames. H3 uses 24 fps."}),
                "segment_frames": ("INT", {"default": 0, "min": 0, "max": 65536, "tooltip": "0 = single clip. Estimate only, no overlap."}),
                "flip_source": ("BOOLEAN", {"default": False, "tooltip": "Swap image width and height."}),
                "make_latent": ("BOOLEAN", {"default": True, "tooltip": "Turn off to calculate dimensions without allocating a latent."}),
            },
            "hidden": {"unique_id": "UNIQUE_ID"},
        }

    RETURN_TYPES = ("INT", "INT", "LATENT", "IMAGE", "INT", "FLOAT", "FLOAT", "INT", "STRING")
    RETURN_NAMES = ("width", "height", "empty_latent", "preview", "frames", "duration", "megapixels", "segments", "info")
    FUNCTION = "scout"
    CATEGORY = "3R3BOS/Utils"
    DESCRIPTION = ("Select a family or connect MODEL and choose Auto. Custom overrides size_mode. "
                   "Click the cyan header to search models. Shift-click a favorite to remove it. "
                   "Presets approximate the requested ratio. Use Megapixels for proportional scaling.")

    def get_font(self, size):
        fonts = ["arial.ttf", "segoeui.ttf", "Roboto-Regular.ttf", "DejaVuSans.ttf"]
        for font_name in fonts:
            try: return ImageFont.truetype(font_name, size)
            except IOError: continue
        return ImageFont.load_default()

    def create_preview_image(self, width, height, ratio_str, arch_name, mode_name, batch_info):
        W, H = 800, 400
        img = Image.new('RGBA', (W, H), (36, 39, 48, 255))
        draw = ImageDraw.Draw(img)

        for i in range(0, W, 40): draw.line([(i, 0), (i, H)], fill=(45, 48, 58, 255))
        for i in range(0, H, 40): draw.line([(0, i), (W, i)], fill=(45, 48, 58, 255))

        f_xl = self.get_font(46)
        f_md = self.get_font(19)
        f_sm = self.get_font(16)

        draw.rectangle([0, 0, 300, H], fill=(27, 30, 36, 255))
        draw.line([(300, 0), (300, H)], fill=(38, 42, 51, 255), width=2)

        y = 40
        def draw_label(lbl, val, col="#ffffff"):
            nonlocal y
            draw.text((20, y), lbl, fill="#8f9cae", font=f_sm)
            draw.text((20, y+20), str(val), fill=col, font=f_md)
            y += 70

        short_arch = arch_name
        draw_label("ARCHITECTURE", short_arch, "#00b4d8")
        draw_label("MODE", mode_name.upper(), "#00b4d8")
        draw_label("ASPECT RATIO", ratio_str.split(' ')[0])
        if batch_info != "SINGLE":
            draw_label("BATCH", batch_info, "#FF0055")

        cx, cy = 300 + (W-300)//2, H//2
        scale = 0.15
        bw, bh = width * scale, height * scale
        
        max_w, max_h = 450, 350
        if bw > max_w: s=max_w/bw; bw*=s; bh*=s
        if bh > max_h: s=max_h/bh; bw*=s; bh*=s

        x1, y1 = cx - bw/2, cy - bh/2
        x2, y2 = cx + bw/2, cy + bh/2

        border_col = (0, 180, 216)
        draw.rectangle([x1, y1, x2, y2], fill=(0, 180, 216, 40), outline=border_col, width=3)
        
        txt = f"{width} x {height}"
        bbox = draw.textbbox((0,0), txt, font=f_xl)
        tw, th = bbox[2]-bbox[0], bbox[3]-bbox[1]
        
        draw.text((cx - tw/2 + 2, cy - th/2 + 2), txt, fill=(0, 0, 0, 255), font=f_xl)
        draw.text((cx - tw/2, cy - th/2), txt, fill=(255, 255, 255, 255), font=f_xl)

        return pil2tensor(img.convert('RGB'))

    def scout(self, model_arch, performance_mode, aspect_ratio, use_custom_ratio, custom_width, custom_height,
              use_batch, batch_size, custom_scale_factor, unique_id, model=None, image=None, size_mode="Preset",
              megapixels=1.0, edge=1024, multiple=0, frames=1, fps=24.0, seconds=0.0, segment_frames=0, flip_source=False, make_latent=True):
        name = resolve_profile(model_arch, model)
        profile = PROFILES[name]
        quality = ["Low Quality", "Middle Quality", "High Quality"].index(performance_mode)
        mode = "Custom" if use_custom_ratio else size_mode
        if mode in ("Image ratio", "Match image", "Closest preset"):
            if image is None:
                raise ValueError(f"{mode} needs an IMAGE connection.")
            custom_height, custom_width = image.shape[1:3]
            if flip_source:
                custom_width, custom_height = custom_height, custom_width
            if mode == "Match image":
                mode = "Custom"
        if mode == "Closest preset":
            # Measure aspect error after rounding to the model grid.
            ratios = [tuple(map(int, label.split()[0].split(":"))) for label in RATIOS]

            def distance(pair):
                w, h = dimensions(profile, pair, quality, custom_scale_factor, "Preset", 0, 0, megapixels, edge, int(multiple))
                return abs(math.log((w * custom_height) / (h * custom_width)))

            ratio = min(ratios, key=distance)
            mode = "Preset"
        elif mode in ("Custom", "Image ratio", "Custom ratio"):
            ratio = custom_width, custom_height
        else:
            ratio = tuple(map(int, aspect_ratio.split()[0].split(":")))
        w, h = dimensions(profile, ratio, quality, custom_scale_factor, mode, custom_width, custom_height,
                          megapixels, edge, int(multiple))
        stride = profile["temporal"]
        if name == "MiniMax H3":
            fps = 24.0
        requested = math.ceil(seconds * fps) if seconds else frames
        if stride > 0:
            start = 5 if name == "MiniMax H3" else 1
            frames = start + max(0, (requested - start + stride - 1) // stride) * stride
        else:
            frames = 1
        duration = frames / fps if stride > 0 else 0.0
        segments = math.ceil(frames / segment_frames) if segment_frames else 1
        batch = batch_size if use_batch else 1
        if make_latent:
            latent = empty_latent(name, profile, w, h, frames, batch)
        else:
            latent = ExecutionBlocker("Enable make_latent to use the latent output.")
        mp = w * h / 1_000_000
        info = f"{name} | {w}x{h} | {mp:.3f} MP | batch {batch}"
        if stride > 0:
            info += f" | {frames} frames at {fps:g} fps | {duration:.2f}s | segments: {segments}"
        if isinstance(latent, ExecutionBlocker):
            info += " | dimensions only"
        divisor = math.gcd(w, h)
        label = performance_mode if mode == "Preset" else mode
        preview = self.create_preview_image(w, h, f"{w // divisor}:{h // divisor}", name, label,
                                            str(batch) if use_batch else "SINGLE")
        return {"ui": {"resolution": [dict(name=name, w=w, h=h, frames=frames, fps=fps, allocated=not isinstance(latent, ExecutionBlocker), info=info)]},
                "result": (w, h, latent, preview, frames, duration, mp, segments, info)}

