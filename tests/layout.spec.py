#!/usr/bin/env python3
"""
Responsive layout & UX verification across portrait phone and desktop monitor viewports.
Checks real rendered geometry (no overlapping pile/cards/badges, zero horizontal clipping,
full 13-card visibility, readable hints, and clean touch/desktop ergonomics).
"""

import functools
import http.server
import os
import socketserver
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT_DIR = Path(__file__).resolve().parent.parent
CAPTURE_DIR = os.environ.get("CAPTURE_SCREENSHOTS_DIR")

VIEWPORTS = [
    {"name": "phone-portrait", "width": 390, "height": 844, "is_mobile": True, "has_touch": True, "mode": "portrait"},
    {"name": "phone-compact", "width": 375, "height": 667, "is_mobile": True, "has_touch": True, "mode": "portrait"},
    {"name": "desktop-monitor", "width": 1440, "height": 900, "is_mobile": False, "has_touch": False, "mode": "landscape"},
]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def start_static_server():
    handler = functools.partial(QuietHandler, directory=str(ROOT_DIR))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def rects_overlap(a, b, tolerance=1.0):
    return not (
        a["right"] <= b["left"] + tolerance
        or a["left"] >= b["right"] - tolerance
        or a["bottom"] <= b["top"] + tolerance
        or a["top"] >= b["bottom"] - tolerance
    )


def get_rect(page, selector):
    return page.eval_on_selector(
        selector,
        """el => {
            const r = el.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        }""",
    )


def assert_inside_viewport(rect, vp, label, margin=2.0):
    assert rect["left"] >= -margin, f"{vp['name']}: {label} clipped on left ({rect['left']:.1f})"
    assert rect["right"] <= vp["width"] + margin, f"{vp['name']}: {label} clipped on right ({rect['right']:.1f} > {vp['width']})"
    assert rect["top"] >= -margin, f"{vp['name']}: {label} clipped on top ({rect['top']:.1f})"
    assert rect["bottom"] <= vp["height"] + margin, f"{vp['name']}: {label} clipped on bottom ({rect['bottom']:.1f} > {vp['height']})"


def verify_viewport(browser, base_url, vp):
    context = browser.new_context(
        viewport={"width": vp["width"], "height": vp["height"]},
        is_mobile=vp["is_mobile"],
        has_touch=vp["has_touch"],
    )
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda err: errors.append(f"pageerror: {err}"))
    page.on("console", lambda msg: errors.append(f"console.error: {msg.text}") if msg.type == "error" else None)

    page.goto(base_url, wait_until="domcontentloaded")
    # Wait for Tailwind CDN styles + initial 5-card deal & trump selector
    page.wait_for_selector("#trump-selector:not(.hidden)", timeout=10000)
    page.wait_for_function("() => document.querySelectorAll('#player-hand .playing-card').length === 5", timeout=10000)
    # Give layout/CDN styles a tick to settle
    page.wait_for_timeout(200)

    # 1. Check Trump Selector state (5 cards visible + selector unobstructed)
    trump_rect = get_rect(page, "#trump-selector")
    assert_inside_viewport(trump_rect, vp, "#trump-selector")

    initial_cards = page.eval_on_selector_all(
        "#player-hand .playing-card",
        "els => els.map(el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })",
    )
    assert len(initial_cards) == 5, f"{vp['name']}: expected 5 cards during trump choice, got {len(initial_cards)}"
    for idx, card_rect in enumerate(initial_cards):
        assert_inside_viewport(card_rect, vp, f"initial card {idx}")
        assert not rects_overlap(trump_rect, card_rect), f"{vp['name']}: #trump-selector overlaps initial card {idx}"

    # Pick Spades to deal full 13-card hand
    page.click('[data-trump-suit="spades"]')
    page.wait_for_function(
        "() => document.querySelectorAll('#player-hand .playing-card.playable').length === 13",
        timeout=10000,
    )
    page.wait_for_timeout(150)

    # 2. Check no horizontal overflow and full 13-card visibility without scrolling
    overflow = page.evaluate(
        "() => ({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, scrollH: document.documentElement.scrollHeight, innerH: window.innerHeight })"
    )
    assert overflow["scrollW"] <= overflow["innerW"] + 1, f"{vp['name']}: horizontal overflow {overflow}"
    assert overflow["scrollH"] <= overflow["innerH"] + 2, f"{vp['name']}: vertical overflow {overflow}"

    hand_cards = page.eval_on_selector_all(
        "#player-hand .playing-card",
        "els => els.map(el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })",
    )
    assert len(hand_cards) == 13, f"{vp['name']}: expected 13 cards, got {len(hand_cards)}"
    for idx, card_rect in enumerate(hand_cards):
        assert_inside_viewport(card_rect, vp, f"hand card {idx}")

    # Check row grouping: 2 rows on phone portrait, 1 row on desktop landscape
    distinct_tops = sorted({round(c["top"] / 10) for c in hand_cards})
    if vp["mode"] == "portrait":
        assert len(distinct_tops) == 2, f"{vp['name']}: expected 2 tucked rows for 13 cards, got tops {distinct_tops}"
        # Check exposed horizontal tap step in each row is >= 40px
        rows = {}
        for c in hand_cards:
            rows.setdefault(round(c["top"] / 10), []).append(c)
        for row_key, row_cards in rows.items():
            row_cards.sort(key=lambda c: c["left"])
            for i in range(len(row_cards) - 1):
                step = row_cards[i + 1]["left"] - row_cards[i]["left"]
                assert step >= 40, f"{vp['name']}: cramped card tap width {step:.1f}px in row {row_key}"
    else:
        assert len(distinct_tops) == 1, f"{vp['name']}: expected 1 row on desktop monitor, got tops {distinct_tops}"

    # 3. Click Hint and verify hint highlight & readable coach bar + non-blocking toast
    page.click("#btn-hint")
    page.wait_for_selector("#player-hand .playing-card.hinted", timeout=3000)
    hinted_rect = get_rect(page, "#player-hand .playing-card.hinted")
    assert_inside_viewport(hinted_rect, vp, "hinted card")
    coach_truncated = page.evaluate(
        "() => { const el = document.getElementById('coach-text'); return getComputedStyle(el).textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 2; }"
    )
    assert not coach_truncated, f"{vp['name']}: #coach-text is truncated with ellipsis"

    # 4. Populate worst-case 4-card trick + active Ace-block streak pile + visible toast to test overlap rigorously
    page.evaluate(
        """() => {
            const sample = (rank, sym, red, trump) => `
              <div class="playing-card ${trump ? 'trump-card' : ''}">
                <div class="flex items-start justify-between leading-none ${red ? 'text-rose-600' : 'text-slate-900'}">
                  <div class="flex flex-col items-center">
                    <span class="font-extrabold text-xs sm:text-base tracking-tighter">${rank}</span>
                    <span class="text-[11px] sm:text-sm -mt-0.5">${sym}</span>
                  </div>
                  ${trump ? '<span class="text-[8px] sm:text-[9px] font-bold bg-amber-400 text-emerald-950 px-1 rounded shadow-sm">★</span>' : ''}
                </div>
                <div class="text-center text-xl sm:text-3xl leading-none ${red ? 'text-rose-600' : 'text-slate-900'} opacity-90">${sym}</div>
                <div class="flex items-end justify-end leading-none ${red ? 'text-rose-600' : 'text-slate-900'} rotate-180">
                  <div class="flex flex-col items-center">
                    <span class="font-extrabold text-[11px] sm:text-sm tracking-tighter">${rank}</span>
                    <span class="text-[9px] sm:text-xs -mt-0.5">${sym}</span>
                  </div>
                </div>
              </div>`;
            document.getElementById('slot-0').innerHTML = sample('A', '♠', false, true);
            document.getElementById('slot-1').innerHTML = sample('K', '♥', true, false);
            document.getElementById('slot-2').innerHTML = sample('Q', '♦', true, false);
            document.getElementById('slot-3').innerHTML = sample('10', '♣', false, false);
            document.getElementById('pile-count').textContent = '4';
            document.getElementById('pile-stack-visual').innerHTML =
              '<div class="flex items-center justify-center">' +
              Array.from({ length: 4 }, (_, i) => `<div class="mini-card-back" style="margin-left:${i === 0 ? 0 : -12}px; transform: rotate(${(i - 2) * 5}deg)"></div>`).join('') +
              '</div>';
            document.getElementById('pile-streak-info').innerHTML =
              '<span class="text-amber-300 font-bold">🔥 East (2•A-Blk)</span> — Needs non-Ace!';
            const streakEl = document.getElementById('streak-1');
            streakEl.textContent = '🔥 2 (A-Blk)';
            streakEl.classList.remove('hidden');
            const toast = document.getElementById('toast');
            toast.textContent = 'Ace Block! East won with an Ace—pile stays!';
            toast.classList.remove('hidden');
        }"""
    )
    page.wait_for_timeout(120)

    pile_rect = get_rect(page, "#pile-widget")
    arena_rect = get_rect(page, "#trick-arena")
    emblem_rect = get_rect(page, "#arena-direction-emblem")
    hand_rect = get_rect(page, "#player-hand")
    toast_rect = get_rect(page, "#toast")
    slot_rects = {p: get_rect(page, f"#slot-{p}") for p in range(4)}
    badge_rects = {p: get_rect(page, f"#badge-{p}") for p in range(4)}

    assert_inside_viewport(pile_rect, vp, "#pile-widget")
    assert_inside_viewport(arena_rect, vp, "#trick-arena")

    # Verify pile positioning matches viewport mode
    if vp["mode"] == "portrait":
        assert pile_rect["bottom"] <= arena_rect["top"] + 1, (
            f"{vp['name']}: expected #pile-widget above arena, pile.bottom={pile_rect['bottom']:.1f}, arena.top={arena_rect['top']:.1f}"
        )
    else:
        assert pile_rect["left"] >= arena_rect["right"] - 1, (
            f"{vp['name']}: expected #pile-widget docked right of arena, pile.left={pile_rect['left']:.1f}, arena.right={arena_rect['right']:.1f}"
        )

    # Zero overlap between pile widget and any played card slot
    for p, srect in slot_rects.items():
        assert_inside_viewport(srect, vp, f"#slot-{p}")
        assert not rects_overlap(pile_rect, srect), f"{vp['name']}: #pile-widget overlaps #slot-{p} ({pile_rect} vs {srect})"
        assert not rects_overlap(emblem_rect, srect), f"{vp['name']}: center emblem overlaps #slot-{p}"

    # Zero overlap among the 4 played card slots
    for i in range(4):
        for j in range(i + 1, 4):
            assert not rects_overlap(slot_rects[i], slot_rects[j]), (
                f"{vp['name']}: #slot-{i} overlaps #slot-{j}"
            )

    # Zero overlap between arena and player badges, hinted card vs South badge, and toast vs coach bar / hand
    coach_bar_rect = get_rect(page, "#coach-bar")
    for p, brect in badge_rects.items():
        assert_inside_viewport(brect, vp, f"#badge-{p}")
        assert not rects_overlap(arena_rect, brect), f"{vp['name']}: #badge-{p} overlaps #trick-arena"
    assert not rects_overlap(hinted_rect, badge_rects[0]), f"{vp['name']}: hinted card overlaps #badge-0"
    assert not rects_overlap(toast_rect, coach_bar_rect), f"{vp['name']}: #toast overlaps #coach-bar"
    assert not rects_overlap(toast_rect, hand_rect), f"{vp['name']}: #toast covers #player-hand"

    if CAPTURE_DIR:
        Path(CAPTURE_DIR).mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(Path(CAPTURE_DIR) / f"{vp['name']}.png"))

    # 5. Live 1-tap play sanity check: play the hinted card and verify trick progresses cleanly
    page.click("#player-hand .playing-card.hinted")
    page.wait_for_function(
        "() => document.querySelectorAll('#player-hand .playing-card').length === 12",
        timeout=5000,
    )

    assert not errors, f"{vp['name']}: runtime/console errors: {errors}"
    context.close()
    print(f"PASS [{vp['name']} {vp['width']}x{vp['height']}]")


def main():
    httpd, port = start_static_server()
    base_url = f"http://127.0.0.1:{port}/index.html"
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            try:
                for vp in VIEWPORTS:
                    verify_viewport(browser, base_url, vp)
            finally:
                browser.close()
    finally:
        httpd.shutdown()
    print("All responsive layout & UX checks PASSED!")


if __name__ == "__main__":
    main()
