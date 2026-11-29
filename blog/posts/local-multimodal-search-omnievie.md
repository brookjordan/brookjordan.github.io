# A local search AI that actually runs on a Mac: OmniEVIE-4B

![Minimalist dark workbench with glowing glass prism over photographs and index cards](https://assets.brook.dev/blog/2026-11-29/banner-omnievie-local-search.webp)

Hosted research agents have an annoying failure mode when I ask them to dig through local notes, screenshots, and references. They either burn through tokens fast or give up after two shallow searches. I wanted a multimodal retrieval model that lives on the Mac, indexes text and images into one small file on disk, and answers in milliseconds without an API bill.

`Tencent/OmniEVIE-4B` (Apache 2.0, 8.5 GB on disk) was the top candidate in my 29 November intake batch. It combines a 4B multimodal encoder with a learned `QueryGate` and a three-stage CPU index (`ThreeStageIndex`) that handles text, images, and visual page localisation.

## Getting it onto MPS

Upstream hard-required `import flash_attn` and `attn_implementation="flash_attention_2"` in `omnievie/encoder.py`. On macOS there is no `flash_attn`. Patching `OmniEVIE.from_pretrained()` to default to `"sdpa"` on non-CUDA devices and installing `torchvision==0.29.2` (which `Qwen3VLVideoProcessor` imports without declaring) was all it took.

With that patch, the upstream unit suite (`pytest tests/test_components.py`) passed all 8 tests. `transformers` logs reference PyTorch fallback notices for `causal_conv1d_fn` and `chunk_gated_delta_rule` on MPS, which cost some speed but produce exact results.

## Measured numbers on an M5 Max

I built a small mixed corpus (three plain-text notes and two dense benchmark charts as PNGs), persisted the `ThreeStageIndex` to disk, reloaded it, and ran four retrieval queries plus visual bounding-box localisation:

| Operation | Measured time | Notes |
| --- | --- | --- |
| Model load (`OmniEVIE` + `QueryGate`) | 2.38 s | 8.47 GiB MPS allocated, 9.82 GiB Metal driver peak |
| Text document encode (warmed) | 35 to 44 ms | 38 to 63 vectors per note |
| Image document encode | 0.83 to 1.27 s | 128 vectors per chart PNG |
| Text query encode + search | 290 to 369 ms + <1.5 ms | 2/2 top-1 correct |
| Image query encode + search | 31 to 34 ms + 0.4 ms | 2/2 top-1 correct |
| Visual localisation (`localize_image`) | 0.72 s | Returned `[0.254, 0.696, 0.299, 0.783]` on chart |

Total memory peaked at about 10.8 GiB (9.82 GiB Metal driver plus 1.01 GiB CPU RSS) out of 48 GB. The saved five-document index took 44,613 bytes on disk.

The score margins were wide rather than marginal. Asking about MagicDNS and Obsidian LiveSync scored `55.74` on the matching Tailscale note against `5.94` and `5.86` on the runners-up. Asking for the three-stage CPU retrieval latency chart scored `35.33` on the right PNG against `8.90` on the other chart.

## What is still untested

This first pass exercised text notes, PNG screenshots, disk persistence, and single-image localisation. Native MP4 video indexing and multi-page PDF rendering are still untested and queued for the next integration pass into my local notes and media search tooling.

Part of the 29 November Local AI Lab batch: [six local models in one afternoon](/blog/post/six-local-models-one-afternoon/), [porting ABot-World 0.5 to Apple Silicon](/blog/post/abot-world-on-apple-silicon/), and [upscaling pixels vs latents on Apple Silicon](/blog/post/kandinsky-and-steppe-upscalers-on-mps/).

*Drafted with Antigravity from the 29 November Local AI Lab session, for me to edit.*
