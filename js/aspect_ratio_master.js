// Developed by 3R3BOS
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const cyan = "#00b4d8", muted = "#a1afc1", white = "#f0f4fa";
const gcd = (a, b) => b ? gcd(b, a % b) : a;
const token = label => label.split(" ")[0];

function dimensions(p, v, ratio, mode) {
    const [x, y] = mode === "Custom ratio" || mode === "Custom"
        ? [v.custom_width, v.custom_height] : token(ratio).split(":").map(Number);
    const quality = v.performance_mode === "Low Quality" ? 0 : v.performance_mode === "High Quality" ? 2 : 1;
    const preset = p.sizes[Math.max(x, y) + ":" + Math.min(x, y)];
    let w = x, h = y;
    if (mode === "Preset" && quality === 1 && preset) {
        [w, h] = x < y ? [preset[1], preset[0]] : preset;
    } else if (mode !== "Custom") {
        const mp = mode === "Preset" ? p.mp[quality] : v.megapixels;
        const unit = mode === "Long side" ? v.edge / Math.max(x, y)
            : mode === "Short side" ? v.edge / Math.min(x, y) : Math.sqrt(mp * 1e6 / (x * y));
        w *= unit;
        h *= unit;
    }
    const m = Number(v.multiple) || 1;
    const step = p.multiple * m / gcd(p.multiple, m);
    return [w, h].map(n => Math.max(1, Math.round(n * v.custom_scale_factor / step)) * step);
}

function values(node) {
    return Object.fromEntries(node.widgets.map(w => [w.name, w.value]));
}

function setValue(node, name, value) {
    const widget = node.widgets.find(w => w.name === name);
    if (!widget || value === widget.value) return;
    widget.value = value;
    widget.callback?.(value, app.canvas, node);
}

function chooseModel(node, schema) {
    const dialog = document.createElement("dialog");
    dialog.style.cssText = "background:#1b1e24;color:#f0f4fa;border:1px solid #343946;border-radius:12px;padding:16px;width:390px";
    const search = document.createElement("input");
    search.placeholder = "Search model families (Wan, Flux 2, SDXL)…";
    search.style.cssText = "background:#111419;color:white;width:100%;box-sizing:border-box;padding:10px;border:1px solid #00b4d8;border-radius:6px";
    const list = document.createElement("div");
    list.style.cssText = "margin-top:10px;max-height:50vh;overflow:auto";
    const clean = str => str.toLowerCase().replace(/[^a-z0-9]/g, "");
    const names = node.widgets.find(w => w.name === "model_arch").options.values;
    function render() {
        list.replaceChildren();
        for (const name of names) {
            if (!clean(name).includes(clean(search.value))) continue;
            const row = document.createElement("button");
            const profile = schema.profiles[name];
            const hint = !profile ? "MODEL" : !profile.channels ? "Size only" : profile.temporal > 0 ? "Video" : "Image";
            row.style.cssText = "display:flex;justify-content:space-between;width:100%;padding:8px;color:white;border:0;background:#242730;margin:2px 0;cursor:pointer";
            row.textContent = name;
            const kind = document.createElement("span");
            kind.textContent = hint;
            kind.style.color = profile && !profile.channels ? "#ffb547" : cyan;
            row.append(kind);
            row.onclick = () => {
                setValue(node, "model_arch", name);
                node.graph?.change();
                dialog.close();
            };
            list.append(row);
        }
        if (!list.childElementCount) list.textContent = "No match. Try Auto or Dimensions only.";
    }
    dialog.append(search, list);
    dialog.onclose = () => dialog.remove();
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
    dialog.onkeydown = e => {
        e.stopPropagation();
        if (e.key === "Enter" && e.target === search) list.firstElementChild?.click();
    };
    search.oninput = render;
    document.body.append(dialog);
    render();
    dialog.showModal();
    search.focus();
}

function modelSource(node) {
    const seen = new Set();
    let input = node.inputs.findIndex(i => i.name === "model");
    while (input >= 0 && !seen.has(node)) {
        seen.add(node);
        node = node.getInputNode(input);
        if (!node) return null;
        const widget = node.widgets?.find(w => w.name === "unet_name" || w.name === "ckpt_name");
        if (widget) {
            if (node.inputs?.some(i => i.name === widget.name && i.link != null)) return null;
            const folder = widget.name === "ckpt_name" ? "checkpoints" : "diffusion_models";
            return {folder, filename: widget.value};
        }
        // A switch or merge can depend on values only available at execution time.
        const inputs = node.inputs ?? [];
        input = inputs.findIndex(i => i.type === "MODEL" && i.link != null);
        if (input < 0 && inputs.length === 1) input = 0;
        if (inputs.some((i, n) => n !== input && i.type === "MODEL" && i.link != null)) return null;
    }
    return null;
}

function refreshProfile(node, schema) {
    const source = modelSource(node);
    const {folder, filename} = source ?? {};
    if (node.armSource && node.armSource.folder === folder && node.armSource.filename === filename) return;
    const state = node.armSource = {folder, filename};
    node.armResult = null;
    state.pending = typeof filename === "string" && /\.safetensors$/i.test(filename);
    if (state.pending) {
        const query = new URLSearchParams({folder, filename});
        api.fetchApi("/3r3bos/model_preview?" + query)
            .then(response => response.ok ? response.json() : null)
            .catch(() => null)
            .then(data => {
                if (node.armSource !== state) return;
                state.pending = false;
                state.profile = data?.profile;
                updateControls(node, schema);
                node.setDirtyCanvas(true);
            });
    }
    queueMicrotask(() => {
        if (node.armSource === state) updateControls(node, schema);
    });
}

function currentFamily(node, schema, arch) {
    if (arch === schema.auto) return node.armResult?.name ?? node.armSource?.profile ?? schema.auto;
    return schema.legacy[arch] ?? arch;
}

function updateControls(node, schema) {
    const v = values(node);
    const mode = v.use_custom_ratio ? "Custom" : v.size_mode;
    const family = currentFamily(node, schema, v.model_arch);
    const video = family === schema.auto || schema.profiles[family]?.temporal > 0;
    const custom = mode === "Custom" || mode === "Custom ratio";
    const visible = {
        flip_source: ["Image ratio", "Match image", "Closest preset"].includes(mode),
        custom_width: custom, custom_height: custom, size_mode: !v.use_custom_ratio,
        performance_mode: mode === "Preset" || mode === "Closest preset", aspect_ratio: !custom && !["Match image", "Image ratio", "Closest preset"].includes(mode),
        megapixels: ["Image ratio", "Custom ratio", "Megapixels"].includes(mode),
        edge: mode === "Long side" || mode === "Short side", batch_size: v.use_batch,
        frames: video && !v.seconds, fps: video && family !== "MiniMax H3", seconds: video,
        segment_frames: video, make_latent: family === schema.auto || !!schema.profiles[family]?.channels,
    };
    const oldHeight = node.computeSize()[1];
    for (const w of node.widgets) {
        if (Object.hasOwn(visible, w.name)) w.hidden = !visible[w.name];
    }
    const height = node.computeSize()[1];
    if (oldHeight !== height) node.setSize([node.size[0], Math.max(height, node.size[1] + height - oldHeight)]);
}

function drawPanel(ctx, node, width, top, schema, ratios) {
    const v = values(node);
    if (!node.armChanging && node.properties.armLock && !node.armRatio) node.armRatio = v.custom_width / v.custom_height;
    const mode = v.use_custom_ratio ? "Custom" : v.size_mode;
    const source = ["Match image", "Image ratio", "Closest preset"].includes(mode);
    const auto = v.model_arch === schema.auto;
    if (auto) refreshProfile(node, schema);
    else node.armSource = null;
    const runtime = source || node.inputs.some(i =>
        i.link != null && i.name !== "model" && i.name !== "image");
    const last = node.armResult;
    const family = currentFamily(node, schema, v.model_arch);
    const p = Object.hasOwn(schema.profiles, family) ? schema.profiles[family] : null;
    const ratio = ratios.includes(v.aspect_ratio) ? v.aspect_ratio : "16:9 (Cinematic)";
    const [w, h] = runtime ? [last?.w, last?.h] : p ? dimensions(p, v, ratio, mode) : [];
    const hits = node.armHits = [];
    const inner = width - 20;
    ctx.save();
    ctx.textBaseline = "middle";
    function box(x, y, a, b, fill, stroke) {
        ctx.beginPath();
        ctx.roundRect(x, y, a, b, 5);
        ctx.fillStyle = fill;
        ctx.fill();
        if (stroke) {
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1;
            ctx.stroke();
        }
    }
    function text(str, x, y, color, size, max, align = "left") {
        ctx.textAlign = align;
        ctx.fillStyle = color;
        ctx.font = "bold " + size + "px Arial";
        ctx.fillText(str, x, y, max);
    }
    function button(label, x, y, a, b, action, active = false) {
        const hover = hits.length === node.armHover;
        hits.push({x, y, a, b, action});
        box(x, y, a, b, active ? "#103a49" : hover ? "#343946" : "#242730", active || hover ? cyan : "#343946");
        text(label, x + a / 2, y + b / 2, active ? cyan : white, 11, a - 10, "center");
    }
    box(10, top, inner, 83, "#111419");
    text("3R3BOS    /    " + (runtime ? "LAST RUN" : "FIND MODEL"), 22, top + 14, cyan, 10, inner * .5);
    text(family ?? "Auto", width - 22, top + 14, muted, 11, inner * .46, "right");
    if (w && h && p) {
        text(w + " × " + h, 22, top + 39, white, 22, inner * .52);
        const mp = w * h / 1e6;
        text(mp.toFixed(3) + " MP   ·   " + (mp / p.mp[1]).toFixed(2) + "× pixels", width - 22, top + 39, cyan, 12, inner * .45, "right");
        const stride = p.temporal;
        const fps = runtime ? last.fps : family === "MiniMax H3" ? 24 : v.fps;
        const start = family === "MiniMax H3" ? 5 : 1;
        const wanted = v.seconds ? Math.ceil(v.seconds * fps) : v.frames;
        const count = stride <= 0 ? 1 : runtime ? last.frames : start + Math.max(0, Math.ceil((wanted - start) / stride)) * stride;
        const timing = stride > 0 ? "   ·   " + count + (count === 1 ? " frame   ·   " : " frames   ·   ") + (count / fps).toFixed(2) + " s" : "";
        const latent = runtime ? last.allocated : p.channels && v.make_latent;
        const detail = latent ? p.channels + "ch   ·   " + w / p.factor + " × " + h / p.factor + " latent" : "Dimensions only";
        text(detail + timing, 22, top + 65, latent ? muted : "#ffb547", 11, inner - 24);
    } else {
        let hint = "Run the workflow to read the connected input";
        if (auto && !p) {
            hint = node.armSource.pending ? "Reading model header…" : "Run the workflow to identify this model";
            if (!node.inputs.some(i => i.name === "model" && i.link != null)) hint = "Connect a MODEL to detect its family";
        }
        text(hint, 22, top + 48, muted, 14, inner - 24);
    }

    const bar = top + 89, bw = (inner - 15) / 4;
    const custom = mode === "Custom" || mode === "Custom ratio";
    const change = (key, value) => setValue(node, key, value);
    const select = label => {
        change("use_custom_ratio", false);
        if (source || mode === "Custom" || mode === "Custom ratio") change("size_mode", "Preset");
        change("aspect_ratio", label);
    };
    button("Flip ⇄", 10, bar, bw, 25, () => {
        if (source) change("flip_source", !v.flip_source);
        else if (custom) {
            change("custom_width", v.custom_height);
            change("custom_height", v.custom_width);
        } else select(ratios.find(r => token(r) === token(ratio).split(":").reverse().join(":")) ?? ratio);
    });
    button(custom ? "Lock ratio" : "Custom", 15 + bw, bar, bw, 25, () => {
        if (!custom) {
            if (w && h) {
                change("custom_width", w);
                change("custom_height", h);
                change("custom_scale_factor", 1);
            }
            change("use_custom_ratio", true);
            return;
        }
        node.properties.armLock = !node.properties.armLock;
    }, custom && node.properties.armLock);
    button("★ Save", 20 + 2 * bw, bar, bw, 25, () => {
        const keys = ["model_arch", "performance_mode", "aspect_ratio", "custom_width", "custom_height",
            "use_custom_ratio", "custom_scale_factor", "size_mode", "megapixels", "edge", "multiple", "flip_source"];
        const item = Object.fromEntries(keys.map(key => [key, v[key]]));
        const saved = node.properties.armFavorites ?? [];
        node.properties.armFavorites = [item, ...saved.filter(x => JSON.stringify(x) !== JSON.stringify(item))].slice(0, 5);
    });
    button(node.properties.armCompact ? "Expand" : "Compact", 25 + 3 * bw, bar, bw, 25, () => {
        node.properties.armCompact = !node.properties.armCompact;
        node.setSize([node.size[0], node.computeSize()[1]]);
    });
    const favorites = node.properties.armFavorites ?? [];
    if (!favorites.length) text("★ Save up to 5 setups in this workflow", 14, bar + 43, muted, 10, inner);
    favorites.forEach((item, i) => {
        const fw = inner / favorites.length;
        const label = item.use_custom_ratio ? item.custom_width + "×" + item.custom_height : token(item.aspect_ratio);
        button((i + 1) + " · " + label, 10 + i * fw, bar + 31, fw - 3, 23, e => {
            if (e.shiftKey) node.properties.armFavorites = favorites.filter((_, j) => i !== j);
            else for (const key of Object.keys(item)) change(key, item[key]);
        });
    });
    if (!node.properties.armCompact) {
        const cols = 4, cw = inner / cols;
        ratios.forEach((label, index) => {
            const x = 10 + (index % cols) * cw, y = bar + 61 + Math.floor(index / cols) * 43;
            const active = !custom && !source && ratio === label;
            const hover = hits.length === node.armHover;
            hits.push({x, y, a: cw - 4, b: 39, action: () => select(label)});
            box(x, y, cw - 4, 39, active ? "#103a49" : hover ? "#343946" : "#242730", active || hover ? cyan : "#343946");
            const [a, b] = token(label).split(":").map(Number);
            const scale = 20 / Math.max(a, b);
            ctx.strokeStyle = active ? cyan : muted;
            ctx.strokeRect(x + 16 - a * scale / 2, y + 19 - b * scale / 2, a * scale, b * scale);
            text(token(label), x + 31, y + 12, active ? cyan : white, 11, cw - 39);
            const dims = p ? dimensions(p, v, label, source || custom ? "Preset" : mode).join("×") : "Auto";
            text(dims, x + 31, y + 27, muted, 10, cw - 39);
        });
        button("Reset", 10 + 3 * cw, bar + 233, cw - 4, 39, () => {
            change("custom_scale_factor", 1);
            change("multiple", "0");
            change("size_mode", "Preset");
            change("performance_mode", "Middle Quality");
            select("16:9 (Cinematic)");
        });
    }
    hits.push({x: 10, y: top, a: inner, b: 28, action: () => chooseModel(node, schema)});
    ctx.restore();
}

app.registerExtension({
    name: "3R3BOS.AspectRatioMaster",
    beforeRegisterNodeDef(type, data) {
        if (data.name !== "Aspect Ratio Master (3R3BOS)") return;
        const required = data.input.required;
        const schema = required.model_arch[1];
        const ratios = required.aspect_ratio[0];
        const proto = type.prototype;
        const {onNodeCreated, onConfigure, onExecuted, onMouseMove, onMouseLeave, getExtraMenuOptions} = proto;
        proto.getExtraMenuOptions = function (canvas, options) {
            const result = getExtraMenuOptions?.apply(this, arguments);
            const saved = this.properties.armHardware ?? {};
            const entries = [];
            for (const gb of [8, 10, 12, 16, 24, 32]) {
                const settings = saved[gb];
                if (settings) entries.push({
                    content: "Load " + gb + " GB · " + settings.model_arch,
                    callback: () => {
                        this.armChanging = true;
                        for (const widget of this.widgets) {
                            if (Object.hasOwn(settings, widget.name)) setValue(this, widget.name, settings[widget.name]);
                        }
                        this.armChanging = false;
                        this.armRatio = null;
                        updateControls(this, schema);
                        this.graph?.change();
                    },
                });
                entries.push({
                    content: (settings ? "Replace " : "Save current for ") + gb + " GB",
                    callback: () => {
                        const settings = values(this);
                        delete settings["3r3bos_resolution"];
                        this.properties.armHardware = {...saved, [gb]: settings};
                        this.graph?.change();
                    },
                });
            }
            options.unshift({content: "3R3BOS · My GPU presets", submenu: {options: entries}});
            return result;
        };
        proto.onNodeCreated = function (...args) {
            onNodeCreated?.apply(this, args);
            this.color = "#242730";
            this.bgcolor = "#1b1e24";
            const find = name => this.widgets.find(w => w.name === name);
            const arch = find("model_arch");
            arch.options.values = required.model_arch[0].filter(name => !Object.hasOwn(schema.legacy, name));
            for (const widget of this.widgets) {
                const callback = widget.callback;
                widget.callback = (value, ...rest) => {
                    callback?.call(widget, value, ...rest);
                    if (!this.armChanging && this.properties.armLock && this.armRatio) {
                        const other = widget.name === "custom_width" ? "custom_height"
                            : widget.name === "custom_height" ? "custom_width" : null;
                        if (other) {
                            this.armChanging = true;
                            const n = value * (other === "custom_height" ? 1 / this.armRatio : this.armRatio);
                            setValue(this, other, Math.min(16384, Math.max(1, Math.round(n))));
                            this.armChanging = false;
                        }
                    }
                    this.armResult = null;
                    if (!this.armChanging) updateControls(this, schema);
                    this.setDirtyCanvas(true);
                };
            }
            this.addCustomWidget({
                name: "3r3bos_resolution", type: "3r3bos_resolution", options: {serialize: false},
                mouse: (event, pos) => {
                    if (event.type !== "pointerdown" && event.type !== "mousedown") return false;
                    const index = hit(this, pos);
                    if (index < 0 || event.button !== 0 || this.flags.collapsed) return false;
                    this.armChanging = true;
                    this.armHits[index].action(event);
                    this.armChanging = false;
                    this.armRatio = null;
                    updateControls(this, schema);
                    this.graph?.change();
                    this.setDirtyCanvas(true);
                    return true;
                },
                computeSize: () => [420, this.properties.armCompact ? 150 : 368],
                draw: (ctx, node, width, y) => drawPanel(ctx, node, width, y, schema, ratios),
            });
            updateControls(this, schema);
            this.setSize([440, this.computeSize()[1]]);
        };
        proto.onConfigure = function (...args) {
            onConfigure?.apply(this, args);
            const arch = this.widgets.find(w => w.name === "model_arch");
            if (arch && Object.hasOwn(schema.legacy, arch.value)) arch.value = schema.legacy[arch.value];
            updateControls(this, schema);
            this.setSize([Math.max(420, this.size[0]), Math.max(this.size[1], this.computeSize()[1])]);
        };
        proto.onExecuted = function (message) {
            onExecuted?.apply(this, arguments);
            this.armResult = message.resolution?.[0];
            updateControls(this, schema);
            this.setDirtyCanvas(true);
        };
        const hit = (node, [x, y]) => node.armHits?.findIndex(b => x >= b.x && x <= b.x + b.a && y >= b.y && y <= b.y + b.b) ?? -1;
        proto.onMouseMove = function (event, pos) {
            const index = hit(this, pos);
            if (index !== this.armHover) {
                this.armHover = index;
                this.setDirtyCanvas(true);
            }
            return onMouseMove?.apply(this, arguments);
        };
        proto.onMouseLeave = function () {
            this.armHover = -1;
            this.setDirtyCanvas(true);
            return onMouseLeave?.apply(this, arguments);
        };
    }
});

