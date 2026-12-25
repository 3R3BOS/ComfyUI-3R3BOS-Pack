// Developed by 3R3BOS
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const style = `
:host{display:block;width:100%;height:100%;color:#f0f4fa;font:13px "Segoe UI",sans-serif;--cyan:#48dbfb;--line:#343946;--ink:#111419;--dim:#a2afc2}
*{box-sizing:border-box;min-width:0}
main,dialog{background:#1b1e24;color:inherit;padding:11px;border:1px solid var(--line);border-radius:12px}
main{height:100%;display:flex;flex-direction:column;gap:8px;overflow:auto;container-type:inline-size}
.row,header,footer{display:flex;gap:6px;align-items:center;flex-shrink:0}
header,footer{flex-wrap:wrap}
strong{font-size:11px;letter-spacing:1.3px;color:var(--cyan)}
small,label{font-size:11px;color:var(--dim)}
span,small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.grow,input[type=search]{flex:1}
button,input,select,textarea{color:inherit;background:#242730;border:1px solid var(--line);border-radius:6px;font:inherit;padding:6px 8px;outline-offset:1px}
button,select{cursor:pointer}
button{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
button:hover:not(:disabled),:focus-visible{outline:1px solid var(--cyan);color:white}
button:disabled{opacity:.38;cursor:default}
.on,.primary{color:var(--cyan);background:#103a49;border-color:#00b4d8}
.danger,#error{color:#ff899b}
#error:empty{display:none}
#error{white-space:normal}
input,textarea{background:var(--ink);user-select:text}
input[type=number]{width:87px}
input[type=color]{height:32px;width:54px;padding:3px}
textarea{width:100%;resize:vertical;line-height:1.45;min-height:65px}
#final{font:13px/1.5 Consolas,monospace;flex-shrink:0}
#final:read-only{color:#c8d4e4}
#cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));align-content:start;gap:6px;overflow:auto;flex:1 1 130px;min-height:62px;padding:2px}
.card{display:flex;align-items:center;gap:3px;padding:5px;background:#242730;border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:8px;min-height:55px}
.card.active{background:#113240;border-color:var(--cyan)}
.card button,.bare{border:none;background:transparent;padding:4px}
.card .pick{display:flex;align-items:center;gap:6px;text-align:left;flex:1}
.pick span{display:block}
.pick small{display:block;margin-top:3px}
img{width:42px;height:42px;border-radius:5px;object-fit:cover}
.star{color:#ffca68}
#selection{display:flex;gap:5px;flex-wrap:wrap;max-height:120px;overflow:auto;flex-shrink:0;padding:2px}
.chip{display:flex;align-items:center;gap:3px;border:1px solid var(--line);background:#242730;border-radius:6px;padding:3px 5px;cursor:grab}
.chip span{max-width:145px}
.chip button{padding:3px 5px}
.chip input{width:65px;padding:3px}
.chip.over{outline:1px solid var(--cyan)}
#tools{flex-wrap:wrap}
#tools select{max-width:150px}
#folders select{flex:1}
dialog{width:min(480px,90vw);max-height:88vh;overflow:auto;box-shadow:0 20px 80px #0009;padding:18px}
dialog::backdrop{background:#070b12aa}
form{display:flex;flex-direction:column;gap:10px}
label{display:grid;gap:4px}
form button{padding:8px 14px}
main.compact #cards{flex-basis:65px;grid-template-columns:repeat(auto-fill,minmax(142px,1fr))}
.compact img,.compact .pick small,.compact .brand{display:none}
.compact .card{min-height:32px;padding:2px}
.compact #selection{max-height:72px}
@container(max-width:530px){#folders{flex-wrap:wrap}#folders select{min-width:100px}#search{flex-basis:100px}}
`;

let library, revision, loading;
const changes = new EventTarget();
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("3r3bos-prompts") : null;
const path = "/3r3bos/prompts_db";
async function requestLibrary(data, expected) {
    const response = await api.fetchApi(path + (data ? "/save?v=2" : "?v=2"), data ? {
        method: "POST", headers: {"Content-Type": "application/json", "If-Match": expected}, body: JSON.stringify(data),
    } : {cache: "no-store"});
    if (!response.ok) {
        const reason = await response.text();
        if (response.status === 409) await reload();
        throw Error(reason || "Library unavailable");
    }
    const next = await response.json();
    if (!data && expected !== revision) return;
    library = next;
    revision = response.headers.get("ETag");
    changes.dispatchEvent(new Event("update"));
    if (data) channel?.postMessage(revision);
}
function reload() {
    loading ??= requestLibrary(null, revision).finally(() => { loading = null; });
    return loading;
}
if (channel) channel.onmessage = event => {
    if (event.data !== revision) reload().catch(error => changes.dispatchEvent(new CustomEvent("error", {detail:error})));
};

function element(tag, content, cls) {
    const el = document.createElement(tag);
    if (content != null) el.textContent = content;
    if (cls) el.className = cls;
    return el;
}
function button(text, title, action, cls) {
    const b = element("button", text, cls);
    b.type = "button";
    b.title = title;
    b.onclick = action;
    return b;
}
function options(select, entries, value) {
    select.replaceChildren(...entries.map(([key, label]) => new Option(label, key)));
    if (entries.some(([key]) => key === value)) select.value = value;
}
function color(value) {
    return /^#[\da-f]{6}$/i.test(value) ? value : "#00b4d8";
}
function validName(name) {
    if (!name || Object.hasOwn(Object.prototype,name) || name === "prototype" || name === "_meta") throw Error("Choose a different name.");
}
async function thumbnail(file) {
    const image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 160 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return canvas.toDataURL("image/webp", 0.8);
}

function mount(node) {
    const host = document.createElement("div");
    const root = host.attachShadow({mode:"open"});
    root.innerHTML = `<style>${style}</style>
    <main>
      <header><strong>3R3BOS <span class="brand"> / PROMPT STUDIO</span></strong><small class="grow" id="count">Loading…</small>
        <button id="import">Import</button><button id="export">Export</button><button id="refresh" title="Reload library">↻</button><button id="compact">Compact</button></header>
      <small id="error"></small>
      <div class="row"><input id="search" type="search" placeholder="Search all prompts, tags and LoRAs">
        <select id="filter"><option>Folder</option><option>All</option><option>Favorites</option><option>Recent</option><option>LoRA</option></select>
        <button class="primary" id="new">+ Prompt</button></div>
      <div id="folders" class="row"><select id="cat" title="Category"></select><button id="editCat" title="Edit category">✎</button><button id="addCat" title="Add category">+</button>
        <select id="sub" title="Subcategory"></select><button id="editSub" title="Edit subcategory">✎</button><button id="addSub" title="Add subcategory">+</button></div>
      <div id="cards"></div>
      <div id="tools" class="row"><strong id="total">SELECTED</strong><span class="grow"></span>
        <small>Seed</small><input id="seed" type="number" step="1" value="1">
        <button id="roll" title="Replace unlocked prompts in their own subcategories using this seed">Shuffle</button>
        <button id="next" title="Next seed and shuffle">+1</button>
        <button id="undo">Undo</button><button id="redo">Redo</button><button id="clear">Clear</button></div>
      <div id="selection"></div>
      <footer><select id="presets" class="grow"></select><button id="load">Load</button><button id="save">Save as</button><button id="delete" title="Delete composition">×</button>
        <button id="edit">Edit final</button><button id="copy">Copy</button></footer>
      <textarea id="final" readonly rows="3" placeholder="Select prompts above or edit the final text directly."></textarea>
      <small id="status"></small>
    </main><dialog></dialog>`;
    const $ = id => root.getElementById(id);
    const main = root.querySelector("main"), dialog = root.querySelector("dialog");
    for (const event of ["pointerdown", "mousedown", "keydown", "keyup", "wheel", "dragstart", "drop"]) {
        root.addEventListener(event, e => e.stopPropagation());
    }
    const selected = node.widgets.find(w => w.name === "selected_items");
    const override = node.widgets.find(w => w.name === "custom_text");
    for (const w of [selected, override]) {
        w.hidden = true;
        w.computeSize = () => [0, 0];
    }
    const widget = node.addDOMWidget("prompt_studio", "custom_html", host, {serialize:false, hideOnZoom:false});
    widget.computeSize = width => [width, node.properties.compact ? 414 : 530];
    let list = [], byId = new Map(), selection = [], editing = false, drag = null;
    const undo = [], redo = [];
    const error = e => { $("error").textContent = e?.message ?? String(e); };
    const recent = () => node.properties.recent ?? [];
    const libraryButtons = ["new","save","load","delete","export","import","editCat","editSub","addCat","addSub"];
    for (const id of libraryButtons) $(id).disabled = true;
    const snapshot = () => ({items:structuredClone(selection), text:override.value || "", seed:Number($("seed").value)});
    const mark = () => {
        node.graph?.change();
        node.setDirtyCanvas(true);
    };
    function commit() {
        selected.value = JSON.stringify(selection.map(item => item.weight === 1 && !item.locked ? item.id : item));
        node.properties.promptSeed = Number($("seed").value);
        mark();
        render();
    }
    function remember() {
        undo.push(snapshot());
        if (undo.length > 50) undo.shift();
        redo.length = 0;
    }
    function apply(saved) {
        selection = saved.items.map(i => ({id:i.id, weight:i.weight ?? 1, locked:!!i.locked}));
        override.value = saved.text;
        editing = !!saved.text.trim();
        $("seed").value = saved.seed ?? 1;
        commit();
    }
    function configure() {
        let raw;
        try { raw = JSON.parse(selected.value); } catch { raw = []; }
        selection = Array.isArray(raw) ? raw.map(i => typeof i === "string" ? {id:i, weight:1, locked:false} : i)
            .filter(i => i && typeof i.id === "string").map(i => ({id:i.id, weight:i.weight ?? 1, locked:!!i.locked})) : [];
        editing = !!override.value?.trim();
        $("seed").value = node.properties.promptSeed ?? 1;
        undo.length = redo.length = 0;
        main.classList.toggle("compact", !!node.properties.compact);
        $("compact").textContent = node.properties.compact ? "Expand" : "Compact";
        render();
    }
    function updateLibrary() {
        for (const id of libraryButtons) $(id).disabled = false;
        list = [];
        for (const [cat, groups] of Object.entries(library.categories)) {
            for (const [sub, items] of Object.entries(groups)) {
                if (sub === "_meta") continue;
                const accent = groups._meta?.subcolors?.[sub] || groups._meta?.color;
                for (const item of items) list.push({...item, cat, sub, accent:color(item.color || accent)});
            }
        }
        byId = new Map(list.map(i => [i.id, i]));
        $("error").textContent = "";
        render();
    }
    function rememberUse(ids) {
        node.properties.recent = [...new Set([...ids, ...recent()])].slice(0, 30);
    }
    function toggle(id) {
        remember();
        if (selection.some(i => i.id === id)) selection = selection.filter(i => i.id !== id);
        else {
            selection.push({id, weight:1, locked:false});
            rememberUse([id]);
        }
        commit();
    }
    function renderCards() {
        if (!library) return;
        const query = $("search").value.trim().toLowerCase();
        const filter = $("filter").value;
        const chosen = new Set(selection.map(i => i.id));
        let rows = filter === "Recent" ? recent().map(id => byId.get(id)).filter(Boolean) : list;
        rows = rows.filter(i => {
            if (filter === "Folder" && !query && (i.cat !== $("cat").value || i.sub !== $("sub").value)) return false;
            if ((filter === "Favorites" && !i.favorite) || (filter === "LoRA" && !i.lora)) return false;
            return !query || [i.name,i.prompt,i.cat,i.sub,i.lora].join(" ").toLowerCase().includes(query);
        });
        $("count").textContent = rows.length + " / " + list.length;
        const cards = $("cards");
        cards.replaceChildren();
        if (!rows.length) cards.append(element("small", list.length ? "No matches in this view." : "Start with + Prompt or import a JSON library."));
        for (const i of rows) {
            const card = element("div", null, "card" + (chosen.has(i.id) ? " active" : ""));
            card.style.setProperty("--accent", i.accent);
            const pick = button("", i.prompt, () => toggle(i.id), "pick");
            if (i.thumbnail) {
                const img = element("img");
                img.loading = "lazy";
                img.src = i.thumbnail;
                pick.append(img);
            }
            const label = element("span", i.name);
            label.append(element("small", i.lora ? "LoRA · " + i.lora : i.cat + " / " + i.sub));
            pick.append(label);
            card.append(pick, button(i.favorite ? "★" : "☆", "Favorite", () => {
                const next = structuredClone(library);
                next.categories[i.cat][i.sub].find(p => p.id === i.id).favorite = !i.favorite;
                requestLibrary(next, revision).catch(error);
            }, i.favorite ? "star" : ""), button("✎", "Edit prompt", () => editPrompt(i)));
            cards.append(card);
        }
    }
    function assembled() {
        const parts = [];
        for (const i of selection) {
            const item = byId.get(i.id);
            if (item) parts.push(i.weight === 1 ? item.prompt : "(" + item.prompt + ":" + i.weight + ")");
        }
        return parts.join(", ").replaceAll(", ,", ",");
    }
    function status() {
        const missing = selection.filter(i => !byId.has(i.id)).length;
        const manual = override.value?.trim();
        $("status").textContent = missing ? missing + " missing entries · ignored in output" :
            manual ? "Manual output · click Use selection to return to the selected prompts." :
            "Drag to reorder · change weights · lock prompts before shuffling.";
        $("status").className = missing || manual ? "star" : "";
        $("undo").disabled = !undo.length;
        $("redo").disabled = !redo.length;
    }
    function render() {
        if (!library) return;
        const cats = Object.keys(library.categories);
        const prev = $("cat").value;
        options($("cat"), cats.length ? cats.map(k => [k,k]) : [["","Category"]], prev);
        const groups = library.categories[$("cat").value];
        const subs = Object.keys(groups ?? {}).filter(k => k !== "_meta");
        options($("sub"), subs.length ? subs.map(k => [k,k]) : [["","Subcategory"]], $("sub").value);
        $("editCat").disabled = $("addSub").disabled = !groups;
        $("editSub").disabled = !subs.length;
        const names = Object.keys(library.presets);
        options($("presets"), names.length ? names.map(k => [k,k]) : [["","Compositions"]], $("presets").value);
        $("load").disabled = $("delete").disabled = !names.length;
        renderCards();
        $("total").textContent = "SELECTED · " + selection.length;
        const chips = $("selection");
        chips.replaceChildren();
        selection.forEach((entry,index) => {
            const item = byId.get(entry.id);
            const chip = element("div", null, "chip");
            chip.draggable = true;
            chip.ondragstart = e => {
                drag = index;
                e.dataTransfer.setData("text/plain", entry.id);
                e.dataTransfer.effectAllowed = "move";
            };
            chip.ondragover = e => { if (drag !== null) { e.preventDefault(); chip.classList.add("over"); } };
            chip.ondragleave = () => chip.classList.remove("over");
            chip.ondragend = () => { drag = null; };
            chip.ondrop = e => {
                e.preventDefault();
                chip.classList.remove("over");
                if (drag === null || drag === index) return;
                remember();
                selection.splice(index,0,selection.splice(drag,1)[0]);
                drag = null;
                commit();
            };
            const weight = element("input");
            weight.type = "number";
            weight.title = "Prompt weight";
            weight.step = "0.05";
            weight.value = entry.weight;
            weight.onchange = () => {
                remember();
                entry.weight = Number.isFinite(weight.valueAsNumber) ? weight.valueAsNumber : 1;
                commit();
            };
            const title = element("span", "⠿ " + (item?.name ?? "Missing"));
            title.style.color = item ? item.accent : "#ff899b";
            title.title = item?.prompt ?? entry.id;
            chip.append(title, weight, button(entry.locked ? "Locked" : "Lock", "Keep during shuffle", () => {
                remember(); entry.locked = !entry.locked; commit();
            }, entry.locked ? "on" : ""), button("×", "Remove", () => toggle(entry.id)));
            chips.append(chip);
        });
        $("final").readOnly = !editing;
        $("final").value = editing ? override.value : assembled();
        $("edit").textContent = editing ? "Use selection" : "Edit final";
        $("edit").className = editing ? "on" : "";
        status();
    }

    function editor(title) {
        const draft = structuredClone(library), base = revision;
        const form = element("form"), warning = element("div", "", "danger");
        form.append(element("strong", title));
        dialog.replaceChildren(form);
        function field(label, value = "", type = "text") {
            const wrap = element("label", label);
            const input = element(type === "textarea" ? "textarea" : "input");
            if (type !== "textarea") input.type = type;
            if (type !== "file") input.value = value;
            wrap.append(input);
            form.append(wrap);
            return input;
        }
        function show(save, remove, after) {
            const row = element("footer");
            const submit = element("button", "Save", "primary");
            const cancel = button("Cancel", "Cancel", () => dialog.close());
            async function run(action) {
                try {
                    for (const b of row.children) b.disabled = true;
                    await action();
                    await requestLibrary(draft, base);
                    dialog.close();
                    if (action === save) after?.();
                } catch (e) {
                    warning.textContent = e.message;
                } finally {
                    for (const b of row.children) b.disabled = false;
                }
            }
            if (remove) row.append(button("Delete", "Delete", () => {
                if (confirm("Delete this entry and all its contents?")) run(remove);
            }, "danger"));
            row.append(element("span","","grow"), cancel, submit);
            form.append(warning, row);
            form.onsubmit = e => { e.preventDefault(); run(save); };
            dialog.showModal();
        }
        return {draft, field, show, form};
    }
    function editFolder(sub, create) {
        const cat = $("cat").value;
        const old = create ? "" : $(sub ? "sub" : "cat").value;
        const {draft,field,show,form} = editor((create ? "NEW " : "EDIT ") + (sub ? "SUBCATEGORY" : "CATEGORY"));
        const parent = sub ? draft.categories[cat] : draft.categories;
        const name = field("Name", old);
        const meta = sub ? parent._meta : parent[old]?._meta;
        const accent = field("Accent", color(sub ? meta?.subcolors?.[old] || meta?.color : meta?.color), "color");
        let inherit;
        if (sub) {
            inherit = field("Inherit category color", "", "checkbox");
            inherit.checked = !meta?.subcolors?.[old];
            accent.oninput = () => { inherit.checked = false; };
        } else if (old) {
            form.append(element("small", "Subcategories with their own color keep it."));
        }
        show(() => {
            const key = name.value.trim();
            validName(key);
            if (old !== key && Object.hasOwn(parent,key)) throw Error("That name already exists.");
            if (old !== key) {
                parent[key] = old ? parent[old] : sub ? [] : {};
                if (old) delete parent[old];
            }
            if (sub) {
                parent._meta ??= {};
                const colors = parent._meta.subcolors ??= {};
                delete colors[old];
                if (!inherit.checked) colors[key] = accent.value;
            } else {
                parent[key]._meta ??= {};
                parent[key]._meta.color = accent.value;
            }
        }, old ? () => {
            delete parent[old];
            if (sub && parent._meta?.subcolors) delete parent._meta.subcolors[old];
        } : null, () => {
            $(sub ? "sub" : "cat").value = name.value.trim();
            focusFolder();
        });
    }
    function editPrompt(item) {
        const {draft, field, show, form} = editor(item ? "EDIT PROMPT" : "NEW PROMPT");
        const cat = field("Category", item?.cat || $("cat").value || "My prompts");
        const sub = field("Subcategory", item?.sub || $("sub").value || "General");
        const name = field("Title", item?.name);
        const text = field("Prompt or trigger words", item?.prompt, "textarea");
        text.rows = 4;
        const lora = field("LoRA file · optional, inserts trigger words only", item?.lora);
        const files = element("datalist");
        files.id = "localLoras";
        form.append(files);
        lora.setAttribute("list", files.id);
        lora.onfocus = async () => {
            if (files.children.length) return;
            try {
                const response = await api.fetchApi("/models/loras");
                if (!response.ok) throw Error();
                for (const file of await response.json()) files.append(new Option(file,file));
            } catch { lora.placeholder = "Enter the LoRA name manually"; }
        };
        const file = field("Thumbnail · stored locally at up to 160 px", "", "file");
        file.accept = "image/jpeg,image/webp,image/png";
        const removeImage = item?.thumbnail && field("Remove thumbnail", "", "checkbox");
        const old = item && draft.categories[item.cat][item.sub];
        const index = old?.findIndex(i => i.id === item.id);
        show(async () => {
            const c = cat.value.trim(), s = sub.value.trim();
            validName(c); validName(s);
            if (!name.value.trim() || !text.value.trim()) throw Error("Enter a title and prompt.");
            const img = file.files[0] ? await thumbnail(file.files[0]) : removeImage?.checked ? "" : item?.thumbnail;
            const groups = draft.categories[c] ??= {};
            const entries = groups[s] ??= [];
            const entry = item ? old[index] : {id:"p_" + crypto.getRandomValues(new Uint32Array(4)).join("_")};
            Object.assign(entry,{name:name.value.trim(), prompt:text.value.trim(), lora:lora.value.trim(), thumbnail:img || ""});
            if (entries !== old) {
                if (old) old.splice(index,1);
                entries.push(entry);
            }
        }, item ? () => old.splice(index,1) : null, () => {
            $("cat").value = cat.value.trim();
            focusFolder();
            $("sub").value = sub.value.trim();
            render();
        });
    }
    function focusFolder() {
        $("search").value = "";
        $("filter").value = "Folder";
        render();
    }
    $("cat").onchange = $("sub").onchange = focusFolder;
    $("filter").onchange = $("search").oninput = renderCards;
    $("new").onclick = () => editPrompt();
    $("addCat").onclick = () => editFolder(false,true);
    $("editCat").onclick = () => editFolder(false,false);
    $("addSub").onclick = () => editFolder(true,true);
    $("editSub").onclick = () => editFolder(true,false);
    $("save").onclick = () => {
        const {draft, field, show} = editor("SAVE COMPOSITION");
        const name = field("Name");
        show(() => {
            const key = name.value.trim();
            validName(key);
            if (Object.hasOwn(draft.presets,key) && !confirm("Replace this composition?")) throw Error("Choose another name.");
            draft.presets[key] = snapshot();
        }, null, () => { $("presets").value = name.value.trim(); });
    };
    $("load").onclick = () => {
        remember();
        const saved = library.presets[$("presets").value];
        rememberUse(saved.items.map(i => i.id));
        apply(saved);
    };
    $("delete").onclick = () => {
        if (!confirm("Delete this composition?")) return;
        const draft = structuredClone(library);
        delete draft.presets[$("presets").value];
        requestLibrary(draft, revision).catch(error);
    };
    $("undo").onclick = () => { if (undo.length) { redo.push(snapshot()); apply(undo.pop()); } };
    $("redo").onclick = () => { if (redo.length) { undo.push(snapshot()); apply(redo.pop()); } };
    $("clear").onclick = () => { remember(); selection = []; override.value = ""; editing = false; commit(); };
    $("seed").onchange = () => { node.properties.promptSeed = Number($("seed").value); mark(); };
    function shuffle(increment) {
        remember();
        let seed = (Number($("seed").value) + increment) >>> 0;
        $("seed").value = seed;
        const used = new Set(selection.filter(i => i.locked).map(i => i.id));
        const pick = pool => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return pool[Math.floor(seed / 4294967296)];
        };
        if (!selection.length) {
            const pool = list.filter(i => i.cat === $("cat").value && i.sub === $("sub").value);
            if (pool.length) selection.push({id:pick(pool).id,locked:false,weight:1});
        } else for (const entry of selection) {
            const current = byId.get(entry.id);
            if (entry.locked || !current) continue;
            const pool = list.filter(i => i.cat === current.cat && i.sub === current.sub && !used.has(i.id));
            if (pool.length) entry.id = pick(pool).id;
            used.add(entry.id);
        }
        rememberUse(selection.map(i => i.id));
        commit();
    }
    $("roll").onclick = () => shuffle(0);
    $("next").onclick = () => shuffle(1);
    $("edit").onclick = () => {
        remember();
        editing = !editing;
        override.value = editing ? assembled() : "";
        commit();
        if (editing) $("final").focus();
    };
    $("final").onfocus = () => {
        if (editing) $("final").dataset.before = override.value;
    };
    $("final").oninput = () => {
        if ($("final").dataset.before !== undefined) {
            remember();
            delete $("final").dataset.before;
        }
        override.value = $("final").value;
        mark(); status();
    };
    $("copy").onclick = async () => {
        try {
            await navigator.clipboard.writeText(override.value.trim() || assembled());
            $("status").textContent = "Copied";
        } catch { $("final").select(); }
    };
    $("compact").onclick = () => {
        const compact = node.properties.compact = !node.properties.compact;
        main.classList.toggle("compact",compact);
        $("compact").textContent = compact ? "Expand" : "Compact";
        node.setSize([compact ? 510 : 650, node.computeSize()[1]]);
        mark();
    };
    $("export").onclick = () => {
        const a = element("a");
        a.download = "3R3BOS-prompts.json";
        a.href = URL.createObjectURL(new Blob([JSON.stringify(library,null,2)],{type:"application/json"}));
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $("import").onclick = () => {
        const file = element("input");
        const base = revision;
        file.type = "file"; file.accept = ".json,application/json";
        file.onchange = async () => {
            try {
                const data = JSON.parse(await file.files[0].text());
                if (!data || Array.isArray(data) || typeof data !== "object") throw Error("Invalid JSON library.");
                if (confirm("Replace this installation’s library and presets? The previous version will be backed up.")) {
                    await requestLibrary(data, base);
                    focusFolder();
                }
            } catch (e) { error(e); }
        };
        file.click();
    };
    $("refresh").onclick = () => reload().catch(error);
    const notify = e => error(e.detail);
    changes.addEventListener("update",updateLibrary);
    changes.addEventListener("error",notify);
    if (library) updateLibrary();
    reload().catch(error);
    configure();
    return {configure, dispose() {
        changes.removeEventListener("update",updateLibrary);
        changes.removeEventListener("error",notify);
        if (dialog.open) dialog.close();
    }};
}

app.registerExtension({
    name:"3R3BOS.PromptSelector",
    beforeRegisterNodeDef(type,data) {
        if (data.name !== "Prompt Selector (3R3BOS)") return;
        const proto = type.prototype;
        const {onNodeCreated,onConfigure,onRemoved} = proto;
        proto.onNodeCreated = function (...args) {
            onNodeCreated?.apply(this,args);
            this.color = "#242730";
            this.bgcolor = "#1b1e24";
            this.studio = mount(this);
            this.setSize([650,this.computeSize()[1]]);
        };
        proto.onConfigure = function (...args) {
            onConfigure?.apply(this,args);
            this.studio?.configure();
        };
        proto.onRemoved = function (...args) {
            this.studio?.dispose();
            return onRemoved?.apply(this,args);
        };
    }
});

