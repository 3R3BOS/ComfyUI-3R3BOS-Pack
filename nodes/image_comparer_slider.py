# Developed by 3R3BOS
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

import comfy.model_management as mm
import folder_paths


class ImageComparerSlider:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {"image_1": ("IMAGE",)},
            "optional": {f"image_{i}": ("IMAGE",) for i in range(2, 21)},
        }

    RETURN_TYPES = ()
    OUTPUT_NODE = True
    FUNCTION = "compare_images"
    CATEGORY = "3R3BOS/Image"
    DESCRIPTION = ("Inspect still images. Click a thumbnail for B, Shift-click for A. "
                   "Wheel to zoom, drag to pan and double-click to fit. Metrics use the 8-bit previews.")

    def compare_images(self, image_1, **kwargs):
        # Locked references and other inspectors may still use earlier previews.
        root = Path(folder_paths.get_temp_directory())
        root.mkdir(parents=True, exist_ok=True)
        folder = Path(tempfile.mkdtemp(prefix="3r3bos_compare_", dir=root))
        results = []
        for slot in range(20):
            batch = image_1 if slot == 0 else kwargs.get(f"image_{slot + 1}")
            if batch is None:
                continue
            for index, frame in enumerate(batch):
                mm.throw_exception_if_processing_interrupted()
                pixels = frame.detach().cpu().float().numpy() * 255
                array = np.clip(pixels, 0, 255, out=pixels).astype(np.uint8)
                del pixels
                image = Image.fromarray(array[..., 0] if array.shape[-1] == 1 else array)
                filename = f"{slot}_{index}.png"
                image.save(folder / filename, compress_level=1)
                width, height = image.size
                thumb = filename
                if max(width, height) > 256:
                    thumb = f"thumb_{filename}"
                    image.thumbnail((256, 256), Image.Resampling.BILINEAR)
                    image.save(folder / thumb, compress_level=1)
                results.append({
                    "filename": filename, "thumbnail": thumb, "subfolder": folder.name,
                    "type": "temp", "slot_index": slot, "batch_index": index, "batch_size": len(batch),
                    "width": width, "height": height,
                })
        return {"ui": {"slider_images": results}}

