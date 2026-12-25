# Developed by 3R3BOS
import asyncio
import io
import json
import queue
import random
import secrets
import time
from concurrent.futures import Future

import numpy as np
from aiohttp import web
from PIL import Image

import comfy.model_management as mm
from comfy_execution.graph_utils import ExecutionBlocker, is_link
from server import PromptServer


# Keep image tensors on the execution thread.
_sessions = {}
INTERACTIVE = ("Manual", "Single", "Multiple")
MODES = [*INTERACTIVE, "Range", "Every N", "Random N", "First", "Last", "Pass Through"]


class Selection:
    def __init__(self, count, single):
        self.count = count
        self.single = single
        self.requests = queue.Queue()
        self.indices = None
        self.cancelled = False
        self.last_seen = time.monotonic()


async def selection_handler(request):
    data = await request.json()
    if not isinstance(data, dict):
        raise web.HTTPBadRequest(text="Expected a gallery action.")
    token = data.get("session")
    session = _sessions.get(token) if isinstance(token, str) else None
    if session is None or session.cancelled or session.indices is not None:
        raise web.HTTPConflict(text="Selection has ended.")
    action = data.get("action")
    if action == "cancel":
        session.cancelled = True
    elif action == "confirm":
        indices = data.get("selection")
        if (not isinstance(indices, list) or not indices or (session.single and len(indices) != 1)
                or any(type(i) is not int or not 0 <= i < session.count for i in indices)
                or len(set(indices)) != len(indices)):
            raise web.HTTPBadRequest(text="Choose valid, distinct frames.")
        session.indices = indices
    elif action == "ping":
        session.last_seen = time.monotonic()
    else:
        raise web.HTTPBadRequest(text="Unknown gallery action.")
    return web.json_response({"status": "received"})


async def preview_handler(request):
    session = _sessions.get(request.match_info["session"])
    if session is None:
        raise web.HTTPGone()
    index = int(request.match_info["index"])
    if not 0 <= index < session.count:
        raise web.HTTPNotFound()
    full = request.query.get("full") == "1"
    result = Future()
    session.requests.put((index, full, result))
    try:
        raw = await asyncio.wait_for(asyncio.wrap_future(result), 30)
    except asyncio.CancelledError:
        result.cancel()
        raise
    except asyncio.TimeoutError:
        raise web.HTTPGatewayTimeout()
    if raw is None:
        raise web.HTTPGone()
    return web.Response(body=raw, content_type="image/png" if full else "image/jpeg",
                        headers={"Cache-Control": "private, no-store"})


if hasattr(PromptServer, "instance") and hasattr(PromptServer.instance, "routes"):
    routes = PromptServer.instance.routes
    routes.post("/3r3bos/batch_selection")(selection_handler)
    routes.get(r"/3r3bos/batch_preview/{session}/{index:\d+}")(preview_handler)


def _preview(frame, full):
    pixels = frame.detach().cpu().float().numpy() * 255
    array = np.clip(pixels, 0, 255, out=pixels).astype(np.uint8)
    image = Image.fromarray(array[..., 0] if array.shape[-1] == 1 else array)
    if not full:
        image.thumbnail((320, 320), Image.Resampling.BILINEAR)
        if image.mode == "RGBA":
            background = Image.new("RGB", image.size, "#1b1e24")
            background.paste(image, mask=image.getchannel("A"))
            image = background
    out = io.BytesIO()
    if full:
        image.save(out, format="PNG", compress_level=1)
    else:
        image.save(out, format="JPEG", quality=85)
    return out.getvalue()


def _select(images, unique_id, mode):
    server = PromptServer.instance
    sid = server.client_id
    if not sid:
        raise ValueError("Open ComfyUI in a browser for interactive selection or choose an automatic mode.")
    token = secrets.token_hex(16)
    session = Selection(len(images), mode == "Single")
    _sessions[token] = session
    event = {"id": str(unique_id), "session": token, "mode": mode, "count": len(images),
             "width": images.shape[2], "height": images.shape[1]}
    thumbnails = {}
    next_send = 0
    try:
        while True:
            mm.throw_exception_if_processing_interrupted()
            now = time.monotonic()
            if session.cancelled or now - session.last_seen > 90:
                raise mm.InterruptProcessingException()
            if session.indices is not None:
                return session.indices
            if now >= next_send:
                server.send_sync("3r3bos-batch-start", event, sid)
                next_send = now + 5
            try:
                index, full, result = session.requests.get(timeout=0.1)
            except queue.Empty:
                continue
            if not result.set_running_or_notify_cancel():
                continue
            try:
                if full:
                    raw = _preview(images[index], True)
                else:
                    if index not in thumbnails:
                        thumbnails[index] = _preview(images[index], False)
                    raw = thumbnails[index]
                result.set_result(raw)
                del raw
            except (OSError, ValueError, RuntimeError, TypeError) as exc:
                result.set_exception(exc)
                raise
    finally:
        _sessions.pop(token, None)
        while not session.requests.empty():
            _, _, result = session.requests.get_nowait()
            if result.set_running_or_notify_cancel():
                result.set_result(None)
        server.send_sync("3r3bos-batch-end", {"id": str(unique_id), "session": token}, sid)


def _automatic(mode, count, start, end, n, seed):
    if mode == "Pass Through":
        return list(range(count))
    if mode == "First":
        return [0]
    if mode == "Last":
        return [count - 1]
    if mode == "Random N":
        return sorted(random.Random(seed).sample(range(count), min(n, count)))
    first = min(start, count) - 1
    last = min(end or count, count) - 1
    step = n if mode == "Every N" else 1
    if mode not in ("Range", "Every N"):
        raise ValueError(f"Unknown selection mode: {mode}")
    direction = 1 if first <= last else -1
    return list(range(first, last + direction, step * direction))


def _take(images, indices):
    if not indices:
        return ExecutionBlocker(None)
    if len(indices) == len(images) and all(i == j for i, j in enumerate(indices)):
        return images
    return images[indices]


class BatchSelector:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {"images": ("IMAGE",)},
            "optional": {
                "mode": (MODES, {"default": "Manual", "tooltip": "Manual preserves frame order. Multiple uses click order. Drag selected frames to reorder."}),
                "start": ("INT", {"default": 1, "min": 1, "max": 2147483647, "tooltip": "First frame, starting at 1."}),
                "end": ("INT", {"default": 0, "min": 0, "max": 2147483647, "tooltip": "Inclusive. 0 goes to the last frame. Reverse the range for reverse order."}),
                "n": ("INT", {"default": 2, "min": 1, "max": 2147483647, "tooltip": "Interval for Every N, count for Random N."}),
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xffffffffffffffff, "control_after_generate": False}),
            },
            "hidden": {"unique_id": "UNIQUE_ID", "dynprompt": "DYNPROMPT"},
        }

    RETURN_TYPES = ("IMAGE", "IMAGE", "STRING", "INT")
    RETURN_NAMES = ("selected_images", "rejected_images", "selected_indices", "selection_count")
    OUTPUT_TOOLTIPS = ("Original frames in selection order.", "Unselected frames in source order. Empty branches are skipped.",
                       "Zero-based indices as a JSON array.", "Number of selected frames.")
    FUNCTION = "select_batch"
    CATEGORY = "3R3BOS/Image"
    OUTPUT_NODE = True

    def select_batch(self, images, unique_id, mode="Manual", start=1, end=0, n=2, seed=0, dynprompt=None):
        count = len(images)
        if not count:
            indices = []
        elif mode in INTERACTIVE:
            indices = _select(images, unique_id, mode)
        else:
            indices = _automatic(mode, count, start, end, n, seed)

        # Copy frames only for connected image outputs.
        used = {0, 1} if dynprompt is None else {
            link[1] for node_id in dynprompt.all_node_ids()
            for link in dynprompt.get_node(node_id)["inputs"].values()
            if is_link(link) and link[0] == str(unique_id)
        }
        selected = _take(images, indices) if 0 in used else ExecutionBlocker(None)
        rejected = ExecutionBlocker(None)
        if 1 in used and len(indices) < count:
            chosen = set(indices)
            rejected = _take(images, [i for i in range(count) if i not in chosen])
        return selected, rejected, json.dumps(indices), len(indices)

    @classmethod
    def IS_CHANGED(cls, images, unique_id, **kwargs):
        return float("nan")

