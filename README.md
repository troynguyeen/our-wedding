# Thành & Trinh — Wedding Invitation

A mobile-first, scroll-driven invitation built from the original design files.
No framework, no build step: open `index.html` and it runs.

```
index.html
css/app.css          layout system + scene shell
css/scenes.css       interactive components (scratch, vinyl, countdown, RSVP, QR)
js/config.js         ← the only file you need to edit
js/app.js            runtime
assets/img/*.webp    backgrounds + cut-out layers
assets/video/        the page-6 film
assets/audio/        drop the music here
apps-script/Code.gs  the RSVP endpoint
```

## How a guest moves through it

Pages **1–8 are a deck, not a scroll**: eight full-screen pages stacked on top of each
other, only one visible, cross-fading between them.

| input | result |
|---|---|
| tap / click anywhere | next page |
| swipe up / down | next / previous |
| ← ↑ → ↓ space | previous / next |
| **‹** (top-left) | one step back: a page → the page before it, H1 → page 8, H2 → H1, the page-8 pop-up → closed. Hidden on page 1 |
| page 1 → 2 | one move, no cut: the title fades, the envelope glides down and the silver-covered card rises out of it |
| page 2 | scratching makes a paper-scratch sound while the finger moves; will not turn until the silver panel is scratched (gives way after 3 tries) — once ~38 % is off, the rest of the foil is swept away and page 3 follows **by itself**, no tap |
| page 3 | the bare card lifts out of the envelope to where the design has it, and inks itself in line by line: "Save the date", the names, the date |
| page 3 → 4 | the card slides down into the envelope, which stays put and fully opaque; then the envelope settles up and the title writes itself in |
| page 4 → 5 | the sealed letter opens like a folded card: two covers swing apart from the centre seam over the opened envelope |
| page 6 | plays the film **with its own sound**, then turns **itself** when it finishes — no tap needed |
| page 7 → the wax seal | opens page 8 as a pop-up over page 7 (×, a tap outside, Esc or ‹ close it) |
| page 8 → tap | the deck lifts and H1 takes over as a normal scrolling page |
| H1 → the "Our Wedding Details" card | H1 gives way to H2, a page of its own — scrolling up on H2 never runs back into H1 |
| scrolling H1 / H2 | each block fades in as it is reached, one after another — never all at once |
| H2 → the letter | the QR for guests who cannot come, with the couple's phone numbers (tap to call) |

On H1 and H2 much of the lettering is printed on the artwork itself, so it is revealed by
**veils**: a patch of the page *without* that content (`h1v_*`, `h2v_*` — the backdrop with
the lettering lifted off), laid over it and faded away by the same scroll observer as the
other layers. Where no clean backdrop exists (H2's map, RSVP card and letter) the veil is a
soft dark layer in the colour of the surrounding margins (`.veil-dark`).

The phone numbers live in `index.html`, in the QR dialog (`.contact`).

### The motion

Each page plays its entrance when it is tapped into view. The vocabulary was read
frame-by-frame off `Save the Date_Motion reference.mp4` (54.5 s, 4:9, the same aspect as
the artwork), and the designer's three moves are:

| token | what it does | where the reference uses it |
|---|---|---|
| `unfoldX` | `scaleX(.045) → 1` anchored to the **left edge** | the envelope on p1 |
| `unfoldY` | `scaleY(.05) → 1` anchored to the **top edge** | the opened envelope on p5 unfolds downward from its flap |
| `wipe` | `clip-path` reveal **left → right** | all script lettering, the two photo bands of p6 |

Pages 7 and 8 are shown as designed, in one piece, and arrive with the page-level motion
(cross-fade and settle on p7, a sheet wiping in from the right on p8). On p7 the printed
record is overlaid by its cut-out, which is the music button and spins while it plays.

Page 8 arrives as one sheet wiping in **from the right** (`data-enter="wipeR"` on the
section). There is no white flash anywhere: an ordinary turn never dips — the page being
left holds still underneath until the new one, drifting up into place as it fades in, has
covered it.

Timing lives in the markup as `--d` (delay) per layer, so re-choreographing a page means
editing numbers, not CSS. The overall pace is set once, at the top of `css/app.css`:
`--t-scene` (cross-fade, 1.4 s), `--t-in` (one layer's entrance), `--in-delay` (entrances
wait for the cross-fade) and `--tempo` (stretches every `--d`).

Pages 1→2, 2→3 and 3→4 do not cross-fade: each begins on the exact frame the last one
ended on and moves on from there — one envelope travels through all four pages, so nothing
blinks or ghosts. Page 4→5 is the card-opening (`gateOpen` in `js/app.js`, `.gate` in
`css/scenes.css`).

While the deck is running the document cannot scroll (`html.deck-on { overflow:hidden }`).
Once it is done, `html.deck-done` fades the deck out, scrolling is released and H1/H2
behave as a normal long page. A hairline at the top fills as the guest advances.

Without JavaScript the deck is hidden entirely and the guest gets the written
invitation (H1 + H2) straight away.

## The coordinate system

Every layer is positioned in the **design's own pixel space** — the 1320 × 2347 (9:16)
frame for pages 1–8, 2732 × N for the two long sections (H1 2732 × 10218, H2 2732 × 15542).
One CSS variable converts a design pixel into a CSS pixel:

```css
--u: calc(var(--colw) / 1320);     /* pages 1-8 */
--u: calc(var(--colw) / 2732);     /* H1 / H2 */
```

so a layer is written with the exact numbers measured off the artwork:

```html
<img class="lyr" style="--x:91.5;--y:851.2;--w:1126.4" src="assets/img/s1_env.webp">
```

Nothing is hard-coded to a breakpoint, nothing is re-measured per device, and the whole
invitation scales as one piece. To nudge an element, change its `--x` / `--y`.

### Fitting the 9:16 frame to any screen

The frame has a **safe zone of 9:13** (1320 × 1907, centred) that holds everything that
matters. `--colw` is `min(max(100vw, 100svh × 9/16), 100svh × 9/13)`:

| screen | what happens |
|---|---|
| a phone in a browser (≈ 9:16) | fills the width, the frame's ends are trimmed a little |
| taller (in-app browsers, full screen) | fills the height, a sliver comes off each side — never black bars |
| squatter than 9:13 (tablet, desktop, landscape) | shrinks until the safe zone fits; a blurred copy of the page fills the sides |

When the frame is taller than the screen, `--fy` is the design y kept in the middle
(default: the centre). Pages 7–8 set it to 0 to keep their top edge — the record and
the monogram sit above the safe zone there.

### Where the page images came from

The new 9:16 designs arrive flattened. Pages 1–5 were rebuilt as layers so they can still
move: the waterfall background is the original photo re-sampled exactly as the design
placed it (the strips the designer added either side come from the designs), the pieces
that did not change (title, envelopes, card, opened envelope, butterflies) are the earlier
cut-outs placed to sub-pixel accuracy on the new layout, and the silver panel takes the new
design's colours. Page 6 is the design's two photo bands; pages 7, 8 and H2 are the designs
themselves; on H1 only the plate changed and it was matted against the H1 background.

---

## 1 · The music — already in place

`assets/audio/the-ordinary.mp3` holds your track (3:07). It was re-encoded from the
4.4 MB original to 3.0 MB at 128 kbps, with a 1.2 s fade-in and a 2.6 s fade-out so the
loop seam is silence-to-silence instead of a hard cut.

To swap it, drop a new file at that same path, or point `js/config.js` elsewhere:

```js
MUSIC_SRC: 'https://your-cdn.example.com/the-ordinary.mp3',
```

The track fades in automatically when a guest reaches page 7, and the vinyl record is a
play/pause button. It keeps playing past the deck, so a small matching control
(`#mini-music`) sits in the bottom-right corner of the scrolling pages — otherwise the
guest would have no way to silence it once the vinyl is gone. If the file cannot be
loaded at all, that control hides itself rather than offering a dead button. Browsers block autoplay until the visitor has interacted — the scratch
on page 2 counts, so by page 7 playback is allowed. If a browser still refuses, the record
pulses with a ring until it is tapped.

## 2 · Wire up the RSVP

1. Create a Google Sheet.
2. **Extensions ▸ Apps Script**, delete the placeholder, paste **`apps-script/Code.gs`**, save.
3. Run the function `setup` once and grant the permissions (the sheet and sending email).
4. **Deploy ▸ New deployment ▸ Web app** — *Execute as:* **Me**, *Who has access:* **Anyone**.
5. Copy the `…/exec` URL into `js/config.js`:

```js
RSVP_ENDPOINT: 'https://script.google.com/macros/s/AKfy…/exec',
```

Responses land in a sheet called `RSVP` (Thời gian, Tên, Trả lời, Số khách, Lời chúc), with
a purple header, banded rows and the answer coloured: green *Tham dự*, red *Không tham dự*,
yellow *Khác*. The answer is a dropdown, so it can be corrected by hand. After changing the
script, run `setup` again and publish a new version (**Manage deployments ▸ Edit ▸ New
version**); the `/exec` URL stays the same.
The `Summary` sheet counts the people coming, and each reply is emailed to the script's
owner (to copy others in, add the script property `EXTRA_EMAILS` under **Project
Settings ▸ Script properties**; keep addresses out of this public repository). Replies that trip the hidden bot trap go
to `Spam`. A guest who sends twice appears twice, so delete the older row.

The guest must choose whether they are coming; the guest count starts at 1 and is stored as
0 for a "no" ("6+" is stored as 6). With `RSVP_ENDPOINT` empty the form tells the guest it
could not send.

The request is sent as `text/plain` on purpose — that keeps it a CORS "simple request",
which is the only kind an Apps Script web app can answer without a preflight.

## 3 · The rest of `js/config.js`

| key | meaning |
|---|---|
| `EVENT_ISO` | what the countdown counts down to |
| `MAPS_URL` | where the map card opens |
| `SCRATCH_THRESHOLD` | share of the silver panel that must be removed (0–1) |
| `MUSIC_VOLUME` | 0–1 |

---

## Deploying

It is a static site — any host works:

```bash
npx vercel deploy --prod
```

```bash
netlify deploy --prod --dir .
```

For GitHub Pages, push the folder and enable Pages on the branch root.
Serve it over **https**, otherwise some browsers block audio autoplay.

## The page-6 film

`assets/video/page6.mp4` is `Video page 6_new.mov` re-encoded to H.264 1280×720 with its
AAC stereo soundtrack kept (6.5 MB, 30.6 s). It is **not muted**. `play()` is called inside
the very tap that turns to page 6, because Safari only grants sound to a play() that sits in
the user-gesture stack — a delayed play() would come out silent. If a browser still refuses
sound, the film plays muted rather than not at all.

While the film is on screen the background music is hushed, and it comes back when the
guest moves on, so the two soundtracks never play over each other.

## What was changed from the source artwork

- **The RSVP button is the design's own** “Send your reply!” pill: a live button sits
  exactly over it.
- **The printed placeholders were lifted off** the three RSVP boxes (`enter your name`,
  `Share your wishes…`, `2 guets`) and replaced with live form fields, so typed text never
  collides with printed text. The printed ▾ of the guest picker is kept. The guest-count
  option is spelled **“2 guests”** — the artwork still reads “2 guets”.
- **The countdown numerals were painted out** of the card image and are rendered live, pinned
  to the centre of each printed label.
- Everything else is the original artwork, composited at its measured position.

## Accessibility

Every layer carries the text it depicts as `alt`, the scratch panel and the letter are real
buttons, the QR dialog traps focus and closes on `Esc`, and `prefers-reduced-motion`
disables the drifting butterflies, the spinning record and all entrance motion.
