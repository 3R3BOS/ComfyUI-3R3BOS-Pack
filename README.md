<p align="center">
  <img src="icon.png" width="132" alt="3R3BOS Pack">
</p>

<h1 align="center">ComfyUI 3R3BOS Pack</h1>

<p align="center">
  Choose a resolution, reuse your prompts, pick the keepers and compare the results.
  <br>
  <strong>v2.0.0</strong> &middot; <a href="#installation">Install</a> · <a href="#try-it-with-sdxl">Example workflow</a> · <a href="https://github.com/3R3BOS/ComfyUI-3R3BOS-Pack/issues">Report an issue</a> · <a href="LICENSE">MIT license</a>
</p>

<p align="center">
  <a href="#batch-selector">Batch Selector</a> · <a href="#image-comparer-slider">Image Comparer Slider</a> · <a href="#prompt-selector">Prompt Selector</a> · <a href="#aspect-ratio-master">Aspect Ratio Master</a>
</p>

## Batch Selector

**Choose which images get upscaled.** Connect the `IMAGE` batch from VAE Decode, set the mode to **Manual** and run the workflow. Pick your favorites in the gallery and click **Confirm** to send the original images downstream.

<p align="center">
  <img src="docs/screenshots/batch.png" width="680" alt="Batch Selector with images 2, 6 and 9 selected from twelve portraits of Japanese women and cats">
</p>

In this example, only images **2, 6 and 9** reach the upscaler. The other nine are available on `rejected_images`. For a queue that runs unattended, choose **First**, **Last**, **Pass Through**, **Range**, **Every N** or **Random N**.

<details>
<summary>Selection order, keyboard controls and outputs</summary>

- **Manual** keeps source order. **Multiple** follows click order. **Single** keeps one image. Drag the numbered chips to reorder a selection.
- Shift-click to select a range. Ctrl/Cmd + Shift-click extends it. **In** and **Out** mark an inclusive range in either direction.
- Double-click to inspect an image. Scroll to zoom, drag to pan and press **F** to switch views. Use **Pin A** to hold a reference. Arrow keys step through the batch, **Enter** toggles selection and **Esc** closes the inspector.
- **Range** starts at 1 and includes the end. An end of 0 means the last image. **Random N** uses the seed and returns distinct items in source order.
- `selected_indices` is a zero-based JSON string. The example returns `[1, 5, 8]` and a `selection_count` of 3. Empty image branches are skipped.
- Interactive modes wait for the browser that started the job. **Cancel** interrupts the workflow. Losing the browser connection for 90 seconds also stops the job.

</details>

## Image Comparer Slider

**Compare two portraits side by side.** Connect one batch or up to 20 image inputs. Click a thumbnail to set **B**, Shift-click to set **A**, then choose **Side by side** to see both compositions in full.

<p align="center">
  <img src="docs/screenshots/compare.png" width="720" alt="Two portraits side by side, one with a ginger tabby and one with a white cat, above a comparison histogram">
</p>

Use **Lock A** to keep a reference while you change a prompt. Switch to **Heatmap** to locate changes, draw a region with **R** and click **Measure** to inspect it. **Export PNG** saves a labeled side-by-side comparison.

<details>
<summary>Viewing modes, shortcuts and measurement limits</summary>

- Browse with **Slider** or **Grid**. Compare with **Split vertical**, **Split horizontal**, **Side by side**, **Overlay**, **Blink**, **Magnifier**, **Difference** or **Heatmap**. **Blind test** hides source names until you reveal them.
- Scroll to zoom up to 32×. Shift-drag to pan in split mode. Press **0** to fit, **X** to swap or **F** for full screen.
- **Difference** shows absolute RGB differences. **Heatmap** uses the largest channel difference. Gain changes the display only. The histogram shows A in cyan and B in amber.
- **Measure** reports RGB MAE (0–255), PSNR (dB) and luma SSIM (8×8 blocks) from 8-bit PNG previews composited over black. B is resized to A for overlays and measurements. **Side by side** preserves each aspect ratio.
- Locks and snapshots depend on temporary files. Export any comparisons you want to keep.

</details>

## Prompt Selector

**Keep the subject and try different combinations.** Use **+ Prompt** to save reusable phrases in folders. Select a few cards, lock the ones you want to keep and click **Shuffle** to replace the rest from their respective subcategories.

<p align="center">
  <img src="docs/screenshots/prompt.png" width="690" alt="Prompt Studio with Portrait locked, Ginger tabby and Golden hour selected, and the assembled text below">
</p>

Drag the selected phrases to change their order or adjust their weights. Connect `text` to the text input of **CLIP Text Encode**. **Save as** stores the composition for later use.

<details>
<summary>Seeds, LoRA triggers and library backups</summary>

- Search across folders or filter by favorites, recent selections and LoRAs. LoRA entries store filenames and trigger words. Load the weights separately.
- A fixed seed repeats the shuffle for the same library and selection. **+1** advances the seed and shuffles again.
- **Edit final** overrides the assembled text. **Use selection** restores it. Undo and redo apply to the composition. Library edits are saved separately.
- The installation shares a library under the ComfyUI user directory at `__3R3BOS_Pack/prompts_db.json`. An existing pack-level database is copied on first access.
- **Export** includes compositions and embedded thumbnails. **Import** replaces the library after confirmation. To recover an earlier save, import one of the three backups, from `prompts_db.bak1.json` through `prompts_db.bak3.json`.

</details>

## Aspect Ratio Master

**Preview dimensions before you queue.** Pick a family under **Find Model**, or connect a compatible checkpoint or diffusion model loader and select **Auto**. Click a ratio card to see the aligned dimensions and latent shape.

<p align="center">
  <img src="docs/screenshots/ratio.png" width="480" alt="Aspect Ratio Master showing the SDXL 1.0 middle-quality 16:9 preset at 1344 by 768 and the other ratio cards">
</p>

With **SDXL 1.0** and **Middle Quality**, the **16:9** card gives **1344 × 768**. Use `empty_latent` for a compatible sampler or send `width` and `height` to your own latent node. Save up to five setups per workflow.

<details>
<summary>Auto detection, sizing modes and compatibility</summary>

- **Auto** reads local safetensors headers without loading weights. It can follow a single MODEL chain. Ambiguous switches and unsupported files wait until execution, when the loaded model determines the profile.
- **Preset** uses a family pixel budget. **Megapixels** sets a decimal MP target. **Long side** and **Short side** fix one edge before alignment. **Custom** overrides the size mode. A multiple of 0 uses the model alignment.
- Connect an image for **Image ratio**, **Match image** or **Closest preset**. These calculate dimensions without resizing the source. Connected image values update on execution.
- **Size only** profiles provide planning dimensions. Create the latent in the target pipeline. The family catalogue is local and does not query Civitai.
- For video profiles, use frames or seconds. Length rounds up to a supported frame count. Turn off `make_latent` when planning long clips. Segment estimates assume no overlap.
- Older combined Flux profiles open as Flux.1. Choose Flux.2 for Klein. Older Wan profiles default to 16 channels. Select TI2V-5B when you need the 48-channel format.

</details>

## Installation

[Download the ZIP](https://github.com/3R3BOS/ComfyUI-3R3BOS-Pack/archive/refs/heads/main.zip) and extract it into `ComfyUI/custom_nodes`. Rename the extracted folder to `ComfyUI-3R3BOS-Pack`. Check that `__init__.py` sits directly inside it.

Already using the pack? Export your prompt library first and keep only one installation. For a Git checkout, run `git pull --ff-only` inside the pack folder. ComfyUI Manager may offer an earlier version until the registry is updated.

For a fresh Git installation, run these commands from the directory containing ComfyUI.

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/3R3BOS/ComfyUI-3R3BOS-Pack.git
```

Restart ComfyUI and refresh the browser. Open the **3R3BOS** menu to find the nodes under **Image**, **Text** and **Utils**.

## Try it with SDXL

Start with a working SDXL text-to-image workflow.

1. Connect the checkpoint's `MODEL` to **Aspect Ratio Master** and the sampler. Select **Auto** or **SDXL 1.0**, choose **16:9** and enable a batch of four. Connect `empty_latent` to the sampler's `latent_image`.
2. Connect **Prompt Selector** to the positive **CLIP Text Encode** node. Try `a Japanese woman, holding a ginger tabby, golden hour`.
3. Connect **VAE Decode** to **Batch Selector**. Run the workflow, select two images and click **Confirm**.
4. Send `selected_images` to **Image Comparer Slider**. Use **Side by side** to compare the pair or **Blind test** to hide the labels.

<details>
<summary>Release history</summary>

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

Developed by **[3R3BOS](https://github.com/3R3BOS)** · [MIT License](LICENSE)
