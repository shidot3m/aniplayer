# 35. Upscale ships four Anime4K presets, retiring Mode C and Mode C+A

Date: 2026-12-23

Status: accepted ([#119](https://github.com/shidot3m/aniplayer/issues/119))

Supersedes: the six-preset decision of [ADR 0015](0015-anime4k-as-a-webgpu-renderer.md).

## Context

[ADR 0015](0015-anime4k-as-a-webgpu-renderer.md) mapped Settings' preset list one-to-one onto the six pipelines `anime4k-webgpu@1.0.0` exports: ModeA, ModeAA, ModeB, ModeBB, ModeC, ModeCA. Mode C and Mode C+A are the deep-denoise pair, described in the product as the choice for old anime, DVD rips and 480p - sources below the catalog's 1080p H.264 ceiling ([ADR 0013](0013-hls-only-delivery-drops-bittorrent.md)). Every offered preset is a persisted Setting that must stay consistent across the menu, the hotkey table, the renderer map, GLOSSARY, ADRs and tests, so a pipeline the product no longer aims at keeps paying for itself in surface.

The pinned package still exports all six pipelines; the question is which ones the upscale offers.

## Decision

- **The upscale offers exactly Mode B (HQ), Mode B+B (HQ), Mode A (HQ) and Mode A+A (HQ), plus off.** Mode C and Mode C+A leave `ANIME4K_PRESETS`, the renderer's `PRESET_MAP` and the preset hotkeys, which become Shift+1..4.
- **A stored preset naming a retired mode resolves to the default, Mode A+A (HQ).** `settingsSchema` validates `anime4k_preset` against `ANIME4K_PRESETS` and falls back for anything not in it, so retiring a name is the same path as any unknown name - no migration code, and no preference that addresses a filter the renderer cannot build.
- **The renderer keeps its fallback, not a Mode C alias.** `resolvePresetPipeline` answers any unknown name with the default pipeline, so a stale value held in memory cannot reach a retired constructor either.

## Considered options

- **Keep all six, because the package ships them** - rejected: the two extra entries only serve sub-1080p sources the catalog no longer delivers, and each one widens every surface that must agree on the preset set.
- **Migrate a saved Mode C to Mode B or B+B, the closest denoise presets** - rejected: it guesses what the user meant and makes a stored value select something they never chose; the established rule for a name that no longer exists is the default.
- **Drop the pipelines but keep the names as aliases** - rejected: an alias is the `Mode Fast (APU)` mistake ADR 0015 already removed - a menu entry that promises a filter the renderer does not run.

## Consequences

- A preference saved as Mode C or Mode C+A comes back as Mode A+A (HQ) on the next read; nothing breaks and no black frame appears.
- Shift+5 and Shift+6 no longer select a preset; the hotkey hint in Settings says Shift+1..4.
- `anime4k-webgpu` still ships ModeC and ModeCA in its bundle, but the app does not import them, so they are not in the pipeline graph the renderer builds.
- GLOSSARY already names four modes and calls C/C+A retired; ADR 0015's status points here for the preset set.
