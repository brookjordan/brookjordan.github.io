# Upscaling pixels vs upscaling latents on Apple Silicon

![Split macro photograph of a brass watch movement transitioning from soft blur through a glass lens to razor-sharp focus](https://assets.brook.dev/blog/2026-11-29/banner-upscalers-pixels-vs-latents.webp)

Three upscalers and one alpha-matting model landed in my 29 November intake batch: `TensorForger Steppe`, `Kandinsky ImageSR 2.0`, `Kandinsky 6.0 Video SR 2.0`, and `WhiteYC PixelMatte`. Running them back to back on an M5 Max made the difference between pixel-space and latent-space post-processing very clear.

## Latent-space upscaling: TensorForger Steppe

`Steppe` (`ComfyUI-Steppe`, MIT licence) is a 200M-parameter single-step model that upscales diffusion latents directly before VAE decode. It ran in BF16 on MPS with zero code changes:

- **`steppe_flux_2_200M_1step`** (2x spatial, 512 to 1024): **197.8 ms**, 1.07 GiB Metal driver memory.
- **`steppe_wan_2_1_200M_1step`** (image 2x spatial, 512 to 1024): **179.2 ms**, 1.07 GiB Metal driver memory.
- **`steppe_wan_2_1_200M_1step`** (video 2x spatial and 2x temporal, 33 frames at 480x832 to 65 frames at 960x1664): **5.59 s**, 5.90 GiB Metal driver memory.

Under 200 milliseconds for an image and 5.6 seconds to double both the resolution and frame count of a 33-frame video clip is hard to beat. The catch is coupling: a latent upscaler only works inside the matching generator's latent space (FLUX.2 or Wan 2.1), so it cannot clean up an arbitrary MP4 or PNG from outside the pipeline.

## Pixel-space super-resolution: Kandinsky 2.0

When you have finished pixels from anywhere, you need a pixel-space model. Both Kandinsky 2.0 models ran well on the M5 Max, with a very different memory and latency profile from Steppe:

- **`Kandinsky ImageSR 2.0`** (7.6 GB, MIT pipeline + Apache 2.0 FLUX.1-schnell VAE): upstream `kandinsky-image-sr==1.1.1` raised `ValueError` because two files checked `device.type == "cuda"` around BF16 autocast. Allowing `("cuda", "mps")` fixed it. Warmed runs took **2.08 s** for x1 enhancement (`512x512`) and **1.90 s** for x2 super-resolution (`512x512` to `1024x1024`) at **16.6 GiB** Metal driver peak. Typography and thin chart lines stayed sharp with no tiling seams.
- **`Kandinsky 6.0 Video SR 2.0`** (16 GB, MIT, distilled 2-step via `diffusers==0.43.0`): ran with zero patches. Nine frames from `384x256` to `768x512` took **16.98 s** (~1.89 s/frame) and peaked at **27.19 GiB** Metal driver memory.

The video SR memory footprint comes with a warning. Without `torch.compile()`, PyTorch runs `flex_attention` eagerly and materialises the full attention matrix. Nine frames fit comfortably in 48 GB, but longer clips or higher targets will need chunking or tiling.

## Bonus pixel-space tool: WhiteYC PixelMatte

`PixelMatte` (`PRX-7B`, 13 GB, Apache 2.0) takes an image and a trimap and outputs a clean alpha matte in a single step. Upstream already wired `--device mps` in `infer.py`, and only tripped on `torch.arange(..., dtype=torch.float64)` inside `rope_table()`. Computing that tiny table on CPU in `float64` and casting `.float().to("mps")` took five lines.

Result: **5.00 s** for a `1024x1024` matte at **16.09 GiB** Metal peak, separating 2-pixel hair strands cleanly against a bright sky with no haloing.

## Where each one fits

| Model | Space | Time on M5 Max | Metal driver peak | Best use |
| --- | --- | --- | --- | --- |
| `Steppe` (200M) | Latent | 0.18 to 0.20 s image / 5.59 s 65f video | 1.1 to 5.9 GiB | Inside FLUX.2 and Wan 2.1 ComfyUI graphs |
| `Kandinsky ImageSR 2.0` | Pixel | 1.90 s (512 to 1024) | 16.6 GiB | Arbitrary finished PNGs, UI screenshots, charts |
| `Kandinsky 6.0 VSR 2.0` | Pixel | 16.98 s (9f, 2x) | 27.2 GiB | Short rendered clips needing pixel-level cleanup |
| `PixelMatte PRX-7B` | Pixel | 5.00 s (1024x1024) | 16.1 GiB | High-precision alpha cutouts with fine hair |

Related posts from the same afternoon: [six local models in one afternoon](/blog/post/six-local-models-one-afternoon/), [porting ABot-World 0.5 to Apple Silicon](/blog/post/abot-world-on-apple-silicon/), and [local multimodal search with OmniEVIE-4B](/blog/post/local-multimodal-search-omnievie/).

*Drafted with Antigravity from the 29 November Local AI Lab session, for me to edit.*
