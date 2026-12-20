#!/usr/bin/env python3
"""Build optimised, responsive derivatives of the authentic Renocon images.

Reads scripts/image-manifest.json, writes derivatives into public/images/
(WebP + JPEG tiers) and regenerates docs/CREDITS.md from the provenance
manifests in docs/provenance/. Source folders are only ever read.
"""
import csv
import json
import os
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / "scripts" / "image-manifest.json").read_text())
OUT = ROOT / MANIFEST["output_dir"]
SRC = Path(os.path.expanduser(MANIFEST["source_root"]))
CREDITS = ROOT / "docs" / "CREDITS.md"

PROVENANCE = ROOT / "docs" / "provenance" / "ASSET_SOURCES_pass2.csv"
PROVENANCE_PASS1 = ROOT / "docs" / "provenance" / "ASSET_SOURCES_pass1.csv"


def load_rows(path):
    with open(path, newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def find_source_row(rows, source_rel):
    """Match the pass-2 manifest row for a source file (by saved_file)."""
    for row in rows:
        if row["saved_file"].strip() == source_rel:
            return row
    # fall back: compare basename prefix before the hash suffix
    stem = Path(source_rel).stem.split("-")[0]
    for row in rows:
        if Path(row["saved_file"]).stem.split("-")[0] == stem:
            return row
    return None


def export_photo(item, rows):
    src_path = SRC / item["source"]
    im = Image.open(src_path)
    im = ImageOps.exif_transpose(im)
    if im.mode != "RGB":
        im = im.convert("RGB")
    master_w, master_h = im.size
    outputs = []

    for tier in item["widths"]:
        w = min(tier, master_w)  # never upscale
        if w == master_w and master_w > 2600:
            w = 2600
        h = round(master_h * w / master_w)
        resized = im.resize((w, h), Image.Resampling.LANCZOS) if w != master_w else im
        webp_name = f"{item['slug']}-{tier}.webp"
        jpg_name = f"{item['slug']}-{tier}.jpg"
        resized.save(OUT / webp_name, "WEBP", quality=MANIFEST["webp_quality"], method=6)
        resized.save(
            OUT / jpg_name,
            "JPEG",
            quality=MANIFEST["jpeg_quality"],
            optimize=True,
            progressive=True,
        )
        outputs.append(
            {
                "tier": tier,
                "file": webp_name,
                "alt_file": jpg_name,
                "width": w,
                "height": h,
            }
        )
        print(f"  {webp_name:44s} {w}x{h}  {os.path.getsize(OUT / webp_name)//1024:>5d} KB webp")
    return {"master": (master_w, master_h), "outputs": outputs}


def export_logo(item):
    src_path = SRC / item["source"]
    im = Image.open(src_path).convert("RGBA")
    bbox = im.getbbox()  # trims fully transparent padding only
    trimmed = im.crop(bbox)
    master_w, master_h = trimmed.size
    outputs = []
    for w in item["widths"]:
        w = min(w, master_w)
        h = round(master_h * w / master_w)
        resized = trimmed.resize((w, h), Image.Resampling.LANCZOS)
        name = f"{item['slug']}-{w}.png"
        resized.save(OUT / name, "PNG", optimize=True)
        outputs.append({"tier": w, "file": name, "width": w, "height": h})
        print(f"  {name:44s} {w}x{h}  {os.path.getsize(OUT / name)//1024:>5d} KB png")

    # Favicon: emblem band (upper roof/R mark) of the same artwork, centred square.
    icon_band = trimmed.crop((0, 0, master_w, int(master_h * 0.62)))
    ib = icon_band.getbbox()
    icon = icon_band.crop(ib)
    side = max(icon.size) + int(max(icon.size) * 0.08)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(icon, ((side - icon.width) // 2, (side - icon.height) // 2), icon)
    for px, name in ((64, "favicon-64.png"), (180, "favicon-180.png")):
        canvas.resize((px, px), Image.Resampling.LANCZOS).save(ROOT / "public" / name, "PNG", optimize=True)
        print(f"  {'public/' + name:44s} {px}x{px}")
    return {"master": (master_w, master_h), "outputs": outputs}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rows = load_rows(PROVENANCE)
    rows_p1 = load_rows(PROVENANCE_PASS1)
    credits = [
        "# Image Credits & Provenance",
        "",
        "Every photograph and logo derivative in `public/images/` is generated from the",
        "authentic Renocon asset collection at `~/renocon-assets-pass2/` (never modified).",
        "Manifests: `docs/provenance/ASSET_SOURCES_pass2.csv` (primary),",
        "`docs/provenance/ASSET_SOURCES_pass1.csv` (supplementary titles).",
        "",
        "Images marked with the Wix media host were downloaded from pages on",
        "`https://www.renocon.biz/` that serve Renocon's public project photography.",
        "No stock or third-party imagery is used on the site.",
        "",
        "| Output slug | Source file (`~/renocon-assets-pass2/…`) | Master | Manifest title / alt | Manifest category | Source page | Original image URL | Derivatives | Usage on site |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for item in MANIFEST["images"]:
        print(f"[{item['slug']}]")
        if item.get("kind") == "logo":
            info = export_logo(item)
        else:
            info = export_photo(item, rows)
        row = find_source_row(rows, item["source"])
        row_p1 = find_source_row(rows_p1, item["source"]) if not row else None
        alt = (row or row_p1 or {}).get("alt_or_title", "") or "—"
        cat = (row or row_p1 or {}).get("category", "") or "—"
        page = (row or row_p1 or {}).get("source_page", "") or "—"
        url = (row or {}).get("source_image_url", "") or "—"
        files = ", ".join(f"`{o['file']}`" for o in info["outputs"])
        credits.append(
            f"| `{item['slug']}` | `{item['source']}` | {info['master'][0]}×{info['master'][1]} | "
            f"{alt} | {cat} | {page} | {url} | {files} | {'; '.join(item['usage'])} |"
        )
    credits += [
        "",
        "## Brand red",
        "",
        "Sampled directly from the original logo artwork: `#E5322C` (most common opaque",
        "red pixel value `rgb(229, 50, 45)`), used for the site's signature accent.",
        "",
        "## Excluded from page imagery",
        "",
        "- `other/nsplsh_7bb9672350f54795ab68958c2fdd5fac…` (red door) — manifest credit",
        "  names third-party photographer Markus Winkler; not Renocon project work.",
        "- `other/ad1b74d4a715447981a9a22350c402ed…` (rocking horse) — 600×600 cut-out.",
        "- 20 px social icons and pass-1 thumbnail duplicates.",
        "",
    ]
    CREDITS.write_text("\n".join(credits), encoding="utf-8")
    print(f"\nWrote {CREDITS.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
