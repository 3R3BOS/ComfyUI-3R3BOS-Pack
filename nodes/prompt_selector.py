# Developed by 3R3BOS
import asyncio
import hashlib
import json
import os
from pathlib import Path
import tempfile
import threading

from aiohttp import web
import folder_paths
from server import PromptServer

LEGACY = Path(__file__).resolve().parents[1] / "prompts_db.json"
DB_PATH = Path(folder_paths.get_system_user_directory("3R3BOS_Pack")) / "prompts_db.json"
DB_LOCK = threading.Lock()


def _name(value):
    return isinstance(value, str) and value.strip() and value not in ("__proto__", "constructor", "prototype")


def _items(categories):
    for groups in categories.values():
        for group, items in groups.items():
            if group != "_meta":
                yield from items


def _validate(data):
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object.")
    if data.get("version") != 2:
        data = {"version": 2, "categories": data, "presets": {}}
    categories, presets = data.get("categories"), data.get("presets")
    if not isinstance(categories, dict) or not isinstance(presets, dict):
        raise ValueError("Invalid library structure.")
    for name, groups in categories.items():
        if not _name(name) or not isinstance(groups, dict):
            raise ValueError("Invalid category.")
        meta = groups.get("_meta", {})
        if not isinstance(meta, dict) or not isinstance(meta.get("subcolors", {}), dict):
            raise ValueError("Invalid category settings.")
        for group, items in groups.items():
            if group != "_meta" and (not _name(group) or not isinstance(items, list)):
                raise ValueError("Invalid subcategory.")
    ids = set()
    for item in _items(categories):
        if not isinstance(item, dict) or not _name(item.get("id")) or not isinstance(item.get("name"), str) or not isinstance(item.get("prompt"), str):
            raise ValueError("Each entry needs an id, name and prompt.")
        if item["id"] in ids:
            raise ValueError("Duplicate prompt ID: " + item["id"])
        ids.add(item["id"])
        image = item.get("thumbnail", "")
        if not isinstance(image, str) or (image and not image.startswith(("data:image/webp;base64,", "data:image/png;base64,", "data:image/jpeg;base64,"))):
            raise ValueError("Only embedded thumbnails are supported.")
        if not isinstance(item.get("lora", ""), str):
            raise ValueError("Invalid LoRA name.")
    for name, preset in presets.items():
        if not _name(name) or not isinstance(preset, dict) or not isinstance(preset.get("text"), str) or not isinstance(preset.get("items"), list):
            raise ValueError("Invalid saved composition.")
        for entry in preset["items"]:
            if not isinstance(entry, dict) or not _name(entry.get("id")) or not isinstance(entry.get("weight", 1), (float, int)):
                raise ValueError("Invalid composition entry.")
    return data


def _write(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
    try:
        with tmp:
            tmp.write(raw)
            tmp.flush()
            os.fsync(tmp.fileno())
        os.replace(tmp.name, path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def _read():
    if DB_PATH.exists():
        return DB_PATH.read_bytes()
    if LEGACY.exists():
        raw = LEGACY.read_bytes()
        _validate(json.loads(raw))
        _write(DB_PATH, raw)
        return raw
    return b"{}"


def _revision(raw):
    return '"' + hashlib.sha256(raw).hexdigest() + '"'


def _library(update=None, expected=None, legacy=False):
    with DB_LOCK:
        raw = _read()
        data = _validate(json.loads(raw))
        if update is not None:
            if expected != _revision(raw) and not (legacy and expected is None):
                raise web.HTTPConflict(text="Library changed elsewhere. Reload before saving.")
            if legacy:
                update = {"version": 2, "categories": update, "presets": data["presets"]}
            data = _validate(update)
            new = json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2).encode()
            if raw != new:
                if DB_PATH.exists():
                    backups = [DB_PATH.with_suffix(f".bak{i}.json") for i in range(1, 4)]
                    for old, dest in reversed(list(zip(backups, backups[1:]))):
                        if old.exists():
                            os.replace(old, dest)
                    _write(backups[0], raw)
                _write(DB_PATH, new)
                raw = new
        return data, _revision(raw)


async def _handle_library(request):
    legacy = request.query.get("v") != "2"
    try:
        update = await request.json() if request.method == "POST" else None
        if request.method == "POST" and update is None:
            raise ValueError("Expected a library.")
        data, revision = await asyncio.to_thread(_library, update, request.headers.get("If-Match"), legacy)
    except ValueError as exc:
        return web.Response(status=400, text=str(exc))
    except OSError:
        return web.Response(status=500, text="Cannot access the prompt library. Check folder permissions.")
    if legacy:
        data = data["categories"] if update is None else {"status": "success"}
    return web.json_response(data, headers={"ETag": revision, "Cache-Control": "no-store"})


if hasattr(PromptServer, "instance") and hasattr(PromptServer.instance, "routes"):
    PromptServer.instance.routes.get("/3r3bos/prompts_db")(_handle_library)
    PromptServer.instance.routes.post("/3r3bos/prompts_db/save")(_handle_library)


class PromptSelector:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {
            "selected_items": ("STRING", {"default": "[]"}),
            "custom_text": ("STRING", {"default": ""}),
        }}

    RETURN_TYPES = ("STRING",)
    RETURN_NAMES = ("text",)
    FUNCTION = "build_prompt"
    CATEGORY = "3R3BOS/Text"

    def build_prompt(self, selected_items, custom_text=""):
        if custom_text.strip():
            return (custom_text.strip(),)
        try:
            selected = json.loads(selected_items)
        except json.JSONDecodeError:
            return ("",)
        if not isinstance(selected, list) or not selected:
            return ("",)
        data, _ = _library()
        prompts = {item["id"]: item["prompt"] for item in _items(data["categories"])}
        parts = []
        for entry in selected:
            key = entry.get("id") if isinstance(entry, dict) else entry
            if key not in prompts:
                continue
            weight = entry.get("weight", 1) if isinstance(entry, dict) else 1
            text = prompts[key]
            parts.append(text if weight == 1 else f"({text}:{weight})")
        return (", ".join(parts).replace(", ,", ","),)

    @classmethod
    def IS_CHANGED(cls, selected_items, custom_text=""):
        if custom_text.strip():
            return custom_text
        with DB_LOCK:
            return selected_items, _revision(_read())

