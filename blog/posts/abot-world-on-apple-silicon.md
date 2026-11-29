# Porting ABot-World 0.5 to Apple Silicon, from 0.2 to 11 FPS

![Sunlit redwood forest trail with subtle interactive wireframe overlay](https://assets.brook.dev/blog/2026-11-29/banner-abot-world-apple-silicon.webp)

The `ABot-World 0.5` FAQ says Linux Ubuntu 22.04 and NVIDIA CUDA. Its `requirements.txt` pins `xformers`, `flash-attention`, and `SageAttention`, and its README cites Triton kernels for RoPE and normalisation. On a first pass, I filed `acvlab/ABot-World-0-5-5B-Iris` as blocked on the runtime: the 25.91 GiB weights fit in 48 GB of unified memory, so I assumed the CUDA stack ruled out the Mac.

I went back and read the source instead of trusting the README. People always find a way to run these models on Apple Silicon, and half the time the hard blocker in the docs is just an optional fast path.

## What the source code actually required

A clone of `amap-cvlab/ABot-World` (`bb5303eb`) settled it in five minutes:

- `xformers` is in `requirements.txt` and never imported anywhere under `abot_world/`.
- `wan/modules/attention.py` already has a pure PyTorch `sdpa` fallback when `sla_triton`, `sageattention`, and `flash_attn` are absent. Only two top-level Triton imports needed a `try/except` guard.
- The Triton `helios_kernels` are optional monkey-patches in `utils/inference_loader.py`. Skip them and the underlying PyTorch Wan2.2 norms and RoPE stay intact.
- FP8 Triton quantisation sits behind `use_fp8_gemm`. Setting it to `false` runs straight BF16.

The rest was ordinary MPS porting: guarding `torch.cuda.*` calls across the pipeline and switching `float64`/`complex128` RoPE tables to `float32`/`complex64` on MPS.

## The 30-minute CPU trap

The first 720p smoke test did not crash. It sat at 100% CPU for half an hour with zero GPU activity. Sampling the process showed `slow_conv3d_forward_cpu<BFloat16>` grinding through `Wan2.2_VAE`.

The culprit was two lines in `utils/image_encoder_staging.py` and `utils/text_encoder_staging.py`:

```python
if target.type != "cuda":
    return
```

Because `mps` is not `cuda`, the staging helper returned early and silently left the 3D VAE on the CPU. Allowing `("cuda", "mps")` fixed it immediately and dropped startup encoding to under a minute.

## 720p on the M5 Max

With those patches in place and zero CUDA or Triton packages installed, `stream_cli` ran native 720p (`1280x704`) BF16 with `FantasyDecoder` on the M5 Max:

<figure>
  <video controls playsinline loop muted preload="metadata" poster="https://assets.brook.dev/blog/2026-11-29/abot-world-720p-poster.webp">
    <source src="https://assets.brook.dev/blog/2026-11-29/abot-world-720p-mps.mp4" type="video/mp4">
  </video>
  <figcaption>ABot-World 0.5 Iris 5B at native 720p (1280x704), 4 denoising steps, BF16 on M5 Max MPS. 37 frames generated with --keys W.</figcaption>
</figure>

The first three blocks took 6.75 s (9 frames), 5.28 s (12 frames, about 2.27 FPS diffusion), and 7.71 s (12 frames). The forest lighting, foliage, hat, and backpack held together cleanly as the hiker walked forward down the trail.

Then I fired up the Gradio interactive web client, translated its labels from Chinese to English, and tried steering it live with `WASD` and `IJKL`. At native 720p, it was not playable. As the sliding KV cache grew out to its default 21 latent frames (`local_attn_size: 21`), block times stretched to ~20 s. Because the Gradio streamer paces each 12-frame block evenly over the previous block's duration, the viewport slowed to roughly one frame every few seconds.

## Dropping to 640x384 and 2 steps

In a DiT, halving width and height cuts tokens per frame by nearly 4x, and self-attention over the KV cache scales quadratically with tokens. I wrote a fast MPS overlay (`configs/iris/mps_fast.yaml`) with three changes:

- Resolution: `640x384` (`24x40` latents instead of `44x80`).
- Denoising steps: 2 (`[1000, 500]`) instead of 4.
- Sliding KV window: `local_attn_size: 9` instead of 21.

<figure>
  <video controls playsinline loop muted preload="metadata" poster="https://assets.brook.dev/blog/2026-11-29/abot-world-640x384-poster.webp">
    <source src="https://assets.brook.dev/blog/2026-11-29/abot-world-640x384-fast-mps.mp4" type="video/mp4">
  </video>
  <figcaption>ABot-World 0.5 Iris 5B fast MPS preset (640x384, 2 steps, local_attn_size=9). 73 frames on M5 Max MPS at ~11.4 FPS steady-state diffusion.</figcaption>
</figure>

| Block | Frames | Diffusion time | Effective diffusion FPS |
| --- | --- | --- | --- |
| Block 0 (warmup) | 9 | 6.24 s | 1.4 FPS |
| Block 1 | 12 | 1.01 s | 11.9 FPS |
| Block 2 | 12 | 1.06 s | 11.4 FPS |
| Block 3 | 12 | 1.06 s | 11.3 FPS |
| Block 4 | 12 | 1.11 s | 10.8 FPS |
| Block 5 | 12 | 1.05 s | 11.4 FPS |

Steady-state diffusion jumped to ~11.4 FPS with no slowdown across blocks 1 to 5, and the 73-frame clip stayed coherent. Playing it in the Gradio UI still has a rhythmic pause-and-glide feel: the streamer emits 12 frames at a time and pauses whenever `FantasyDecoder` and WebP/H.264 encoding push a block past the previous block's budget. Even with that hiccup, steering a 5B interactive world model live on a laptop GPU with no CUDA in sight is a much better outcome than trusting the FAQ.

More from the same 29 November sprint: [six local models in one afternoon](/blog/post/six-local-models-one-afternoon/), [local multimodal search with OmniEVIE-4B](/blog/post/local-multimodal-search-omnievie/), and [upscaling pixels vs latents on Apple Silicon](/blog/post/kandinsky-and-steppe-upscalers-on-mps/).

*Drafted with Antigravity from the 29 November Local AI Lab session, for me to edit.*
