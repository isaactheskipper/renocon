# Renocon Homepage — Image Selection & Optimisation Plan

All imagery is sourced from the authentic Renocon asset collection at
`~/renocon-assets-pass2/` (full-resolution pass). The pass-1 collection
(`~/renocon-assets/`) contains only thumbnails and was not used for page imagery.
Source files are never modified, moved or deleted.

Manifest provenance is preserved verbatim in `docs/provenance/`:
- `ASSET_SOURCES_pass2.csv` — 38 rows, the manifest for every image used below
- `ASSET_SOURCES_pass1.csv` — 41 rows, original extraction manifest
- `crawl_summary_pass1.json`, `crawl_summary_pass2.json`

## Selection criteria

- Original, full-resolution files from pass 2 only (1300–6720 px masters).
- Genuine Renocon project / site photography sourced from `https://www.renocon.biz`
  and `https://www.renocon.biz/kitchens`.
- No invented project names, clients, locations or categories. Titles used on the
  site are literal descriptions of what each photograph shows, paired with the
  verified service/category name from the manifest or the public site.
- Third-party look-ups excluded from page imagery:
  - `other/nsplsh_…` red door — manifest credit "Image by Markus Winkler" (stock)
  - `other/ad1b74…` rocking horse — 600×600 product cut-out, too small
  - 20 px social icons, low-res pass-1 duplicates
- Imagery for Hotels / Healthcare / Residential / Doors does **not** exist in
  the collection and is not substituted with stock.

## Selected imagery

| # | Output slug | Source file (under `~/renocon-assets-pass2/`) | Master size | Manifest title / category | Use on homepage |
|---|---|---|---|---|---|
| 1 | `lounge-timber-panelling` | `other/f90dc4_2c941539933847bdb77602c26137865c-mv2_d_2387_1936_s_2-092bcf8797.jpg` | 2387×1936 | 20171004_110701_edited.jpg / other | Hero dominant photograph |
| 2 | `joinery-alcove` | `other/1742fb84cf1941f6b08f7ec266591e65-631f4ef18a.jpg` | 6720×4480 | Modern Design Workspace / commercial (pass 1) | About panel photograph; Bespoke Furniture service preview |
| 3 | `white-kitchen-island` | `kitchens/609edc25e134456c8f42f49c954d5e13-724d53ba33.jpg` | 4288×2848 | Minimalistic Kitchen / kitchens | Selected Projects — featured default ("White handleless kitchen") |
| 4 | `open-plan-workspace` | `interior-fitouts/1a3207eb2cb24dc586e95fd184aaffbe-ed977b853f.jpg` | 6720×4480 | Urban Modern Interior Design / interior-fitouts | Selected Projects ("Open-plan workspace"); Interior Fit-outs preview |
| 5 | `open-plan-office` | `office-furniture/19f986b36a694d7d87c4202682391c66-5aa4937da1.jpg` | 4928×3264 | Open Plan Office / office-furniture | Selected Projects ("Open-plan office"); Office Furniture preview |
| 6 | `fitted-wardrobe` | `wardrobes/68b82084ddfa4987aa7ffe3e1d0847f0-b5e9827cb5.jpg` | 5635×3840 | Well Organized Closet / wardrobes | Selected Projects ("Fitted wardrobe"); Wardrobes preview; Craftsmanship detail |
| 7 | `sculpted-wall-panels` | `other/e6bfc3ec5e0945a597db5b89463a6e97-ef2e5759cf.jpg` | 3500×2335 | Design Concrete / other | Selected Projects ("Sculpted wall panels"); CNC Services preview; Craftsmanship primary |
| 8 | `reception-desk` | `office-furniture/f90dc4_2e31fdb696f5484ba9e41dfe81652846-mv2-614b3fa61d.jpg` | 1388×1041 | reception.jpg / office-furniture | Selected Projects ("Reception desk & joinery") |
| 9 | `workspace-kitchen` | `kitchens/765643c2508c46b28919f8449811f2d7-9c66f5d6b3.jpg` | 6720×4480 | Modern Kitchen in Workspace / kitchens | Kitchens service preview |
| 10 | `childrens-room` | `childrens-furniture/53c2dd0221674b2b83d411c09fa2419b-940b669b4e.jpg` | 3081×2187 | Children's Room / childrens-furniture | Children's Furniture & Toys preview |
| 11 | `kitchen-peninsula` | `kitchens/f90dc4_55b246d83fa946e4a3c2361435ac7851-mv2-be913771c2.jpg` | 4032×3024 | (untitled) / kitchens | Craftsmanship detail |
| 12 | `logo-renocon` | `other/f90dc4_3bc0cff9a5084e2ea1b52ad224075426-mv2-458dc1aaac.png` | 5000×3334 RGBA | RENOCON.png / other | Original logo — header/footer (transparent, trimmed, never redrawn) |

Brand red sampled from the logo pixels: **#E5322C** (most common opaque red
`rgb(229, 50, 45)`; the brief's `#E3322C` approximation is within rounding).

## Card / section allocation summary

- **Header / footer logo:** original `RENOCON.png` trimmed to its alpha bounding
  box and exported as transparent PNG at 240 / 480 / 720 px widths. The emblem
  band of the same artwork is cropped for the favicon; the wordmark is not
  redrawn or re-lettered.
- **Hero:** `lounge-timber-panelling` (warm timber, glazing, armchairs) — matches
  the cream/charcoal/red editorial palette.
- **About:** `joinery-alcove` (oak joinery, shelving, built-in seating).
- **Selected Projects (6 slides):** `white-kitchen-island` (default),
  `open-plan-workspace`, `open-plan-office`, `fitted-wardrobe`,
  `sculpted-wall-panels`, `reception-desk`.
- **Services hover/focus/tap previews (7 rows):** Kitchens → `workspace-kitchen`;
  Wardrobes → `fitted-wardrobe`; CNC Services → `sculpted-wall-panels`;
  Office Furniture → `open-plan-office`; Interior Fit-outs → `open-plan-workspace`;
  Children's Furniture & Toys → `childrens-room`; Bespoke Furniture → `joinery-alcove`.
- **Craftsmanship:** primary `sculpted-wall-panels`, details `kitchen-peninsula`
  and `fitted-wardrobe`.
- **Enquiry/Footer:** typography only (no photographic imagery in the reference).

## Optimisation pipeline

Script: `scripts/optimise_images.py` (reads `scripts/image-manifest.json`,
source directory defaults to `~/renocon-assets-pass2`). It is deterministic and
idempotent, writing only into `public/images/`.

- EXIF orientation applied (`ImageOps.exif_transpose`); colour converted to sRGB
  RGB; metadata stripped.
- Downscaled with Lanczos resampling; never upscaled beyond the master width.
- Width tiers per image: **720 / 1280 / 1920 px** (reception desk capped at
  **640 / 1280 px** from its 1388 px master).
- Formats: **WebP** (quality 80, method 6) primary + **JPEG** (quality 82,
  progressive, optimised) fallback via `<picture>`.
- Widths/height attributes and `sizes` on every `<img>` to prevent layout shift;
  hero/about/first gallery image eager + `fetchpriority="high"`, everything else
  `loading="lazy" decoding="async"`.
- Self-hosted fonts (Fraunces variable serif, DM Sans variable sans) as WOFF2
  with `font-display: swap` — no runtime requests to third-party CDNs.
- `docs/CREDITS.md` generated alongside the images maps every output slug to its
  source file, manifest row, category, source page and original image URL.

## Expected output size

12 image groups → ~70 derivative files, roughly 8–15 MB total in
`public/images/` including both formats and the logo tiers.
