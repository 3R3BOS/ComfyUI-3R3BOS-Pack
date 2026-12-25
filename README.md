<p align="center">
  <img src="docs/banner.jpg" width="100%" alt="ComfyUI 3R3BOS Pack v2 with portraits of two Japanese women and their cats">
</p>

<p align="center">
  <strong>Four ComfyUI nodes for sizing, prompting, selecting and comparing images.</strong>
</p>

<p align="center">
  <a href="https://github.com/3R3BOS/ComfyUI-3R3BOS-Pack/archive/refs/heads/main.zip"><strong>&#8595; Download ZIP</strong></a> &nbsp; &middot; &nbsp;
  <a href="#installation">Install</a> &nbsp; &middot; &nbsp;
  <a href="#quick-start-guide">Quick Start Guide</a> &nbsp; &middot; &nbsp;
  <a href="https://github.com/3R3BOS/ComfyUI-3R3BOS-Pack/issues">Report an issue</a>
</p>

| Node | What you can do | Menu |
| :--- | :--- | :--- |
| **[Batch Selector](#batch-selector)** | Pick the images worth upscaling before the workflow continues. | `Image` |
| **[Image Comparer Slider](#image-comparer-slider)** | Compare two renders, inspect a region and export the pair. | `Image` |
| **[Prompt Selector](#prompt-selector)** | Lock your subject and shuffle the lighting or style. | `Text` |
| **[Aspect Ratio Master](#aspect-ratio-master)** | Preview model-specific dimensions before you queue. | `Utils` |

## Batch Selector

Connect the `IMAGE` batch from VAE Decode, set the mode to **Manual** and run the workflow. Pick your favorites in the gallery and click **Confirm** to send the original images downstream.

<p align="center">
  <img src="docs/screenshots/batch.png" width="680" alt="Batch Selector with images 2, 6 and 9 selected from twelve portraits of Japanese women and cats">
</p>

> **12 images in, 3 selected.** Send `selected_images` to the upscaler to process only **2, 6 and 9**. The other nine remain available on `rejected_images`.

For an unattended queue, choose **First**, **Last**, **Pass Through**, **Range**, **Every N** or **Random N**.

<details>
<summary><strong>Selection order, keyboard controls and outputs</strong></summary>

- **Manual** keeps source order. **Multiple** follows click order. **Single** keeps one image. Drag the numbered chips to reorder a selection.
- Shift-click to select a range. Ctrl/Cmd + Shift-click extends it. **In** and **Out** mark an inclusive range in either direction.
- Double-click to inspect an image. Scroll to zoom, drag to pan and press **F** to switch views. Use **Pin A** to hold a reference. Arrow keys step through the batch, **Enter** toggles selection and **Esc** closes the inspector.
- **Range** starts at 1 and includes the end. An end of 0 means the last image. **Random N** uses the seed and returns distinct items in source order.
- `selected_indices` is a zero-based JSON string. The example returns `[1, 5, 8]` and a `selection_count` of 3. Empty image branches are skipped.
- Interactive modes wait for the browser that started the job. **Cancel** interrupts the workflow. Losing the browser connection for 90 seconds also stops the job.

</details>

## Image Comparer Slider

Connect one batch or up to 20 image inputs. Click a thumbnail to set **B**, Shift-click to set **A**, then choose **Side by side** to see both compositions in full.

<p align="center">
  <img src="docs/screenshots/compare.png" width="720" alt="Two portraits side by side, one with a ginger tabby and one with a white cat, above a comparison histogram">
</p>

**Lock A** keeps a reference while you change a prompt. **Export PNG** saves a labeled comparison.

> **Inspect a detail.** Switch to **Heatmap**, press <kbd>R</kbd> and drag over a region. Choose **Measure** to see how much the two images differ there.

<details>
<summary><strong>Viewing modes, shortcuts and measurement limits</strong></summary>

- Browse with **Slider** or **Grid**. Compare with **Split vertical**, **Split horizontal**, **Side by side**, **Overlay**, **Blink**, **Magnifier**, **Difference** or **Heatmap**. **Blind test** hides source names until you reveal them.
- Scroll to zoom up to 32×. Shift-drag to pan in split mode. Press **0** to fit, **X** to swap or **F** for full screen.
- **Difference** shows absolute RGB differences. **Heatmap** uses the largest channel difference. Gain changes the display only. The histogram shows A in cyan and B in amber.
- **Measure** reports RGB MAE (0–255), PSNR (dB) and luma SSIM (8×8 blocks) from 8-bit PNG previews composited over black. B is resized to A for overlays and measurements. **Side by side** preserves each aspect ratio.
- Locks and snapshots depend on temporary files. Export any comparisons you want to keep.

</details>

## Prompt Selector

Use **+ Prompt** to save reusable phrases in folders. Select a few cards, lock the ones you want to keep and click **Shuffle** to replace the rest from their respective subcategories.

<p align="center">
  <img src="docs/screenshots/prompt.png" width="690" alt="Prompt Studio with Portrait locked, Ginger tabby and Golden hour selected, and the assembled text below">
</p>

> **Example output** &nbsp; `a Japanese woman, holding a ginger tabby, golden hour`

Drag the selected phrases to change their order or adjust their weights. Connect `text` to the text input of **CLIP Text Encode**. **Save as** stores the composition for later use.

<details>
<summary><strong>Seeds, LoRA triggers and library backups</strong></summary>

- Search across folders or filter by favorites, recent selections and LoRAs. LoRA entries store filenames and trigger words. Load the weights separately.
- A fixed seed repeats the shuffle for the same library and selection. **+1** advances the seed and shuffles again.
- **Edit final** overrides the assembled text. **Use selection** restores it. Undo and redo apply to the composition. Library edits are saved separately.
- The installation shares a library under the ComfyUI user directory at `__3R3BOS_Pack/prompts_db.json`. An existing pack-level database is copied on first access.
- **Export** includes compositions and embedded thumbnails. **Import** replaces the library after confirmation. To recover an earlier save, import one of the three backups, from `prompts_db.bak1.json` through `prompts_db.bak3.json`.

</details>

## Aspect Ratio Master

Pick a family under **Find Model**, or connect a compatible checkpoint or diffusion model loader and select **Auto**. Click a ratio card to see the aligned dimensions and latent shape.

<p align="center">
  <img src="docs/screenshots/ratio.png" width="480" alt="Aspect Ratio Master showing the SDXL 1.0 middle-quality 16:9 preset at 1344 by 768 and the other ratio cards">
</p>

> **SDXL 1.0** &nbsp; &middot; &nbsp; Middle Quality &nbsp; &middot; &nbsp; 16:9 &nbsp; &rarr; &nbsp; **1344 × 768**

Use `empty_latent` for a compatible sampler or send `width` and `height` to your own latent node. Save up to five setups per workflow.

<details>
<summary><strong>Auto detection, sizing modes and compatibility</strong></summary>

- **Auto** reads local safetensors headers without loading weights. It can follow a single MODEL chain. Ambiguous switches and unsupported files wait until execution, when the loaded model determines the profile.
- **Preset** uses a family pixel budget. **Megapixels** sets a decimal MP target. **Long side** and **Short side** fix one edge before alignment. **Custom** overrides the size mode. A multiple of 0 uses the model alignment.
- Connect an image for **Image ratio**, **Match image** or **Closest preset**. These calculate dimensions without resizing the source. Connected image values update on execution.
- **Size only** profiles provide planning dimensions. Create the latent in the target pipeline. The family catalogue is local and does not query Civitai.
- For video profiles, use frames or seconds. Length rounds up to a supported frame count. Turn off `make_latent` when planning long clips. Segment estimates assume no overlap.
- Older combined Flux profiles open as Flux.1. Choose Flux.2 for Klein. Older Wan profiles default to 16 channels. Select TI2V-5B when you need the 48-channel format.

</details>

## Installation

### ZIP download

[Download the ZIP](https://github.com/3R3BOS/ComfyUI-3R3BOS-Pack/archive/refs/heads/main.zip) and extract it into `ComfyUI/custom_nodes`. Rename the extracted folder to `ComfyUI-3R3BOS-Pack`. Check that `__init__.py` sits directly inside it.

> **Updating an existing installation?** Export your prompt library first and keep only one installation. For a Git checkout, run `git pull --ff-only` inside the pack folder. ComfyUI Manager may offer an earlier version until the registry is updated.

### Git

For a fresh Git installation, run these commands from the directory containing ComfyUI.

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/3R3BOS/ComfyUI-3R3BOS-Pack.git
```

Restart ComfyUI and refresh the browser. Open the **3R3BOS** menu to find the nodes under **Image**, **Text** and **Utils**.

## Quick Start Guide

Start with a working text-to-image workflow. Keep the model loader, text encoder, sampler and VAE you already use.

### 1. Choose a size

Connect the loader's `MODEL` output to **Aspect Ratio Master** and select **Auto**. To pick a profile manually, open **Find Model**. Here are four starting points with **Preset** and **Middle Quality**.

| Model | Profile | Ratio | Example |
| :--- | :--- | :--- | :--- |
| SDXL | `SDXL 1.0` | 16:9 | A wide street scene in Tokyo |
| FLUX.1 Dev | `Flux.1 D` | 3:4 | A portrait by a window |
| Z-Image Turbo | `ZImageTurbo` | 1:1 | A close-up of a ginger tabby |
| Qwen Image | `Qwen` | 3:2 | A woman and her cat in a garden |

Connect `width` and `height` to your existing latent node. If your sampler accepts the profile's `empty_latent`, you can connect it directly to `latent_image` instead. Set the batch size to two on the node that creates the latent.

### 2. Compose a prompt

Connect **Prompt Selector** to your positive text encoder's prompt input. Try `a Japanese woman holding a ginger tabby, golden hour`. Save the composition to reuse it with another model.

### 3. Pick and compare

Connect the decoded images to **Batch Selector** and route `selected_images` to **Image Comparer Slider**. Run the workflow in **Manual** mode, select both images and click **Confirm**. Choose **Side by side** to see both compositions or **Blind test** to hide the labels.

<details>
<summary><strong>Release history</strong></summary>

- **2.0.0** — Added model-aware resolution previews, reusable prompt compositions, interactive batch selection with separate outputs and image comparison with regional measurements.
- **1.0.8** — Corrected latent channel counts in Aspect Ratio Master.
- **1.0.7** — Added zoom, pan and source labels to Image Comparer Slider.
- **1.0.6** — Introduced Prompt Selector and its library editor.
- **1.0.5** — Improved Batch Selector stability when switching tabs.
- **1.0.4** — Introduced Aspect Ratio Master.
- **1.0.3** — Fixed cropping in Batch Selector previews.
- **1.0.2** — Replaced Visual Gatekeeper with Batch Selector.

</details>

---

<p align="center">
  Developed by <a href="https://github.com/3R3BOS"><strong>3R3BOS</strong></a> &nbsp; &middot; &nbsp; v2.0.0 &nbsp; &middot; &nbsp; <a href="LICENSE">MIT license</a> &nbsp; &middot; &nbsp; <a href="#batch-selector">Back to nodes &uarr;</a>
</p>
