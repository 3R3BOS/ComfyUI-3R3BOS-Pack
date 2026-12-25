// Developed by 3R3BOS
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const modes = ["Slider", "Split vertical", "Split horizontal", "Side by side", "Grid",
    "Overlay", "Difference", "Heatmap", "Blink", "Magnifier"];
const cyan = "#48dbfb", gold = "#ffbf69";
const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const css = `
:host{display:block;width:100%;height:100%;color:#f0f4fa;font:12px "Segoe UI",sans-serif;--cyan:#48dbfb;--line:#343946;--ink:#111419}
*{box-sizing:border-box;min-width:0}
main{display:flex;flex-direction:column;gap:7px;height:100%;background:#1b1e24;padding:10px;border:1px solid var(--line);border-radius:10px;overflow:auto;outline:none}
dialog{background:#111419;border:0;width:100vw;max-width:none;height:100vh;max-height:none;margin:0;padding:10px;color:inherit}
dialog::backdrop{background:#111419}
header,footer,.row,label{display:flex;align-items:center;gap:5px;flex-shrink:0}
header,footer{flex-wrap:wrap}
strong{color:var(--cyan);font-size:11px;letter-spacing:1.2px}
small{font-size:11px;color:#b7c2d0}
button,select,input{font:inherit;color:inherit;border:1px solid var(--line);background:#242730;border-radius:6px;padding:5px 8px}
button,select{cursor:pointer}
button:hover:enabled,:focus-visible{outline:1px solid var(--cyan)}
button:disabled{opacity:.4;cursor:default}
.on,#mode{background:#103a49;color:var(--cyan);border-color:#00b4d8}
.grow{flex:1}
#stage{position:relative;flex:1;min-height:170px;background:var(--ink);overflow:hidden;border-radius:7px}
#view,#grid{position:absolute;inset:0;height:100%;width:100%}
#view{touch-action:none;cursor:crosshair}
#grid{padding:5px;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(180px,100%),1fr));grid-auto-rows:max-content;gap:6px;align-content:start;overflow:auto}
#grid button{height:148px;display:flex;flex-direction:column;gap:5px;align-items:center}
#grid img{height:110px;width:100%;object-fit:contain}
#grid span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#empty{position:absolute;inset:0;display:grid;place-items:center;color:#a2afc2;text-align:center;pointer-events:none}
#strip{display:flex;gap:5px;overflow-x:auto;padding:2px;flex-shrink:0;max-height:72px}
#strip button{position:relative;padding:2px;flex:none;background:var(--ink)}
#strip img{display:block;width:66px;height:44px;object-fit:contain}
#strip span{position:absolute;bottom:2px;left:2px;font:11px Consolas,monospace;background:#111419e0;padding:2px 4px;border-radius:4px}
.a{color:var(--cyan);border-color:var(--cyan)}
.b{color:#ffbf69;border-color:#ffbf69}
#readout{font:11px/1.45 Consolas,monospace;white-space:pre-wrap}
#readout span{display:inline-block;min-width:46%}
#readout span:last-child{margin-left:5px}
#notice{color:#ffbf69}
#stats{color:var(--cyan);font:12px/1.5 Consolas,monospace}
#hist{height:56px;width:100%;background:var(--ink)}
input[type=range]{padding:0;accent-color:#00b4d8}
[hidden],#notice:empty,#stats:empty,#strip:empty{display:none!important}
`;

function imageURL(item, small=false) {
    return api.apiURL("/view?" + new URLSearchParams({
        filename:small && item.thumbnail || item.filename, subfolder:item.subfolder, type:item.type,
    }));
}

function size(item) {
    return item.width + "×" + item.height + " · " + (item.width * item.height / 1e6).toFixed(2) + " MP";
}

function canvas2d(width, height) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return c.getContext("2d", {willReadFrequently:true});
}

// MAE and PSNR use RGB. SSIM uses 8x8 blocks of Rec.709 luma.
async function measure(a, b, region, valid) {
    const w = a.naturalWidth, h = a.naturalHeight;
    const left = Math.floor(region.x*w), top = Math.floor(region.y*h);
    const width = Math.min(w-left, Math.ceil((region.x+region.w)*w)-left);
    const height = Math.min(h-top, Math.ceil((region.y+region.h)*h)-top);
    const stripe = 64;
    const ctx = canvas2d(width, stripe);
    const hist = [new Uint32Array(256),new Uint32Array(256)];
    let abs=0, squared=0, similarity=0, blocks=0;
    function read(img, y, rows) {
        ctx.fillStyle = "black";
        ctx.fillRect(0,0,width,rows);
        ctx.drawImage(img,-left,-top-y,w,h);
        return ctx.getImageData(0,0,width,rows).data;
    }
    let last = performance.now();
    for (let y=0;y<height;y+=stripe) {
        if (!valid()) return null;
        const rows = Math.min(stripe,height-y);
        const p = read(a,y,rows), q = read(b,y,rows);
        for (let by=0;by<rows;by+=8) for (let bx=0;bx<width;bx+=8) {
            let u=0,v=0,uu=0,vv=0,uv=0,n=0;
            for (let j=by;j<Math.min(by+8,rows);j++) for (let i=bx;i<Math.min(bx+8,width);i++) {
                const k=(j*width+i)*4;
                for (let c=0;c<3;c++) {
                    const d=p[k+c]-q[k+c];
                    abs+=Math.abs(d);
                    squared+=d*d;
                }
                const x=0.2126*p[k]+0.7152*p[k+1]+0.0722*p[k+2];
                const z=0.2126*q[k]+0.7152*q[k+1]+0.0722*q[k+2];
                hist[0][Math.round(x)]++;
                hist[1][Math.round(z)]++;
                u+=x; v+=z; uu+=x*x; vv+=z*z; uv+=x*z; n++;
            }
            u/=n; v/=n;
            const c1=6.5025, c2=58.5225;
            similarity+=((2*u*v+c1)*(2*(uv/n-u*v)+c2)) /
                ((u*u+v*v+c1)*(uu/n-u*u+vv/n-v*v+c2));
            blocks++;
        }
        if (performance.now()-last>12) {
            await new Promise(requestAnimationFrame);
            last=performance.now();
        }
    }
    const count = width*height*3;
    return {hist,width,height,mae:abs/count,ssim:similarity/blocks,
        psnr:squared ? 10*Math.log10(255*255*count/squared) : Infinity};
}

function histogram(canvas, hist) {
    const ctx=canvas.getContext("2d");
    ctx.clearRect(0,0,512,80);
    const peak=Math.log1p(Math.max(...hist[0],...hist[1]));
    hist.forEach((bins,i)=>{
        ctx.beginPath();
        bins.forEach((n,k)=>ctx.lineTo(k*2,79-77*Math.log1p(n)/peak));
        ctx.strokeStyle=i ? gold : cyan;
        ctx.lineWidth=1.6;
        ctx.stroke();
    });
}

function inspector(node) {
    const host=document.createElement("div");
    const root=host.attachShadow({mode:"open"});
    root.innerHTML=`<style>${css}</style>
    <main tabindex="0">
      <header><strong>3R3BOS / INSPECTOR</strong><select id="mode" class="grow" aria-label="Comparison mode"></select>
        <button id="blind" title="Randomize and hide source names">Blind test</button>
        <button id="export">Export PNG</button><button id="full" title="F">Full screen</button></header>
      <div class="row"><b class="a">A</b><select id="a" class="grow a"></select>
        <button id="nameA" title="Rename A">✎</button><button id="swap" title="Swap sources (X)">⇄</button>
        <b class="b">B</b><select id="b" class="grow b"></select><button id="nameB" title="Rename B">✎</button></div>
      <div id="stage"><canvas id="view"></canvas><div id="grid" hidden></div>
        <div id="empty">Connect images and run to compare.</div></div>
      <div id="readout"><span class="a" id="pixelA"></span><span class="b" id="pixelB"></span></div>
      <div class="row"><button id="prev" title="Previous B (left arrow)">‹</button><small id="parameter"></small>
        <input id="amount" class="grow" type="range" min="0" max="100" value="50" aria-label="Mode control">
        <small id="value"></small><button id="next" title="Next B (right arrow)">›</button>
        <button id="fit" title="Reset zoom and pan (double-click)">Fit · 1×</button></div>
      <footer><button id="lock" title="Keep A across executions">Lock A</button>
        <button id="snap" title="Keep a temporary copy of B in the source list">Snapshot B</button>
        <button id="clear" title="Forget snapshots">Clear snaps</button><span class="grow"></span>
        <button id="clip" title="Blue: luma ≤ 3. Red: luma ≥ 252.">Clipping</button>
        <button id="roi" title="Drag a region. Click again to clear.">ROI</button>
        <button id="metrics" class="on">Measure</button></footer>
      <small id="notice"></small><div id="stats"></div><canvas id="hist" width="512" height="80" hidden></canvas>
      <div id="strip"></div>
    </main><dialog></dialog>`;
    const $=id=>root.getElementById(id);
    const main=root.querySelector("main"), dialog=root.querySelector("dialog");
    const view=$("view"), ctx=view.getContext("2d",{willReadFrequently:true});
    const sample=canvas2d(1,1);
    for (const event of ["pointerdown","mousedown","wheel","keydown","keyup"]) root.addEventListener(event,e=>e.stopPropagation());
    const widget=node.addDOMWidget("image_inspector","custom_html",host,{serialize:false,hideOnZoom:false});
    for (const id of ["blind","nameA","nameB","swap","lock","snap","clear","metrics","export"]) $(id).disabled=true;
    widget.computeSize=width=>[width,575];
    let sources=[], entries=[], snapshots=[], ref=null, a=null, b=null, pair=null, shuffled=false;
    let mode="Split vertical", amount=.5, zoom=1, cx=.5, cy=.5, mouse={x:.5,y:.5};
    let region=null, selecting=false, drag=null, clipping=false, blink=false, timer, task=0, version=0;
    let frame=0, rects=[], dead=false, snapshotNumber=0;
    const cache=new Map();
    function load(item) {
        if (!cache.has(item)) {
            const img=new Image();
            img.src=imageURL(item);
            cache.set(item,img.decode().then(()=>img));
        }
        const result=cache.get(item);
        cache.delete(item);
        cache.set(item,result);
        if (cache.size>4) cache.delete(cache.keys().next().value);
        return result;
    }
    function label(item) {
        if (shuffled) return "Sample " + (entries.indexOf(item)+1);
        return item.alias || item.name;
    }
    function summary() {
        if (!a || !b) return;
        $("pixelA").textContent="A  "+size(a);
        $("pixelB").textContent="B  "+size(b);
    }
    function resetMetrics() {
        task++;
        $("hist").hidden=true;
        $("stats").textContent="";
        $("metrics").textContent="Measure";
    }
    function drawLater() {
        if (!frame && !dead) frame=requestAnimationFrame(()=>{frame=0;draw();});
    }
    function fit() {
        zoom=1; cx=cy=.5;
        drawLater();
    }
    function layout(img, left, width) {
        const ratio=Math.min(width/img.naturalWidth,view.height/img.naturalHeight);
        const w=img.naturalWidth*ratio*zoom, h=img.naturalHeight*ratio*zoom;
        return {x:left+width/2-cx*w,y:view.height/2-cy*h,w,h,left,width};
    }
    function paint(img,r,opacity=1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(r.left,0,r.width,view.height);
        ctx.clip();
        ctx.globalAlpha=opacity;
        ctx.imageSmoothingEnabled=r.w<img.naturalWidth*2;
        ctx.drawImage(img,r.x,r.y,r.w,r.h);
        ctx.restore();
    }
    function pixels(fn) {
        const data=ctx.getImageData(0,0,view.width,view.height);
        const d=data.data;
        for (let i=0;i<d.length;i+=4) if (d[i+3]) fn(d,i);
        ctx.putImageData(data,0,0);
    }
    function draw() {
        if (!pair || mode==="Grid" || !view.clientWidth || !view.clientHeight) return;
        const scale=Math.min(window.devicePixelRatio || 1,2);
        const width=Math.round(view.clientWidth*scale), height=Math.round(view.clientHeight*scale);
        if (view.width!==width || view.height!==height) {view.width=width;view.height=height;}
        ctx.clearRect(0,0,width,height);
        const [imA,imB]=pair;
        const side=mode==="Side by side";
        const r=layout(imA,0,side?width/2:width);
        rects=side ? [r,layout(imB,width/2,width/2)] : [r];
        $("fit").textContent="Fit · "+Number(zoom.toFixed(2))+"×";
        if (side) {
            paint(imA,r);paint(imB,rects[1]);
            ctx.fillStyle=cyan;ctx.fillRect(width/2,0,2,height);
        } else if (mode==="Blink") {
            paint(blink?imB:imA,r);
            $("value").textContent=blink?"B":"A";
        } else if (mode==="Difference" || mode==="Heatmap") {
            ctx.save();
            ctx.fillStyle="black";
            ctx.fillRect(r.x,r.y,r.w,r.h);
            paint(imA,r);
            ctx.globalCompositeOperation="difference";
            paint(imB,r);
            ctx.restore();
            const gain=Number($("amount").value);
            pixels((d,i)=>{
                if (mode==="Difference") {
                    d[i]*=gain; d[i+1]*=gain; d[i+2]*=gain;
                } else {
                    const t=clamp(Math.max(d[i],d[i+1],d[i+2])*gain/255);
                    d[i]=255*clamp(3*t-1);
                    d[i+1]=255*clamp(1-Math.abs(3*t-1.6));
                    d[i+2]=255*clamp(1.3-2*t);
                }
            });
        } else {
            paint(imA,r);
            if (mode.startsWith("Split")) {
                const vertical=mode==="Split vertical";
                const pos=vertical ? r.x+amount*r.w : r.y+amount*r.h;
                ctx.save();
                ctx.beginPath();
                if (vertical) ctx.rect(pos,0,width-pos,height);
                else ctx.rect(0,pos,width,height-pos);
                ctx.clip();
                ctx.clearRect(0,0,width,height);
                paint(imB,r);
                ctx.restore();
                ctx.fillStyle=cyan;
                if (vertical) ctx.fillRect(pos-1,0,2,height);
                else ctx.fillRect(0,pos-1,width,2);
            } else if (mode==="Magnifier") {
                const x=r.x+r.w*mouse.x, y=r.y+r.h*mouse.y;
                const radius=Math.min(width,height)*.23;
                const mag=Number($("amount").value);
                ctx.save();
                ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);ctx.clip();
                ctx.clearRect(0,0,width,height);
                paint(imB,{...r,x:x-r.w*mag*mouse.x,y:y-r.h*mag*mouse.y,w:r.w*mag,h:r.h*mag});
                ctx.restore();
                ctx.strokeStyle=cyan;ctx.lineWidth=2;ctx.stroke();
            } else {
                if (amount===1) ctx.clearRect(0,0,width,height);
                paint(imB,r,amount);
            }
        }
        if (clipping) pixels((d,i)=>{
            const l=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];
            if (l<=3 || l>=252) { d[i]=l>=252?255:0; d[i+1]=55; d[i+2]=l<=3?255:55; }
        });
        if (region) for (const t of rects) {
            ctx.save();
            ctx.beginPath();ctx.rect(t.left,0,t.width,height);ctx.clip();
            ctx.lineWidth=2;ctx.strokeStyle=gold;ctx.setLineDash([6,4]);
            ctx.strokeRect(t.x+region.x*t.w,t.y+region.y*t.h,region.w*t.w,region.h*t.h);
            ctx.restore();
        }
    }

    function stopBlink() {
        clearInterval(timer);
        timer=null;
        blink=false;
    }
    function runBlink() {
        stopBlink();
        if (mode==="Blink" && pair && !document.hidden && !node.flags?.collapsed) {
            timer=setInterval(()=>{
                if (node.flags?.collapsed || !host.isConnected || document.hidden) {
                    stopBlink();
                    return;
                }
                blink=!blink;
                drawLater();
            },Number($("amount").value));
        }
    }
    function controls() {
        const bar=$("amount");
        const grid=mode==="Grid", side=mode==="Side by side";
        const map={
            "Slider":["Browse",0,Math.max(entries.length-1,0),.01,0],
            "Blink":["Interval (ms)",500,3000,100,1000],
            "Magnifier":["Loupe",2,8,1,3],
            "Heatmap":["Gain",1,16,1,4],
            "Difference":["Gain",1,16,1,1],
        };
        const [name,min,max,step,value]=map[mode] ?? [mode==="Overlay"?"Opacity":"Split",0,100,1,50];
        Object.assign(bar,{min,max,step,value});
        bar.disabled=side || grid;
        $("parameter").textContent=side || grid ? mode : name;
        $("value").textContent=side || grid ? "" : map[mode]? String(value) : value+"%";
        amount=value/100;
        $("fit").disabled=grid;
        $("roi").disabled=grid;
        view.hidden=grid;
        $("grid").hidden=!grid;
        $("clip").disabled=grid || mode==="Difference" || mode==="Heatmap";
        if ($("clip").disabled) { clipping=false; $("clip").classList.remove("on"); }
        $("mode").value=mode;
    }
    function setMode(next) {
        mode=next;
        node.properties.inspectorMode=mode;
        controls();
        if (mode==="Slider" && entries.length) browse(0);
        else { runBlink(); drawLater(); }
    }
    function browse(value) {
        const index=Math.min(Math.floor(value),entries.length-2);
        const lo=Math.max(0,index);
        const first=entries[lo], second=entries[lo+1] ?? first;
        amount=value-lo;
        $("amount").value=value;
        $("value").textContent=Number((value+1).toFixed(2))+" / "+entries.length;
        if (first!==a || second!==b) {
            a=first; b=second;
            selectPair();
        } else drawLater();
    }
    function choose(item,which) {
        if (mode==="Slider" || mode==="Grid") setMode("Split vertical");
        if (which==="a") a=item;
        else b=item;
        selectPair();
    }
    function stripStyles() {
        for (const holder of [$("strip"),$("grid")]) {
            Array.from(holder.children).forEach((tile,i)=>{
                tile.classList.toggle("a",entries[i]===a);
                tile.classList.toggle("b",entries[i]===b);
            });
        }
    }
    function sourcesUI() {
        for (const id of ["a","b"]) {
            $(id).replaceChildren(...entries.map((item,i)=>new Option(label(item),String(i))));
        }
        for (const id of ["strip","grid"]) {
            const holder=$(id);
            holder.replaceChildren();
            entries.forEach((item,i)=>{
                const tile=document.createElement("button");
                tile.title=label(item)+" · "+size(item)+" · Shift-click for A";
                const img=new Image();
                img.loading="lazy"; img.decoding="async"; img.src=imageURL(item,true);
                const text=document.createElement("span");
                text.textContent=id==="strip"?i+1:label(item);
                tile.append(img,text);
                tile.onclick=e=>choose(item,e.shiftKey?"a":"b");
                holder.append(tile);
            });
        }
        $("clear").disabled=!snapshots.length || shuffled;
        $("nameA").disabled=$("nameB").disabled=$("snap").disabled=$("lock").disabled=shuffled;
        $("blind").textContent=shuffled?"Reveal":"Blind test";
        $("blind").classList.toggle("on",shuffled);
        $("lock").classList.toggle("on",!!ref);
        $("lock").textContent=ref?"Unlock A":"Lock A";
        if (mode==="Slider") $("amount").max=Math.max(0,entries.length-1);
    }
    function refreshChoices() {
        $("a").value=entries.indexOf(a);
        $("b").value=entries.indexOf(b);
        stripStyles();
        summary();
    }
    async function selectPair() {
        const id=++version;
        stopBlink();
        resetMetrics();
        pair=null;
        rects=[];
        ctx.clearRect(0,0,view.width,view.height);
        $("empty").hidden=mode==="Grid";
        $("metrics").disabled=$("export").disabled=true;
        $("empty").textContent="Loading…";
        $("notice").textContent="";
        refreshChoices();
        try {
            const images=await Promise.all([load(a),load(b)]);
            if (id!==version || dead) return;
            pair=images;
            $("metrics").disabled=$("export").disabled=false;
            images.forEach((img,i)=>{
                const item=i?b:a;
                item.width=img.naturalWidth;
                item.height=img.naturalHeight;
            });
            summary();
            $("empty").hidden=true;
            if (a.width!==b.width || a.height!==b.height) {
                $("notice").textContent="Different sizes · B is scaled to A for overlays and measurements. Side by side keeps each aspect ratio.";
            }
            runBlink();
            drawLater();
        } catch {
            if (id!==version || dead) return;
            cache.delete(a);cache.delete(b);
            $("empty").textContent="Preview unavailable. Run the workflow again.";
        }
    }
    function rebuild() {
        entries=[...sources,...snapshots];
        if (ref && !entries.includes(ref)) entries.unshift(ref);
        if (shuffled) {
            for (let i=entries.length-1;i>0;i--) {
                const j=Math.floor(Math.random()*(i+1));
                [entries[i],entries[j]]=[entries[j],entries[i]];
            }
        }
        sourcesUI();
    }
    function receive(items) {
        if (!items?.length) return;
        $("blind").disabled=$("swap").disabled=false;
        sources=items.map(data=>{
            const source=node.getInputNode(data.slot_index);
            const key=node.inputs[data.slot_index]?.link;
            const name=source?.title || source?.type || "Input "+(data.slot_index+1);
            const suffix=data.batch_size>1 ? " · "+(data.batch_index+1) : "";
            const alias=node.properties.sourceNames?.[key];
            return {...data,key,name:name+suffix,alias:alias ? alias+suffix : ""};
        });
        cache.clear();
        rebuild();
        a=shuffled?entries[0]:ref ?? sources[0];
        b=shuffled?(entries[1] ?? a):sources.find(item=>item!==a) ?? a;
        region=null; selecting=false;
        $("roi").classList.remove("on");
        $("roi").textContent="ROI";
        fit();
        controls();
        if (mode==="Slider") {
            a=entries[0]; b=entries[1] ?? a;
            amount=0;
            $("value").textContent="1 / "+entries.length;
        }
        selectPair();
    }
    function rename(item) {
        if (!item || shuffled) return;
        const current=sources.includes(item) ? node.properties.sourceNames?.[item.key] : item.alias;
        const input=prompt("Source label (empty restores the source title)",current || item.name);
        if (input===null) return;
        const value=input.trim();
        if (sources.includes(item)) {
            const names=node.properties.sourceNames ??= {};
            if (value) names[item.key]=value;
            else delete names[item.key];
            for (const s of sources) if (s.slot_index===item.slot_index) {
                s.alias=value && value+(s.batch_size>1?" · "+(s.batch_index+1):"");
            }
        } else item.alias=value;
        sourcesUI();
        refreshChoices();
        node.graph?.change();
    }
    $("nameA").onclick=()=>rename(a);
    $("nameB").onclick=()=>rename(b);
    $("a").onchange=()=>choose(entries[Number($("a").value)],"a");
    $("b").onchange=()=>choose(entries[Number($("b").value)],"b");
    $("swap").onclick=()=>{
        if (!a) return;
        if (mode==="Slider") setMode("Split vertical");
        [a,b]=[b,a];
        selectPair();
    };
    $("lock").onclick=()=>{
        if (!a) return;
        if (mode==="Slider") setMode("Split vertical");
        ref=ref?null:a;
        rebuild();
        if (!entries.includes(a)) a=sources[0];
        if (!entries.includes(b)) b=sources[1] ?? sources[0];
        selectPair();
    };
    $("snap").onclick=()=>{
        if (!b) return;
        const item={...b,alias:"",name:"Snapshot "+(++snapshotNumber)+" · "+label(b)};
        snapshots.push(item);
        rebuild();
        refreshChoices();
    };
    $("clear").onclick=()=>{
        snapshots=[];
        rebuild();
        if (!entries.includes(a)) a=ref ?? sources[0];
        if (!entries.includes(b)) b=sources[1] ?? sources[0];
        if (mode==="Slider") setMode("Split vertical");
        selectPair();
    };
    $("blind").onclick=()=>{
        if (!entries.length) return;
        shuffled=!shuffled;
        rebuild();
        if (shuffled) {
            a=entries[0]; b=entries[1] ?? a;
            if (mode==="Slider") setMode("Split vertical");
        } else if (mode==="Slider") setMode("Split vertical");
        selectPair();
    };
    for (const m of modes) $("mode").add(new Option(m,m));
    $("mode").onchange=()=>setMode($("mode").value);
    $("amount").oninput=()=>{
        const val=Number($("amount").value);
        if (mode==="Slider") {
            if (entries.length) browse(val);
            return;
        }
        amount=val/100;
        if (mode==="Blink") runBlink();
        else $("value").textContent=mode.startsWith("Split") || mode==="Overlay" ? val+"%" : val+"×";
        drawLater();
    };
    function next(delta) {
        if (!entries.length) return;
        if (mode==="Slider") {
            browse(clamp(Math.round(Number($("amount").value))+delta,0,entries.length-1));
            return;
        }
        const index=(entries.indexOf(b)+delta+entries.length)%entries.length;
        choose(entries[index],"b");
        $("strip").children[index]?.scrollIntoView({block:"nearest",inline:"nearest"});
    }
    $("prev").onclick=()=>next(-1);
    $("next").onclick=()=>next(1);
    $("fit").onclick=fit;
    $("clip").onclick=()=>{
        clipping=!clipping;
        $("clip").classList.toggle("on",clipping);
        drawLater();
    };
    $("roi").onclick=()=>{
        selecting=!selecting && !region;
        region=null;
        $("roi").classList.toggle("on",selecting);
        $("roi").textContent=selecting?"Drag area":"ROI";
        resetMetrics();
        drawLater();
    };
    $("metrics").onclick=async()=>{
        if (!pair || selecting) return;
        if (!$("hist").hidden) {resetMetrics(); return;}
        const id=++task;
        $("stats").textContent="Measuring…";
        try {
            const result=await measure(pair[0],pair[1],region ?? {x:0,y:0,w:1,h:1},()=>id===task);
            if (!result || id!==task) return;
            const {width,height,ssim,mae,psnr,hist}=result;
            $("stats").textContent=(region?"ROI ":"")+width+"×"+height+"   SSIM "+ssim.toFixed(4)+
                "   MAE "+mae.toFixed(2)+"   PSNR "+(isFinite(psnr)?psnr.toFixed(2):"∞")+" dB";
            $("hist").hidden=false;
            $("metrics").textContent="Hide stats";
            histogram($("hist"),hist);
        } catch {
            if (id===task) $("stats").textContent="Measurement failed. Check preview dimensions.";
        }
    };
    $("hist").title="Luma distribution · logarithmic scale · A cyan · B amber";

    function pointer(e, fixed) {
        const box=view.getBoundingClientRect();
        const px=(e.clientX-box.left)*view.width/box.width;
        const py=(e.clientY-box.top)*view.height/box.height;
        const r=fixed ?? (rects.length===2 && px>=view.width/2?rects[1]:rects[0]);
        return {r,px,py,x:clamp((px-r.x)/r.w),y:clamp((py-r.y)/r.h)};
    }
    function pixel(img,x,y) {
        const col=Math.min(img.naturalWidth-1,Math.floor(x*img.naturalWidth));
        const row=Math.min(img.naturalHeight-1,Math.floor(y*img.naturalHeight));
        sample.clearRect(0,0,1,1);
        sample.drawImage(img,col,row,1,1,0,0,1,1);
        const rgb=sample.getImageData(0,0,1,1).data.slice(0,3);
        const hex=Array.from(rgb,c=>c.toString(16).padStart(2,"0")).join("").toUpperCase();
        return col+","+row+"  RGB "+rgb.join(",")+"  #"+hex;
    }
    function divide(p) {
        amount=mode==="Split vertical"?p.x:p.y;
        $("amount").value=Math.round(amount*100);
        $("value").textContent=$("amount").value+"%";
    }
    view.onpointerdown=e=>{
        if (!pair || !rects.length || e.button>1) return;
        main.focus({preventScroll:true});
        const p=pointer(e);
        const split=mode.startsWith("Split") && e.button===0 && !e.shiftKey;
        const near=Math.abs((mode==="Split vertical"?p.x:p.y)-amount)<.035;
        const type=selecting?"region":split && (zoom===1 || near)?"divide":"pan";
        drag={...p,cx,cy,type};
        if (type==="divide") divide(p);
        view.setPointerCapture(e.pointerId);
        drawLater();
    };
    view.onpointermove=e=>{
        if (!pair || !rects.length) return;
        const p=pointer(e,drag?.r);
        mouse={x:p.x,y:p.y};
        if (drag?.type==="pan") {
            cx=clamp(drag.cx-(p.px-drag.px)/p.r.w);
            cy=clamp(drag.cy-(p.py-drag.py)/p.r.h);
        } else if (drag?.type==="divide") divide(p);
        else if (drag?.type==="region") {
            region={x:Math.min(drag.x,p.x),y:Math.min(drag.y,p.y),w:Math.abs(drag.x-p.x),h:Math.abs(drag.y-p.y)};
        }
        $("pixelA").textContent="A  "+pixel(pair[0],p.x,p.y);
        $("pixelB").textContent="B  "+pixel(pair[1],p.x,p.y);
        if (drag || mode==="Magnifier") drawLater();
    };
    view.onlostpointercapture=()=>{
        if (drag?.type==="region") {
            selecting=false;
            if (!region?.w || !region?.h) region=null;
            $("roi").textContent=region?"Clear ROI":"ROI";
            $("roi").classList.toggle("on",!!region);
        }
        drag=null;
    };
    view.onpointerleave=()=>{ if (pair) summary(); };
    view.onwheel=e=>{
        if (!pair || !rects.length) return;
        e.preventDefault();
        const p=pointer(e);
        const nextZoom=clamp(zoom*(e.deltaY>0 ? 0.8 : 1.25),1,32);
        cx=clamp(p.x+(cx-p.x)*zoom/nextZoom);
        cy=clamp(p.y+(cy-p.y)*zoom/nextZoom);
        zoom=nextZoom;
        if (zoom===1) fit();
        drawLater();
    };
    view.ondblclick=fit;
    function fullscreen() {
        if (dialog.open) {
            dialog.close();
            host.shadowRoot.insertBefore(main,dialog);
            $("full").textContent="Full screen";
        } else {
            dialog.append(main);
            dialog.showModal();
            $("full").textContent="Exit";
        }
        main.focus({preventScroll:true});
        drawLater();
    }
    dialog.oncancel=e=>{e.preventDefault(); fullscreen();};
    $("full").onclick=fullscreen;
    $("export").onclick=()=>{
        if (!pair) return;
        const crop=region ?? {x:0,y:0,w:1,h:1};
        const panels=pair.map((img,i)=>{
            const x=Math.floor(img.naturalWidth*crop.x),y=Math.floor(img.naturalHeight*crop.y);
            const w=Math.ceil((crop.x+crop.w)*img.naturalWidth)-x,h=Math.ceil((crop.y+crop.h)*img.naturalHeight)-y;
            return {img,x,y,w,h,item:i?b:a};
        });
        const col=Math.max(320,...panels.map(p=>p.w));
        const height=Math.max(...panels.map(p=>p.h));
        const out=document.createElement("canvas");
        out.width=2*col+36;
        out.height=height+86;
        const context=out.getContext("2d");
        context.fillStyle="#111419";
        context.fillRect(0,0,out.width,out.height);
        panels.forEach(({img,x,y,w,h,item},i)=>{
            const start=12+i*(col+12);
            context.fillStyle=i?gold:cyan;
            context.font="bold 18px Arial";
            context.fillText((i?"B   ":"A   ")+label(item),start,28,col);
            context.font="14px Arial";
            context.fillStyle="#b7c2d0";
            context.fillText(size(item)+(region?" · ROI "+w+"×"+h:""),start,51,col);
            context.drawImage(img,x,y,w,h,start+Math.floor((col-w)/2),66+Math.floor((height-h)/2),w,h);
        });
        out.toBlob(blob=>{
            if (!blob) { $("notice").textContent="PNG too large. Select a smaller ROI."; return; }
            const link=document.createElement("a");
            link.download="3R3BOS-comparison.png";
            link.href=URL.createObjectURL(blob);
            link.click();
            setTimeout(()=>URL.revokeObjectURL(link.href),1000);
        },"image/png");
    };
    $("export").title="Save the A/B pair or the selected region as a labeled PNG";
    main.addEventListener("keydown",e=>{
        if (e.target.tagName==="SELECT" || e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key==="ArrowLeft" || e.key==="ArrowRight") next(e.key==="ArrowLeft"?-1:1);
        else if (e.key==="0") fit();
        else if (e.key.toLowerCase()==="x") $("swap").click();
        else if (e.key.toLowerCase()==="f") fullscreen();
        else if (e.key.toLowerCase()==="r") $("roi").click();
        else return;
        e.preventDefault();
    });
    function configure() {
        const saved=node.properties.inspectorMode;
        setMode(modes.includes(saved)?saved:"Split vertical");
    }
    const resize=new ResizeObserver(()=>{drawLater(); if (!timer && mode==="Blink") runBlink();});
    resize.observe($("stage"));
    document.addEventListener("visibilitychange",runBlink);
    configure();
    return {receive,configure,dispose() {
        dead=true;version++;task++;
        stopBlink();
        cancelAnimationFrame(frame);
        resize.disconnect();
        document.removeEventListener("visibilitychange",runBlink);
        if (dialog.open) dialog.close();
        cache.clear();
        pair=null;
        $("strip").replaceChildren();
        $("grid").replaceChildren();
    }};
}

function syncInputs(node) {
    if (!node.inputs?.length) return;
    const linked=node.inputs.filter(input=>input.link!=null).length;
    const count=Math.min(20,linked+1);
    for (let i=node.inputs.length-1;i>=0 && node.inputs.length>linked;i--) {
        if (node.inputs[i].link==null && (node.inputs.length>count || i<linked)) node.removeInput(i);
    }
    while (node.inputs.length<count) node.addInput("image_"+(node.inputs.length+1),"IMAGE");
    node.inputs.forEach((input,i)=>{
        input.name="image_"+(i+1);
        input.label=input.name;
    });
    const min=node.computeSize();
    if (node.size[1]<min[1] || node.size[0]<560) node.setSize([Math.max(560,node.size[0]),Math.max(min[1],node.size[1])]);
}

app.registerExtension({
    name:"3R3BOS.ImageComparerSlider",
    beforeRegisterNodeDef(type,data) {
        if (data.name!=="Image Comparer (3R3BOS)") return;
        const proto=type.prototype;
        const {onNodeCreated,onConfigure,onConnectionsChange,onExecuted,onRemoved}=proto;
        proto.onNodeCreated=function(...args) {
            onNodeCreated?.apply(this,args);
            this.color="#242730";
            this.bgcolor="#1b1e24";
            this.inspector=inspector(this);
            this.setSize([680,620]);
            queueMicrotask(()=>syncInputs(this));
        };
        proto.onConnectionsChange=function(kind,...args) {
            onConnectionsChange?.call(this,kind,...args);
            if (kind===1 && !this.syncingInputs) {
                this.syncingInputs=true;
                queueMicrotask(()=>{
                    syncInputs(this);
                    this.syncingInputs=false;
                });
            }
        };
        proto.onConfigure=function(...args) {
            onConfigure?.apply(this,args);
            this.inspector?.configure();
            queueMicrotask(()=>syncInputs(this));
        };
        proto.onExecuted=function(message) {
            onExecuted?.apply(this,arguments);
            this.inspector?.receive(message.slider_images);
        };
        proto.onRemoved=function(...args) {
            this.inspector?.dispose();
            return onRemoved?.apply(this,args);
        };
    }
});

