#!/usr/bin/env python3
"""Cut crisp, tightly trimmed RGBA WebP sprites from the Cantonese comic sprite sheet.

Pure Python + Pillow (zero extra dependencies).
Outputs:
  - public/assets/sprites/<key>.webp
  - public/assets/manifest.json
  - /tmp/sprite-contact-sheet.png (for visual QA on dark espresso + light checkerboard)
"""

from __future__ import annotations

import json
import os
import sys
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw, ImageFont

DEFAULT_SOURCE = (
    "/Users/yang/.gemini/antigravity/brain/7c0c2872-4419-4170-a9b2-f5b839140070/"
    ".user_uploaded/media_1797928226755_da8dbb35.jpg"
)
BG_RGB = (248, 244, 233)
PAD = 2

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SPRITES_DIR = PROJECT_ROOT / "public" / "assets" / "sprites"
MANIFEST_PATH = PROJECT_ROOT / "public" / "assets" / "manifest.json"
CONTACT_SHEET_PATH = Path("/tmp/sprite-contact-sheet.png")


@dataclass(frozen=True)
class SpriteSpec:
    key: str
    box: tuple[int, int, int, int]  # (x0, y0, x1, y1) in source sheet coords
    # Optional rectangles (sheet coords) filled with BG_RGB before flood-fill
    exclude_rects: tuple[tuple[int, int, int, int], ...] = ()
    # Optional extra BFS seed points (sheet coords) for unmistakable enclosed background holes
    hole_seeds: tuple[tuple[int, int], ...] = ()
    # Minimum connected component area (pixels) to keep besides largest component
    min_component_area: int = 12
    # Slightly relax flood-fill thresholds for specific sprites (e.g. faint wispy smoke)
    bg_l1: int = 44
    bg_sat: int = 34
    # Post-processing hook name
    special: Optional[str] = None
    # Note: optional label for contact sheet
    group: str = ""
    extra: dict = field(default_factory=dict)


SPECS: list[SpriteSpec] = [
    # --- Row 1: HUD & Upgrades (5) ---
    SpriteSpec(
        key="hud_calendar",
        box=(20, 48, 102, 138),
        special="blank_calendar_digit",
        group="hud",
    ),
    SpriteSpec(
        key="upgrade_stone_mill",
        box=(458, 46, 530, 137),
        group="upgrade",
    ),
    SpriteSpec(
        key="upgrade_copper_tray",
        box=(536, 62, 616, 136),
        group="upgrade",
    ),
    SpriteSpec(
        key="upgrade_head_soy",
        box=(628, 62, 688, 135),
        group="upgrade",
    ),
    SpriteSpec(
        key="upgrade_arcade_fan",
        box=(704, 52, 768, 135),
        exclude_rects=((690, 50, 709, 120),),
        group="upgrade",
    ),
    # --- Row 2: Customers & Events (9) ---
    SpriteSpec(
        key="cust_grandpa",
        box=(16, 212, 92, 310),
        group="customer",
    ),
    SpriteSpec(
        key="cust_auntie",
        box=(98, 206, 165, 310),
        group="customer",
    ),
    SpriteSpec(
        key="cust_office",
        box=(170, 206, 236, 310),
        group="customer",
    ),
    SpriteSpec(
        key="cust_student",
        box=(236, 218, 297, 310),
        group="customer",
    ),
    SpriteSpec(
        key="cust_girl",
        box=(298, 208, 357, 310),
        group="customer",
    ),
    SpriteSpec(
        key="cust_landlady",
        box=(357, 208, 440, 309),
        # Exclude "收租啦!" and its speech tick while preserving hair curlers + smoke
        exclude_rects=(
            (412, 206, 445, 227),
            (415, 227, 424, 236),
        ),
        min_component_area=8,
        group="customer",
    ),
    SpriteSpec(
        key="cust_runner",
        box=(452, 210, 517, 307),
        # Exclude top-right speech quote edge and diagonal speech tick
        exclude_rects=(
            (511, 208, 520, 245),
        ),
        min_component_area=8,
        group="customer",
    ),
    SpriteSpec(
        key="event_roach_crawl",
        box=(519, 242, 586, 306),
        min_component_area=8,
        group="event",
    ),
    SpriteSpec(
        key="event_roach_fly",
        box=(574, 221, 629, 267),
        # Keep clear of the big crawling roach's antenna tip on lower-left
        exclude_rects=((573, 256, 586, 268),),
        min_component_area=8,
        group="event",
    ),
    # --- Row 3: Boss Mascot & Scraper (5) ---
    SpriteSpec(
        key="chef_idle",
        box=(16, 382, 85, 469),
        group="chef",
    ),
    SpriteSpec(
        key="chef_cook",
        box=(88, 382, 169, 469),
        group="chef",
    ),
    SpriteSpec(
        key="chef_proud",
        box=(167, 382, 245, 469),
        # Exclude "掂晒啦" + speech tick, and tiny scraper tip from chef_cook on left
        exclude_rects=(
            (216, 380, 247, 415),
            (165, 418, 172, 444),
        ),
        group="chef",
    ),
    SpriteSpec(
        key="chef_sweat",
        box=(312, 382, 388, 469),
        # Exclude stray "味!" fragment from neighbor chef_proud on top-left
        exclude_rects=((310, 380, 326, 405),),
        # Sweat drops are tiny detached components (~4-10px); keep them!
        min_component_area=3,
        group="chef",
    ),
    SpriteSpec(
        key="tool_scraper",
        box=(450, 405, 492, 456),
        group="tool",
    ),
    # --- Row 4: Steamer Trays (4) ---
    SpriteSpec(
        key="tray_empty",
        box=(209, 535, 297, 597),
        group="tray",
    ),
    SpriteSpec(
        key="tray_pouring",
        box=(300, 513, 388, 597),
        group="tray",
    ),
    SpriteSpec(
        key="tray_batter",
        box=(391, 535, 479, 597),
        group="tray",
    ),
    SpriteSpec(
        key="tray_burnt",
        box=(724, 623, 818, 675),
        # Keep smoke wisps above the tray
        min_component_area=4,
        group="tray",
    ),
    # --- Row 5: Plates & Plated Rolls (6) ---
    SpriteSpec(
        key="plate_empty",
        box=(20, 772, 92, 821),
        group="plate",
    ),
    SpriteSpec(
        key="plate_plain",
        box=(164, 772, 235, 820),
        group="plate",
    ),
    SpriteSpec(
        key="plate_sauced_scallion",
        box=(304, 772, 374, 820),
        group="plate",
    ),
    SpriteSpec(
        key="plate_sauced_nosc",
        box=(374, 772, 443, 819),
        group="plate",
    ),
    SpriteSpec(
        key="plate_egg_meat",
        box=(513, 772, 582, 820),
        group="plate",
    ),
    SpriteSpec(
        key="plate_meat_lettuce",
        box=(582, 771, 651, 819),
        group="plate",
    ),
    # --- Row 6: Countertop Tools & Ingredients (8) ---
    SpriteSpec(
        key="tool_batter",
        box=(22, 885, 98, 974),
        group="tool",
    ),
    SpriteSpec(
        key="tool_egg",
        box=(100, 888, 193, 974),
        # Inner gap of the wicker basket handle arch (cream background)
        hole_seeds=((132, 902),),
        group="tool",
    ),
    SpriteSpec(
        key="tool_meat",
        box=(201, 898, 286, 974),
        group="tool",
    ),
    SpriteSpec(
        key="tool_lettuce",
        box=(285, 898, 366, 974),
        group="tool",
    ),
    SpriteSpec(
        key="tool_scallion",
        box=(368, 912, 431, 974),
        group="tool",
    ),
    SpriteSpec(
        key="tool_sauce",
        box=(438, 892, 509, 974),
        # Inner gap of teapot handle (right) and between spout & body (left)
        hole_seeds=((498, 932), (456, 936)),
        group="tool",
    ),
    SpriteSpec(
        key="tool_slipper",
        box=(651, 902, 728, 974),
        # Both slippers are separate components
        min_component_area=20,
        group="tool",
    ),
    SpriteSpec(
        key="tool_trash",
        box=(732, 888, 787, 974),
        group="tool",
    ),
    # --- Row 7: Scene Decor & FX (2) ---
    SpriteSpec(
        key="decor_signboard",
        box=(306, 1044, 408, 1110),
        group="decor",
    ),
    SpriteSpec(
        key="fx_slap_burst",
        box=(641, 1077, 688, 1118),
        # Keep the 3 motion lines at top-right of the yellow burst
        min_component_area=5,
        group="fx",
    ),
]


def is_bg_pixel(r: int, g: int, b: int, l1_thresh: int, sat_thresh: int) -> bool:
    d1 = abs(r - BG_RGB[0]) + abs(g - BG_RGB[1]) + abs(b - BG_RGB[2])
    sat = max(r, g, b) - min(r, g, b)
    return d1 <= l1_thresh and sat <= sat_thresh


def blank_calendar_digit(img_rgb: Image.Image, box: tuple[int, int, int, int]) -> None:
    """Cleanly erase the static '1' digit inside hud_calendar's white paper area."""
    x0, y0, _, _ = box
    px = img_rgb.load()
    w, h = img_rgb.size
    # Sheet-coordinate rectangle covering the dark '1' digit with clean margins
    dx0, dy0, dx1, dy1 = 53 - x0, 88 - y0, 74 - x0, 119 - y0
    left_sample_x = max(0, dx0 - 4)
    right_sample_x = min(w - 1, dx1 + 4)

    for y in range(max(0, dy0), min(h, dy1 + 1)):
        # Take median of a tiny vertical strip on left and right paper margins
        left_px = px[left_sample_x, y]
        right_px = px[right_sample_x, y]
        span = max(1, right_sample_x - left_sample_x)
        for x in range(max(0, dx0), min(w, dx1 + 1)):
            t = (x - left_sample_x) / span
            r = int(round(left_px[0] * (1.0 - t) + right_px[0] * t))
            g = int(round(left_px[1] * (1.0 - t) + right_px[1] * t))
            b = int(round(left_px[2] * (1.0 - t) + right_px[2] * t))
            px[x, y] = (r, g, b)


def cut_one_sprite(src: Image.Image, spec: SpriteSpec) -> Image.Image:
    x0, y0, x1, y1 = spec.box
    crop = src.crop((x0, y0, x1, y1)).convert("RGB")

    # Mask out adjacent caption text/debris BEFORE padding & flood-fill
    if spec.exclude_rects:
        draw = ImageDraw.Draw(crop)
        for rx0, ry0, rx1, ry1 in spec.exclude_rects:
            draw.rectangle((rx0 - x0, ry0 - y0, rx1 - x0, ry1 - y0), fill=BG_RGB)

    if spec.special == "blank_calendar_digit":
        blank_calendar_digit(crop, spec.box)

    cw, ch = crop.size
    pw, ph = cw + PAD * 2, ch + PAD * 2
    padded = Image.new("RGB", (pw, ph), BG_RGB)
    padded.paste(crop, (PAD, PAD))
    px = padded.load()

    # Step 1: Exterior BFS flood-fill from the entire 2px border (plus explicit hole seeds)
    visited = bytearray(pw * ph)
    queue: deque[tuple[int, int]] = deque()

    def try_seed(sx: int, sy: int) -> None:
        if sx < 0 or sy < 0 or sx >= pw or sy >= ph:
            return
        idx = sy * pw + sx
        if visited[idx]:
            return
        r, g, b = px[sx, sy]
        if is_bg_pixel(r, g, b, spec.bg_l1, spec.bg_sat):
            visited[idx] = 1
            queue.append((sx, sy))

    for x in range(pw):
        try_seed(x, 0)
        try_seed(x, ph - 1)
    for y in range(1, ph - 1):
        try_seed(0, y)
        try_seed(pw - 1, y)

    for hsx, hsy in spec.hole_seeds:
        try_seed(hsx - x0 + PAD, hsy - y0 + PAD)

    while queue:
        cx, cy = queue.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < pw and 0 <= ny < ph:
                idx = ny * pw + nx
                if not visited[idx]:
                    r, g, b = px[nx, ny]
                    if is_bg_pixel(r, g, b, spec.bg_l1, spec.bg_sat):
                        visited[idx] = 1
                        queue.append((nx, ny))

    # Build initial RGBA buffer: exterior bg -> alpha 0, everything else -> alpha 255
    rgba = padded.convert("RGBA")
    apx = rgba.load()
    for y in range(ph):
        row_off = y * pw
        for x in range(pw):
            if visited[row_off + x]:
                apx[x, y] = (0, 0, 0, 0)

    # Step 2: 2-pass fringe feathering + color un-premultiplication against BG_RGB
    br, bg_c, bb = BG_RGB
    ext_dist = [99] * (pw * ph)
    fq: deque[tuple[int, int]] = deque()
    for y in range(ph):
        row_off = y * pw
        for x in range(pw):
            if visited[row_off + x]:
                ext_dist[row_off + x] = 0
                fq.append((x, y))

    # Compute Chebyshev/8-connected distance up to 2px from exterior transparency
    while fq:
        cx, cy = fq.popleft()
        cd = ext_dist[cy * pw + cx]
        if cd >= 2:
            continue
        nd = cd + 1
        for dy in (-1, 0, 1):
            ny = cy + dy
            if ny < 0 or ny >= ph:
                continue
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                nx = cx + dx
                if 0 <= nx < pw:
                    nidx = ny * pw + nx
                    if ext_dist[nidx] > nd:
                        ext_dist[nidx] = nd
                        fq.append((nx, ny))

    def clamp_u8(v: float) -> int:
        if v <= 0.0:
            return 0
        if v >= 255.0:
            return 255
        return int(round(v))

    for y in range(ph):
        row_off = y * pw
        for x in range(pw):
            d = ext_dist[row_off + x]
            if d not in (1, 2):
                continue
            r, g, b, a = apx[x, y]
            if a == 0:
                continue
            d1 = abs(r - br) + abs(g - bg_c) + abs(b - bb)
            sat = max(r, g, b) - min(r, g, b)
            lum = 0.299 * r + 0.587 * g + 0.114 * b

            # Un-premultiply & feather only cream-blended AA fringe pixels.
            # Dark comic outlines (low lum / high d1) stay solid & crisp.
            if d == 1 and d1 < 150 and sat < 42 and lum > 155:
                alpha_f = max(0.0, min(1.0, (d1 - 24.0) / 108.0))
                if alpha_f < 0.08:
                    apx[x, y] = (0, 0, 0, 0)
                else:
                    inv = max(alpha_f, 0.25)
                    fr = clamp_u8((r - (1.0 - alpha_f) * br) / inv)
                    fg = clamp_u8((g - (1.0 - alpha_f) * bg_c) / inv)
                    fb = clamp_u8((b - (1.0 - alpha_f) * bb) / inv)
                    apx[x, y] = (fr, fg, fb, clamp_u8(alpha_f * 255.0))
            elif d == 2 and d1 < 82 and sat < 30 and lum > 205:
                alpha_f = max(0.0, min(1.0, (d1 - 22.0) / 70.0))
                if alpha_f < 0.12:
                    apx[x, y] = (0, 0, 0, 0)
                else:
                    inv = max(alpha_f, 0.35)
                    fr = clamp_u8((r - (1.0 - alpha_f) * br) / inv)
                    fg = clamp_u8((g - (1.0 - alpha_f) * bg_c) / inv)
                    fb = clamp_u8((b - (1.0 - alpha_f) * bb) / inv)
                    apx[x, y] = (fr, fg, fb, clamp_u8(alpha_f * 255.0))

    # Step 3: Remove disconnected tiny text/debris specks (8-connected components)
    comp_id = [-1] * (pw * ph)
    comp_sizes: list[int] = []
    cid = 0
    for y in range(ph):
        row_off = y * pw
        for x in range(pw):
            idx = row_off + x
            if comp_id[idx] != -1 or apx[x, y][3] <= 16:
                continue
            cq: deque[tuple[int, int]] = deque([(x, y)])
            comp_id[idx] = cid
            count = 0
            while cq:
                cx, cy = cq.popleft()
                count += 1
                for dy in (-1, 0, 1):
                    ny = cy + dy
                    if ny < 0 or ny >= ph:
                        continue
                    for dx in (-1, 0, 1):
                        if dx == 0 and dy == 0:
                            continue
                        nx = cx + dx
                        if 0 <= nx < pw:
                            nidx = ny * pw + nx
                            if comp_id[nidx] == -1 and apx[nx, ny][3] > 16:
                                comp_id[nidx] = cid
                                cq.append((nx, ny))
            comp_sizes.append(count)
            cid += 1

    if comp_sizes:
        largest = max(range(len(comp_sizes)), key=lambda i: comp_sizes[i])
        keep = {
            i
            for i, sz in enumerate(comp_sizes)
            if i == largest or sz >= spec.min_component_area
        }
        for y in range(ph):
            row_off = y * pw
            for x in range(pw):
                c = comp_id[row_off + x]
                if c != -1 and c not in keep:
                    apx[x, y] = (0, 0, 0, 0)

    # Also clear stray faint alpha pixels (alpha <= 16)
    for y in range(ph):
        for x in range(pw):
            if apx[x, y][3] <= 16:
                apx[x, y] = (0, 0, 0, 0)

    # Step 4: Tightly trim transparent bounds, keeping 1px transparent padding
    bbox = rgba.getbbox()
    if bbox is None:
        raise RuntimeError(f"Sprite {spec.key} cropped completely empty!")
    bx0, by0, bx1, by1 = bbox
    trimmed = rgba.crop((bx0, by0, bx1, by1))
    tw, th = trimmed.size
    out = Image.new("RGBA", (tw + 2, th + 2), (0, 0, 0, 0))
    out.paste(trimmed, (1, 1))
    return out


def make_checker(w: int, h: int, cell: int = 8) -> Image.Image:
    im = Image.new("RGBA", (w, h), (235, 235, 235, 255))
    d = ImageDraw.Draw(im)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            if ((x // cell) + (y // cell)) % 2 == 1:
                d.rectangle((x, y, x + cell - 1, y + cell - 1), fill=(205, 205, 205, 255))
    return im


def build_contact_sheet(results: list[tuple[str, Image.Image, int]]) -> None:
    cols = 6
    rows = (len(results) + cols - 1) // cols
    cell_w = 240
    cell_h = 152
    header_h = 34
    pad = 12
    sheet_w = cols * cell_w + (cols + 1) * pad
    sheet_h = header_h + rows * cell_h + (rows + 1) * pad

    sheet = Image.new("RGBA", (sheet_w, sheet_h), (28, 24, 21, 255))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()
    draw.text(
        (pad, 10),
        f"Sprite Contact Sheet ({len(results)} sprites) — LEFT: #2b241e dark espresso | RIGHT: light checkerboard",
        fill=(255, 242, 214, 255),
        font=font,
    )

    box_w = (cell_w - 12) // 2
    box_h = cell_h - 34

    for idx, (key, sp, nbytes) in enumerate(results):
        col = idx % cols
        row = idx // cols
        ox = pad + col * (cell_w + pad)
        oy = header_h + pad + row * (cell_h + pad)

        draw.rectangle((ox, oy, ox + cell_w - 1, oy + cell_h - 1), fill=(40, 34, 29, 255), outline=(90, 78, 66, 255))
        draw.text((ox + 6, oy + 5), f"{key}", fill=(255, 232, 180, 255), font=font)
        draw.text((ox + 6, oy + 17), f"{sp.width}x{sp.height}  {nbytes}B", fill=(195, 184, 168, 255), font=font)

        # Left preview: dark espresso #2b241e
        dark_bg = Image.new("RGBA", (box_w, box_h), (0x2B, 0x24, 0x1E, 255))
        # Right preview: light checkerboard
        chk_bg = make_checker(box_w, box_h, cell=8)

        # Scale up/down slightly to fit comfortably inside preview box (max 1.35x)
        scale = min((box_w - 8) / sp.width, (box_h - 8) / sp.height, 1.35)
        dw = max(1, int(round(sp.width * scale)))
        dh = max(1, int(round(sp.height * scale)))
        resized = sp.resize((dw, dh), Image.Resampling.LANCZOS)
        px_off = (box_w - dw) // 2
        py_off = (box_h - dh) // 2

        dark_bg.alpha_composite(resized, (px_off, py_off))
        chk_bg.alpha_composite(resized, (px_off, py_off))

        sheet.alpha_composite(dark_bg, (ox + 4, oy + 30))
        sheet.alpha_composite(chk_bg, (ox + 8 + box_w, oy + 30))

    sheet.convert("RGB").save(CONTACT_SHEET_PATH)
    print(f"Saved QA contact sheet: {CONTACT_SHEET_PATH} ({sheet.size[0]}x{sheet.size[1]})")


def main() -> int:
    src_path = Path(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SOURCE)
    if not src_path.exists():
        print(f"ERROR: Source sprite sheet not found: {src_path}", file=sys.stderr)
        return 1

    src = Image.open(src_path).convert("RGB")
    print(f"Loaded source sheet: {src_path.name} ({src.width}x{src.height})")

    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    # Remove any stale webp files not in SPECS
    expected_files = {f"{s.key}.webp" for s in SPECS}
    for old in SPRITES_DIR.glob("*.webp"):
        if old.name not in expected_files:
            old.unlink()
            print(f"Removed stale sprite: {old.name}")

    results: list[tuple[str, Image.Image, int]] = []
    manifest_images: dict[str, dict[str, object]] = {}
    total_bytes = 0

    for spec in SPECS:
        sp = cut_one_sprite(src, spec)
        out_path = SPRITES_DIR / f"{spec.key}.webp"
        sp.save(out_path, format="WEBP", quality=90, method=6, exact=True)
        nbytes = out_path.stat().st_size
        total_bytes += nbytes
        results.append((spec.key, sp, nbytes))
        manifest_images[spec.key] = {
            "path": f"./assets/sprites/{spec.key}.webp",
            "width": sp.width,
            "height": sp.height,
        }
        print(f"  {spec.key:<24} {sp.width:3d}x{sp.height:<3d}  {nbytes:5d} B")

    manifest = {
        "version": 1,
        "name": "qilou-cheungfun",
        "description": "Hand-drawn Cantonese comic sprites cut from source sheet into RGBA WebP.",
        "images": manifest_images,
        "audio": {},
    }
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    build_contact_sheet(results)
    print(f"Done: {len(results)} sprites, {total_bytes} bytes total ({total_bytes / 1024:.1f} KiB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
