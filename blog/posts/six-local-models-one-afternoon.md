# Six local models in one afternoon on an M5 Max

![Overhead flat-lay of six glowing optical test gauges on a dark aluminium desk](https://assets.brook.dev/blog/2026-11-29/banner-six-local-models-afternoon.webp)

Every week a dozen new open-weight models drop with impressive demo GIFs and vague hardware footnotes. Downloading everything blindly fills a 48 GB Mac in an hour and leaves half-broken virtual environments everywhere. On 29 November I took a list of fifteen candidate models, researched every one from primary sources first, parked the ones that do not fit, and ran real M5 Max smoke tests on the rest.

## Research first, park the "maybe one day" list

Before downloading a single gigabyte, I checked model cards, tensor counts, licences, and runtime code across all fifteen candidates. Six went straight into `blocked` status in my tracking vault with explicit unblock triggers rather than getting dropped or half-tested:

- **Too big for 48 GB unified memory:** `inclusionAI/Ling-3.2-air` (100B+ MoE), `sand-ai/MAGI-2-preview` (audio-video MoE), `MemTensor/MemT-1.0 Pro`, and `Baidu ERNIE 5.5 Flash`. If a clean 3-bit or 4-bit MLX/GGUF build lands that leaves headroom for macOS, they come off the shelf.
- **No public weights yet:** `kocasariumut/HeadAnything` and `Google WorldLatent`. Paper pages without downloadable checkpoints belong on a manual watch list, not in the test queue.

Two image models (`WLuLi/AlphaAnything` and `inclusionAI/Ming-Image-0.2-Design`) had 49 GiB BF16 upstream repos, so I skipped the raw diffusers downloads and routed them to quantised ComfyUI paths instead.

## What actually ran on Apple Silicon

That left seven models to test live on the M5 Max (48 GB unified memory, macOS, PyTorch 2.15.0 MPS and `llama.cpp` b11429). Every single one passed:

| Model | Role | Size | Patch needed for Mac | Measured M5 Max result |
| --- | --- | --- | --- | --- |
| `OmniEVIE-4B` | Multimodal retrieval | 8.5 GB | `sdpa` fallback + `torchvision` | 2.38 s load, 35 ms encode, 4/4 top-1, 10.8 GiB total |
| `Hy-MT3` (`1.8B` + `30B-A3B`) | Translation (GGUF) | 1.3 + 18 GB | None (`llama.cpp`) | `1.8B` at 191.4 t/s; `30B-A3B` sharper localisation at 2.5 to 2.9 t/s |
| `TensorForger Steppe` | Latent upscaler | ~0.8 GB | None | 179 to 198 ms image (2x); 5.59 s video (33f to 65f) |
| `WhiteYC PixelMatte` (`PRX-7B`) | Alpha matting | 13 GB | 5-line CPU `float64` RoPE fix | 5.00 s for 1024x1024 matte, 16.1 GiB Metal peak |
| `Kandinsky ImageSR 2.0` | Image super-res | 7.6 GB | 2-file `cuda`/`mps` autocast fix | 1.90 s x2 (512 to 1024), 16.6 GiB Metal peak |
| `Kandinsky 6.0 VSR 2.0` | Video super-res | 16 GB | None (`diffusers 0.43.0`) | 16.98 s for 9 frames x2, 27.2 GiB Metal peak |
| `ABot-World 0.5 Iris 5B` | Interactive world model | 25.9 GiB | Optional Triton guards + MPS staging | 5.3 to 7.7 s/block at 720p; 1.05 s/block (~11.4 FPS) at 640x384 |

## Three patterns that kept repeating

First, **most "CUDA-only" errors on Apple Silicon are tiny guards, not architectural walls.** `OmniEVIE-4B` only needed `sdpa`. `PixelMatte` only hit `float64` inside a tiny cached RoPE table. `Kandinsky ImageSR 2.0` only checked `device.type == "cuda"` around `torch.autocast`. Even `ABot-World 0.5`, whose FAQ swore off anything outside Ubuntu + NVIDIA, already had `sdpa` in its attention module.

Second, **verify the hardware path when something feels slow.** `Hy-MT3-30B-A3B` ran at only 2.5 to 2.9 tokens/s in `llama.cpp` even with `-ngl 99`, pointing at a Metal MoE decode bottleneck while the dense 1.8B sibling flew at 191.4 t/s. And `ABot-World` silently left its 3D VAE on CPU for 30 minutes because an encoder-staging helper checked `device.type != "cuda"`.

Third, **keeping a clean "maybe one day" bucket saves real time.** Parking six out-of-envelope models with clear unblock triggers let seven runnable models finish full smoke tests, visual checks, and vault reports in a single afternoon.

Deep dives from the batch: [porting ABot-World 0.5 to Apple Silicon](/blog/post/abot-world-on-apple-silicon/), [local multimodal search with OmniEVIE-4B](/blog/post/local-multimodal-search-omnievie/), and [upscaling pixels vs latents on Apple Silicon](/blog/post/kandinsky-and-steppe-upscalers-on-mps/).

*Drafted with Antigravity from the 29 November Local AI Lab session, for me to edit.*
