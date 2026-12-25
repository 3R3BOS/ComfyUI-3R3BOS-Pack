// Developed by 3R3BOS
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const css = `
:host{display:block;height:100%;width:100%;font:13px "Segoe UI",sans-serif;color:#f0f4fa;--line:#343946;--cyan:#48dbfb;--ink:#111419}
*{box-sizing:border-box;min-width:0}
main,dialog{color:inherit;background:#1b1e24;border-radius:10px;border:1px solid var(--line);padding:10px;outline:none}
main{height:100%;display:flex;flex-direction:column;gap:8px;overflow:auto}
header,footer,.bar{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
strong{font-size:11px;letter-spacing:1.2px;color:var(--cyan)}
small,label{color:#b3c0d1;font-size:12px}
label{display:flex;align-items:center;gap:4px}
button,input{font:inherit;color:inherit;background:#242730;padding:5px 9px;border:1px solid var(--line);border-radius:6px}
button{cursor:pointer;white-space:nowrap}
button:hover:enabled,:focus-visible{outline:1px solid var(--cyan)}
button:disabled{opacity:.4;cursor:default}
.primary,.active{color:var(--cyan);background:#103a49;border-color:#00b4d8}
.danger,#error{color:#ff899b}
input{accent-color:#00b4d8}
input[type=number]{width:60px}
input[type=range]{cursor:pointer;padding:0}
.grow{flex:1}
#size{width:88px}
#gallery{display:flex;flex:1;min-height:330px;flex-direction:column;gap:8px}
#grid{flex:1;min-height:132px;display:grid;gap:7px;padding:3px;align-content:start;align-items:start;grid-auto-rows:max-content;overflow:auto;grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--tile,140px)),1fr))}
.tile{width:100%;position:relative;overflow:hidden;padding:0;background:var(--ink);aspect-ratio:var(--ratio,1.5);border:2px solid var(--line)}
.tile img{width:100%;height:100%;display:block;object-fit:contain;pointer-events:none}
.tile span,.badge{position:absolute;bottom:5px;left:5px;background:#111419df;padding:2px 6px;border-radius:4px;font:12px Consolas,monospace}
.tile.current{outline:1px solid #a2afc2}
.tile.chosen{border-color:var(--cyan)}
.chosen span{color:#111419;background:var(--cyan)}
.tile.pin:after{content:"A";position:absolute;top:4px;right:4px;padding:2px 6px;background:#ffcd6a;color:#111419;border-radius:4px}
#order{display:flex;align-items:center;gap:4px;overflow-x:auto;padding:3px;min-height:40px;background:#111419;border-radius:6px}
#order button{flex:none;cursor:grab}
#order button.over{outline:2px solid var(--cyan)}
#order small{white-space:nowrap;padding:5px}
#timeline{width:100%}
dialog{width:98vw;height:97vh;max-width:100vw;max-height:100vh;padding:14px}
dialog[open]{display:flex;flex-direction:column;gap:10px}
dialog::backdrop{background:#06090efa}
#viewer{display:flex;flex:1;min-height:0;gap:8px;touch-action:none;cursor:grab;user-select:none}
.pane{position:relative;flex:1;overflow:hidden;background:#0d1015;border-radius:6px}
.pane img{display:block;width:100%;height:100%;object-fit:contain;pointer-events:none}
#message{line-height:1.5}
[hidden],#error:empty{display:none!important}
`;

function gallery(node) {
    const host = document.createElement("div");
    const root = host.attachShadow({mode:"open"});
    root.innerHTML = `<style>${css}</style>
    <main tabindex="0">
      <header><strong>3R3BOS / BATCH GALLERY</strong><small class="grow" id="info"></small><small id="count"></small></header>
      <small id="message"></small>
      <div id="gallery" hidden>
        <div class="bar"><button id="all">All</button><button id="none">None</button><button id="invert">Invert</button>
          <button id="from">In</button><button id="to">Out</button><button id="range">Select range</button>
          <span class="grow"></span><label>Size<input id="size" type="range" min="78" max="280" step="2"></label></div>
        <div id="grid"></div>
        <div id="order"></div>
        <div id="controls">
          <div class="bar"><button id="play">Play</button><button id="prev" title="Previous frame">‹</button>
            <input class="grow" id="timeline" type="range" min="0" step="1"><button id="next" title="Next frame">›</button>
            <small id="frame"></small><label>FPS<input id="fps" type="number" min="1" max="120" step="1"></label></div>
          <footer><button id="pin">Pin A</button><button id="compare">A/B</button><button id="open">Full screen</button>
            <button id="pick">Select</button><small class="grow" id="time"></small>
            <button class="danger" id="cancel">Cancel</button><button class="primary" id="confirm">Confirm</button></footer>
          <small id="error"></small>
        </div>
      </div>
    </main>
    <dialog><header><strong>3R3BOS / FRAME INSPECTOR</strong><small id="detail" class="grow"></small>
      <small>Wheel to zoom · Drag to pan · Space to play</small><button id="reset">Fit</button><button id="close">Back to grid</button></header>
      <div id="viewer"><div id="left" class="pane"><img><span class="badge"></span></div>
        <div id="right" class="pane"><img><span class="badge"></span></div></div>
    </dialog>`;
    const $ = id => root.getElementById(id);
    const main = root.querySelector("main"), dialog = root.querySelector("dialog");
    for (const event of ["mousedown","pointerdown","keydown","keyup","wheel","dragstart","drop"]) {
        root.addEventListener(event, e => e.stopPropagation());
    }
    let batch, current = 0, anchor = 0, pin = null, start, end, ordered = [], tiles = [];
    let drag = null, moving = null, zoom = 1, x = 0, y = 0, timer, sending = false;
    let savedSize, customOrder = false, compare = false, submitted = "";
    const mode = node.widgets.find(w => w.name === "mode");
    const widget = node.addDOMWidget("batch_gallery", "custom_html", host, {serialize:false, hideOnZoom:false});
    widget.computeSize = width => [width, batch ? 470 : 74];

    function configure() {
        const v = mode.value;
        const range = v === "Range" || v === "Every N";
        const visible = {start:range,end:range,n:v === "Every N" || v === "Random N",seed:v === "Random N"};
        for (const w of node.widgets) if (Object.hasOwn(visible,w.name)) w.hidden = !visible[w.name];
        $("size").value = node.properties.batchTile ?? 140;
        $("fps").value = node.properties.batchFps ?? 24;
        $("grid").style.setProperty("--tile", $("size").value + "px");
        if (!batch) {
            $("message").textContent = ["Manual","Single","Multiple"].includes(v)
                ? "Run to select frames. Double-click to inspect · Shift for a range · Ctrl to toggle."
                : "Automatic selection · frame numbers start at 1 · output indices start at 0.";
            node.setSize([Math.max(node.size[0], 520), node.computeSize()[1]]);
        }
        node.setDirtyCanvas(true);
    }
    const oldMode = mode.callback;
    mode.callback = function (...args) { oldMode?.apply(this, args); configure(); };
    $("size").oninput = () => {
        node.properties.batchTile = Number($("size").value);
        $("grid").style.setProperty("--tile", $("size").value + "px");
    };
    const fps = () => Math.max(1, Math.min(120, Number($("fps").value) || 24));
    const url = (i, full=false) => api.apiURL("/3r3bos/batch_preview/" + batch.session + "/" + i + (full ? "?full=1" : ""));
    const post = (action, session, selection) => api.fetchApi("/3r3bos/batch_selection", {
        method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({session,action,selection}),
    });
    async function submit(action) {
        if (!batch || sending || (action === "confirm" && !ordered.length)) return;
        const token = batch.session;
        submitted = action === "cancel" ? "Cancelled." : "Sent " + ordered.length + " of " + batch.count + " frames.";
        sending = true;
        $("confirm").disabled = $("cancel").disabled = true;
        try {
            const response = await post(action,token,ordered);
            if (!response.ok && response.status !== 409) throw Error(await response.text());
            if (batch?.session === token) finish(token, response.status === 409 ? "Session ended." : submitted);
        } catch (error) {
            if (batch?.session !== token) return;
            sending = false;
            submitted = "";
            $("error").textContent = error.message;
            $("cancel").disabled = false;
            update();
        }
    }
    function update() {
        const chosen = new Set(ordered);
        for (const [i,tile] of tiles.entries()) {
            tile.classList.toggle("chosen",chosen.has(i));
            tile.classList.toggle("pin",i === pin);
        }
        $("count").textContent = ordered.length + " / " + batch.count + " selected";
        $("confirm").disabled = !ordered.length || sending;
        $("compare").disabled = pin === null && ordered.length < 2;
        $("pin").textContent = pin === null ? "Pin A" : "A · " + (pin + 1);
        $("range").disabled = start === null || end === null;
        $("from").textContent = start === null ? "In" : "In " + (start + 1);
        $("to").textContent = end === null ? "Out" : "Out " + (end + 1);
        $("order").replaceChildren();
        if (!ordered.length) {
            const help = document.createElement("small");
            help.textContent = "Click to select · Double-click to inspect · Drag selected numbers to reorder";
            $("order").append(help);
        }
        ordered.forEach((i, pos) => {
            const chip = document.createElement("button");
            chip.textContent = "#" + (i + 1);
            chip.title = "Position " + (pos + 1) + " · drag to reorder";
            chip.draggable = true;
            chip.onclick = () => seek(i);
            chip.ondragstart = e => {
                drag = pos;
                e.dataTransfer.setData("text/plain",String(i));
                e.dataTransfer.effectAllowed = "move";
            };
            chip.ondragover = e => {
                if (drag === null) return;
                e.preventDefault();
                chip.classList.add("over");
            };
            chip.ondragleave = () => chip.classList.remove("over");
            chip.ondragend = () => { drag = null; };
            chip.ondrop = e => {
                e.preventDefault();
                if (drag === null) return;
                ordered.splice(pos, 0, ordered.splice(drag,1)[0]);
                drag = null;
                customOrder = true;
                update();
            };
            $("order").append(chip);
        });
        cursor();
    }
    function cursor() {
        $("timeline").value = current;
        $("frame").textContent = (current + 1) + " / " + batch.count;
        $("time").textContent = (current / fps()).toFixed(2) + " s";
        $("pick").textContent = ordered.includes(current) ? "Remove" : "Select";
        $("detail").textContent = ordered.length + " selected · " + batch.width + " × " + batch.height;
    }
    function toggle(i, e={}) {
        if (batch.mode === "Single") ordered = ordered[0] === i ? [] : [i];
        else if (e.shiftKey) {
            const a = Math.min(anchor,i), b = Math.max(anchor,i);
            const selection = new Set(e.ctrlKey || e.metaKey ? ordered : []);
            for (let j=a;j<=b;j++) selection.add(j);
            ordered = [...selection];
        } else if (ordered.includes(i)) ordered.splice(ordered.indexOf(i),1);
        else ordered.push(i);
        if (!e.shiftKey) anchor = i;
        if (batch.mode === "Manual" && !customOrder) ordered.sort((a,b) => a-b);
        update();
    }
    function seek(i, scroll=true) {
        tiles[current].classList.remove("current");
        current = Math.max(0, Math.min(i,batch.count-1));
        tiles[current].classList.add("current");
        if (scroll && !dialog.open) tiles[current].scrollIntoView({block:"nearest"});
        cursor();
        if (dialog.open) inspect();
    }
    function stop() {
        clearInterval(timer);
        timer = null;
        $("play").textContent = "Play";
    }
    function play() {
        if (timer) {
            stop();
            if (dialog.open) inspect();
            return;
        }
        if (!dialog.open) open(false, false);
        $("play").textContent = "Pause";
        timer = setInterval(() => seek((current + 1) % batch.count, false),1000 / fps());
    }
    $("fps").onchange = () => {
        node.properties.batchFps = fps();
        $("fps").value = fps();
        if (timer) { stop(); play(); }
        cursor();
    };
    $("play").onclick = play;
    $("timeline").oninput = () => { stop(); seek(Number($("timeline").value)); };
    $("prev").onclick = () => { stop(); seek(current - 1); };
    $("next").onclick = () => { stop(); seek(current + 1); };
    $("all").onclick = () => { ordered = tiles.map((_,i) => i); customOrder = false; update(); };
    $("none").onclick = () => { ordered = []; customOrder = false; update(); };
    $("invert").onclick = () => {
        const chosen = new Set(ordered);
        ordered = tiles.map((_,i) => i).filter(i => !chosen.has(i));
        customOrder = false;
        update();
    };
    $("from").onclick = () => { start = current; update(); };
    $("to").onclick = () => { end = current; update(); };
    $("range").onclick = () => {
        const step = end >= start ? 1 : -1;
        ordered = Array.from({length:Math.abs(end-start)+1},(_,i) => start + step*i);
        customOrder = step < 0;
        update();
    };
    $("pick").onclick = () => toggle(current);
    $("confirm").onclick = () => submit("confirm");
    $("cancel").onclick = () => submit("cancel");

    let detailTimer;
    function inspect() {
        clearTimeout(detailTimer);
        $("left").hidden = !compare;
        if (compare) {
            const fixed = $("left").querySelector("img");
            if (fixed.dataset.index !== String(pin)) {
                fixed.dataset.index = pin;
                fixed.src = url(pin,true);
            }
            $("left").lastElementChild.textContent = "A · " + (pin + 1);
        }
        const img = $("right").querySelector("img");
        img.src = url(current);
        $("right").lastElementChild.textContent = (compare ? "B · " : "") + (current + 1);
        if (!timer) detailTimer = setTimeout(() => { img.src = url(current,true); },150);
    }
    function transform() {
        for (const img of $("viewer").querySelectorAll("img")) img.style.transform = "translate(" + x + "px," + y + "px) scale(" + zoom + ")";
    }
    function fit() {
        zoom = 1; x = y = 0;
        transform();
    }
    function open(split, render=true) {
        compare = split;
        if (split) {
            pin ??= ordered[0];
            if (current === pin) seek(ordered.find(i => i !== pin) ?? ((pin + 1) % batch.count));
            update();
        }
        if (!dialog.open) {
            dialog.append($("controls"));
            dialog.showModal();
            fit();
        }
        $("open").textContent = "Grid";
        $("compare").textContent = split ? "Solo" : "A/B";
        if (render) inspect();
    }
    function close() {
        stop();
        clearTimeout(detailTimer);
        if (dialog.open) dialog.close();
        $("gallery").append($("controls"));
        $("open").textContent = "Full screen";
        $("compare").textContent = "A/B";
        compare = false;
        moving = null;
        for (const img of $("viewer").querySelectorAll("img")) {
            img.removeAttribute("src");
            delete img.dataset.index;
        }
    }
    dialog.oncancel = e => { e.preventDefault(); close(); };
    $("close").onclick = close;
    $("open").onclick = () => dialog.open ? close() : open(false);
    $("compare").onclick = () => open(!compare);
    $("pin").onclick = () => {
        pin = pin === current ? null : current;
        if (pin === null) compare = false;
        update();
        if (dialog.open) open(compare);
    };
    $("reset").onclick = fit;
    const viewer = $("viewer");
    viewer.onwheel = e => {
        e.preventDefault();
        zoom = Math.min(16,Math.max(1,zoom * (e.deltaY > 0 ? 0.8 : 1.25)));
        if (zoom === 1) fit();
        else transform();
    };
    viewer.onpointerdown = e => {
        moving = [e.clientX-x,e.clientY-y];
        viewer.setPointerCapture(e.pointerId);
    };
    viewer.onpointermove = e => {
        if (!moving || zoom === 1) return;
        x = e.clientX-moving[0]; y = e.clientY-moving[1];
        transform();
    };
    viewer.onlostpointercapture = () => { moving = null; };
    viewer.ondblclick = fit;
    root.addEventListener("keydown", e => {
        if (!batch || e.target.type === "number") return;
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            stop();
            seek(current + (e.key === "ArrowRight" ? 1 : -1));
            if (e.shiftKey && batch.mode !== "Single") toggle(current,e);
        } else if (e.key === " ") {
            if (!e.repeat) play();
        } else if (e.key === "Enter") toggle(current,e);
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && batch.mode !== "Single") $("all").click();
        else if (e.key.toLowerCase() === "f") $("open").click();
        else return;
        e.preventDefault();
    });
    function finish(token, message) {
        if (!batch || batch.session !== token) return;
        close();
        batch = null;
        tiles = []; ordered = [];
        $("grid").replaceChildren();
        $("order").replaceChildren();
        $("gallery").hidden = true;
        $("message").hidden = false;
        $("message").textContent = submitted || message;
        submitted = "";
        $("count").textContent = $("info").textContent = "";
        node.setSize(savedSize);
        node.setDirtyCanvas(true);
    }
    function startBatch(data) {
        post("ping",data.session).then(r => {
            if (r.status === 409) finish(data.session,"Session ended.");
            if (r.ok && batch?.session === data.session && $("error").textContent.startsWith("Connection lost")) $("error").textContent = "";
        }).catch(() => {
            if (batch?.session === data.session) $("error").textContent = "Connection lost. Waiting for ComfyUI…";
        });
        if (batch?.session === data.session) return;
        if (batch) finish(batch.session, "Session ended.");
        batch = data;
        current = anchor = 0;
        pin = start = end = drag = null;
        customOrder = sending = false;
        $("cancel").disabled = false;
        $("error").textContent = "";
        $("info").textContent = data.mode + " · " + data.width + " × " + data.height;
        $("message").hidden = true;
        $("gallery").hidden = false;
        for (const key of ["all","invert","from","to","range"]) $(key).hidden = data.mode === "Single";
        $("timeline").max = data.count - 1;
        $("timeline").value = 0;
        const grid = $("grid");
        grid.style.setProperty("--ratio",Math.max(0.7,Math.min(2,data.width/data.height)));
        const fragment = document.createDocumentFragment();
        tiles = Array.from({length:data.count}, (_,i) => {
            const tile = document.createElement("button");
            tile.className = "tile";
            tile.title = "Frame " + (i+1) + " · double-click to inspect";
            const image = document.createElement("img");
            image.loading = "lazy";
            image.decoding = "async";
            image.src = url(i);
            image.alt = "Frame " + (i+1);
            const number = document.createElement("span");
            number.textContent = i+1;
            tile.append(image,number);
            tile.onclick = e => {
                if (e.detail > 1) return;
                seek(i,false);
                toggle(i,e);
            };
            tile.ondblclick = () => open(false);
            fragment.append(tile);
            return tile;
        });
        grid.replaceChildren(fragment);
        grid.scrollTop = 0;
        savedSize = [...node.size];
        node.setSize([Math.max(node.size[0],640),Math.max(node.size[1],node.computeSize()[1])]);
        seek(0,false);
        update();
        node.setDirtyCanvas(true);
    }
    configure();
    return {startBatch,finish,configure,dispose() {
        if (batch) {
            const token = batch.session;
            post("cancel",token).catch(() => {});
            finish(token,"Removed");
        }
    }};
}

app.registerExtension({
    name:"3R3BOS.BatchSelector",
    setup() {
        api.addEventListener("3r3bos-batch-start", ({detail}) => {
            app.graph.getNodeById(detail.id)?.batchGallery?.startBatch(detail);
        });
        api.addEventListener("3r3bos-batch-end", ({detail}) => {
            app.graph.getNodeById(detail.id)?.batchGallery?.finish(detail.session,"Selection ended.");
        });
    },
    beforeRegisterNodeDef(type,data) {
        if (data.name !== "Batch Selector (3R3BOS)") return;
        const proto = type.prototype;
        const {onNodeCreated,onConfigure,onRemoved} = proto;
        proto.onNodeCreated = function (...args) {
            onNodeCreated?.apply(this,args);
            this.color = "#242730";
            this.bgcolor = "#1b1e24";
            this.batchGallery = gallery(this);
        };
        proto.onConfigure = function (...args) {
            onConfigure?.apply(this,args);
            this.batchGallery?.configure();
        };
        proto.onRemoved = function (...args) {
            this.batchGallery?.dispose();
            return onRemoved?.apply(this,args);
        };
    }
});

