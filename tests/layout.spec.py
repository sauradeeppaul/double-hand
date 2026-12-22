#!/usr/bin/env python3
"""
Responsive layout & UX verification across portrait phone and desktop monitor viewports.
Checks real rendered geometry across Point Calling (#bid-panel), Hidden Trump selection (#trump-selector),
13 Clean Sweep prompt (#slam-panel), Mobile Coach Hide/Toggle & Options persistence, inline Open Trump,
and full 13-card + 4-card trick play (zero overlap, zero clipping, zero viewport overflow).
"""

import functools
import http.server
import os
import socketserver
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

    # Wait for initial 5-card deal & Point-Calling Auction panel (#bid-panel)
    page.wait_for_selector("#bid-panel:not(.hidden)", timeout=10000)
    page.wait_for_function("() => document.querySelectorAll('#player-hand .playing-card').length === 5", timeout=10000)
    page.wait_for_timeout(180)

    # 1. Verify Mobile Coach & Options UX (explicit text labels + 1-tap Hide on Coach bar + Options persistence)
    header_texts = page.evaluate(
        """() => ({
            coach: document.getElementById('btn-coach').innerText.trim(),
            hint: document.getElementById('btn-hint').innerText.trim(),
            rules: document.getElementById('btn-rules').innerText.trim(),
            options: document.getElementById('btn-settings').innerText.trim(),
            hideBtn: document.getElementById('btn-coach-hide').innerText.trim()
        })"""
    )
    assert "Coach: ON" in header_texts["coach"], f"{vp['name']}: expected visible 'Coach: ON' label, got {header_texts['coach']!r}"
    assert "Hint" in header_texts["hint"], f"{vp['name']}: expected visible 'Hint' label, got {header_texts['hint']!r}"
    assert "Options" in header_texts["options"], f"{vp['name']}: expected visible 'Options' label, got {header_texts['options']!r}"
    assert "Hide" in header_texts["hideBtn"], f"{vp['name']}: expected visible 'Hide' button in #coach-bar"

    for btn_sel in ("#btn-coach", "#btn-hint", "#btn-rules", "#btn-settings", "#btn-coach-hide", "#hud-trump-box", "#hud-call-box", "#hud-score-box"):
        assert_inside_viewport(get_rect(page, btn_sel), vp, btn_sel)

    # Tap "✕ Hide" directly inside #coach-bar -> hides bar, flips top button to Coach: OFF, persists in localStorage
    page.click("#btn-coach-hide")
    coach_off_state = page.evaluate(
        """() => ({
            barHidden: document.getElementById('coach-bar').classList.contains('hidden'),
            btnText: document.getElementById('btn-coach').innerText.trim(),
            optChecked: document.getElementById('opt-coach-mode').checked,
            saved: JSON.parse(window.localStorage.getItem('doubleHandOptions_v3') || '{}')
        })"""
    )
    assert coach_off_state["barHidden"], f"{vp['name']}: #coach-bar should hide after clicking #btn-coach-hide"
    assert "Coach: OFF" in coach_off_state["btnText"], f"{vp['name']}: expected 'Coach: OFF', got {coach_off_state['btnText']!r}"
    assert coach_off_state["optChecked"] is False, f"{vp['name']}: #opt-coach-mode should uncheck when Coach is hidden"
    assert coach_off_state["saved"].get("coachMode") is False, f"{vp['name']}: localStorage should persist coachMode=False"

    # Re-enable Coach + switch AI speed to Fast via Options modal (#btn-settings)
    page.click("#btn-settings")
    page.wait_for_selector("#modal-settings:not(.hidden)", timeout=3000)
    page.click("#opt-coach-mode")
    page.select_option("#opt-speed", "fast")
    page.click('#modal-settings [data-close-modal="modal-settings"]')
    page.wait_for_selector("#coach-bar:not(.hidden)", timeout=3000)

    # 2. Check Point-Calling Auction overlay (#bid-panel) with 5 cards visible below
    bid_rect = get_rect(page, "#bid-panel")
    coach_bar_rect = get_rect(page, "#coach-bar")
    assert_inside_viewport(bid_rect, vp, "#bid-panel")
    assert not rects_overlap(bid_rect, coach_bar_rect), f"{vp['name']}: #bid-panel overlaps #coach-bar"

    initial_cards = page.eval_on_selector_all(
        "#player-hand .playing-card",
        "els => els.map(el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })",
    )
    assert len(initial_cards) == 5, f"{vp['name']}: expected 5 cards during bidding, got {len(initial_cards)}"
    for idx, card_rect in enumerate(initial_cards):
        assert_inside_viewport(card_rect, vp, f"bidding card {idx}")
        assert not rects_overlap(bid_rect, card_rect), f"{vp['name']}: #bid-panel overlaps bidding card {idx}"

    # Call 12 tricks -> all 3 AIs pass (5-card AI maxBid <= 12) -> #trump-selector opens deterministically for South
    page.click('[data-bid-amount="12"]')
    page.wait_for_selector("#trump-selector:not(.hidden)", timeout=10000)
    page.wait_for_timeout(120)

    # 3. Check Hidden Trump Selector state (#trump-selector + 5 cards unobstructed)
    trump_rect = get_rect(page, "#trump-selector")
    assert_inside_viewport(trump_rect, vp, "#trump-selector")
    for idx, card_rect in enumerate(initial_cards):
        assert not rects_overlap(trump_rect, card_rect), f"{vp['name']}: #trump-selector overlaps initial card {idx}"

    # Hide recommended card as Hidden Trump -> deals remaining 8 cards in 4+4 (12 playable + 1 hidden) and shows #slam-panel
    page.click("#btn-hide-recommended")
    page.wait_for_selector("#slam-panel:not(.hidden)", timeout=10000)
    page.wait_for_function("() => document.querySelectorAll('#player-hand .playing-card').length === 12", timeout=10000)
    page.wait_for_timeout(150)

    assert page.inner_text("#cards-count-0").strip() == "12+1", f"{vp['name']}: expected '12+1' badge for caller"

    # 4. Check 13 Clean Sweep Prompt (#slam-panel) above 12-card playable hand (critical on 375x667!)
    slam_rect = get_rect(page, "#slam-panel")
    assert_inside_viewport(slam_rect, vp, "#slam-panel")
    assert not rects_overlap(slam_rect, get_rect(page, "#coach-bar")), f"{vp['name']}: #slam-panel overlaps #coach-bar"

    slam_hand_cards = page.eval_on_selector_all(
        "#player-hand .playing-card",
        "els => els.map(el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })",
    )
    assert len(slam_hand_cards) == 12, f"{vp['name']}: expected 12 playable cards during slam13 prompt"
    for idx, card_rect in enumerate(slam_hand_cards):
        assert_inside_viewport(card_rect, vp, f"slam13 card {idx}")
        assert not rects_overlap(slam_rect, card_rect), f"{vp['name']}: #slam-panel overlaps card {idx} ({slam_rect} vs {card_rect})"

    # Start Round (Keep Call) -> transitions into trick play
    page.click("#btn-skip-13")
    page.wait_for_function(
        "() => document.querySelectorAll('#player-hand .playing-card.playable').length > 0",
        timeout=10000,
    )
    page.wait_for_timeout(150)

    # 5. Check zero viewport overflow and full 12-card playable hand geometry
    overflow = page.evaluate(
        "() => ({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, scrollH: document.documentElement.scrollHeight, innerH: window.innerHeight })"
    )
    assert overflow["scrollW"] <= overflow["innerW"] + 1, f"{vp['name']}: horizontal overflow {overflow}"
    assert overflow["scrollH"] <= overflow["innerH"] + 2, f"{vp['name']}: vertical overflow {overflow}"

    hand_cards = page.eval_on_selector_all(
        "#player-hand .playing-card",
        "els => els.map(el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })",
    )
    assert len(hand_cards) == 12, f"{vp['name']}: expected 12 playable cards, got {len(hand_cards)}"
    for idx, card_rect in enumerate(hand_cards):
        assert_inside_viewport(card_rect, vp, f"hand card {idx}")

    distinct_tops = sorted({round(c["top"] / 10) for c in hand_cards})
    if vp["mode"] == "portrait":
        assert len(distinct_tops) == 2, f"{vp['name']}: expected 2 tucked rows for 12 cards, got tops {distinct_tops}"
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

    # 6. Click Hint and verify hint highlight & readable coach bar
    page.click("#btn-hint")
    page.wait_for_selector("#player-hand .playing-card.hinted", timeout=3000)
    hinted_rect = get_rect(page, "#player-hand .playing-card.hinted")
    assert_inside_viewport(hinted_rect, vp, "hinted card")
    coach_truncated = page.evaluate(
        "() => { const el = document.getElementById('coach-text'); return getComputedStyle(el).textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 2; }"
    )
    assert not coach_truncated, f"{vp['name']}: #coach-text is truncated with ellipsis"

    # 7. Populate worst-case 4-card trick + active Ace-block streak pile + visible Open Trump button + toast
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
            document.getElementById('btn-open-trump').classList.remove('hidden');
            document.getElementById('turn-indicator').classList.add('hidden');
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
    open_trump_rect = get_rect(page, "#btn-open-trump")
    slot_rects = {p: get_rect(page, f"#slot-{p}") for p in range(4)}
    badge_rects = {p: get_rect(page, f"#badge-{p}") for p in range(4)}
    hinted_rect = get_rect(page, "#player-hand .playing-card.hinted")

    assert_inside_viewport(pile_rect, vp, "#pile-widget")
    assert_inside_viewport(arena_rect, vp, "#trick-arena")
    assert_inside_viewport(open_trump_rect, vp, "#btn-open-trump")
    for hud_sel in ("#hud-trump-box", "#hud-call-box", "#hud-score-box"):
        assert_inside_viewport(get_rect(page, hud_sel), vp, hud_sel)

    if vp["mode"] == "portrait":
        assert pile_rect["bottom"] <= arena_rect["top"] + 1, (
            f"{vp['name']}: expected #pile-widget above arena, pile.bottom={pile_rect['bottom']:.1f}, arena.top={arena_rect['top']:.1f}"
        )
    else:
        assert pile_rect["left"] >= arena_rect["right"] - 1, (
            f"{vp['name']}: expected #pile-widget docked right of arena, pile.left={pile_rect['left']:.1f}, arena.right={arena_rect['right']:.1f}"
        )

    for p, srect in slot_rects.items():
        assert_inside_viewport(srect, vp, f"#slot-{p}")
        assert not rects_overlap(pile_rect, srect), f"{vp['name']}: #pile-widget overlaps #slot-{p}"
        assert not rects_overlap(emblem_rect, srect), f"{vp['name']}: center emblem overlaps #slot-{p}"

    for i in range(4):
        for j in range(i + 1, 4):
            assert not rects_overlap(slot_rects[i], slot_rects[j]), f"{vp['name']}: #slot-{i} overlaps #slot-{j}"

    coach_bar_rect = get_rect(page, "#coach-bar")
    for p, brect in badge_rects.items():
        assert_inside_viewport(brect, vp, f"#badge-{p}")
        assert not rects_overlap(arena_rect, brect), f"{vp['name']}: #badge-{p} overlaps #trick-arena"

    assert not rects_overlap(open_trump_rect, badge_rects[0]), f"{vp['name']}: #btn-open-trump overlaps #badge-0"
    assert not rects_overlap(open_trump_rect, arena_rect), f"{vp['name']}: #btn-open-trump overlaps #trick-arena"
    assert not rects_overlap(hinted_rect, badge_rects[0]), f"{vp['name']}: hinted card overlaps #badge-0"
    assert not rects_overlap(hinted_rect, open_trump_rect), f"{vp['name']}: hinted card overlaps #btn-open-trump"
    assert not rects_overlap(toast_rect, coach_bar_rect), f"{vp['name']}: #toast overlaps #coach-bar"
    assert not rects_overlap(toast_rect, hand_rect), f"{vp['name']}: #toast covers #player-hand"

    # Re-check vertical overflow when #btn-open-trump is visible alongside #badge-0
    overflow_after = page.evaluate(
        "() => ({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, scrollH: document.documentElement.scrollHeight, innerH: window.innerHeight })"
    )
    assert overflow_after["scrollW"] <= overflow_after["innerW"] + 1, f"{vp['name']}: horizontal overflow with Open Trump {overflow_after}"
    assert overflow_after["scrollH"] <= overflow_after["innerH"] + 2, f"{vp['name']}: vertical overflow with Open Trump {overflow_after}"

    if CAPTURE_DIR:
        Path(CAPTURE_DIR).mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(Path(CAPTURE_DIR) / f"{vp['name']}.png"))

    # 8. Live 1-tap play sanity check: play the hinted card and verify trick progresses cleanly (12 -> 11)
    page.click("#player-hand .playing-card.hinted")
    page.wait_for_function(
        "() => document.querySelectorAll('#player-hand .playing-card').length === 11",
        timeout=5000,
    )

    assert page.evaluate("() => window.__doubleHandBooted === true"), f"{vp['name']}: game did not signal boot"
    assert page.eval_on_selector("#boot-error", "el => el.classList.contains('hidden')"), f"{vp['name']}: boot error overlay is visible"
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
