---
name: Wrenn
description: No prompts. Just render.
colors:
  navy: "#023047"
  navy-body: "#2A4A5A"
  cream: "#FFF8EC"
  white: "#FFFFFF"
  red: "#D62828"
  orange: "#F77F00"
  lemon: "#F3DA2E"
  lime: "#82B51F"
  sky: "#8ECAE6"
  teal: "#219EBC"
  golden: "#E0B800"
  sky-soft: "#DCEFF8"
  line: "#E8DDCB"
typography:
  display:
    fontFamily: "Bubblegum Sans, system-ui, sans-serif"
    fontSize: "5rem"
    fontWeight: 400
    lineHeight: 1.05
  h2:
    fontFamily: "Bubblegum Sans, system-ui, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 400
    lineHeight: 1.05
  h3:
    fontFamily: "Bubblegum Sans, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 400
    lineHeight: 1.1
  button:
    fontFamily: "Bubblegum Sans, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 400
    lineHeight: 1
  lead:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.3
  small:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.5
rounded:
  sm: "10px"
  md: "18px"
  lg: "26px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  2xl: "64px"
  3xl: "110px"
components:
  button-primary:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.cream}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "10px 22px"
  button-on-dark:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.navy}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "10px 22px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.navy}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "10px 22px"
  card:
    backgroundColor: "{colors.sky}"
    textColor: "{colors.navy}"
    rounded: "{rounded.lg}"
    padding: "28px 22px"
  navbar:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.navy}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
---

# Wrenn design system

Source of truth for colors, fonts, spacing and UI rules. Read this before building any screen, page or video template. If something here and a skill disagree, this file wins, then Lian decides.

Fonts are self-hosted from `brand/fonts/` (never the Google Fonts CDN). The mascot and app icon drafts are in `brand/mascot/`. Private inspo and mocks (including the visual brand guide `inspo/mocks/brand-guide.html`) are in `inspo/` (gitignored).

## Overview

**Vibe: alive and playful.** Every choice (color, motion, layout) should make Wrenn feel more alive, not calmer or more corporate.

Wrenn is a free desktop app that turns screenshots into showreel videos with no prompts. The brand is a small, loud, singing bird: the mascot is a wren inspired by the **Ibong Adarna**, the Filipino folklore bird whose song changes its colors. Its 6 tail feathers are the 6 blob colors.

Signature elements:
- **Blob words:** key words sit on their own color blobs that look painted with a marker or highlighter: bumpy hand-made edges, tight around the word, barely tilted.
- **Soft organic edges:** clouds, scallops, blobs. Almost no hard straight section edges.
- **Hand-drawn accents, used sparingly:** a wobbly circle on the active nav item, small sparkle or "pop" lines.
- **Simple centered sections:** big headline, one short line, one button. No eyebrow labels.

## Colors

Two colors do the main work. Six more are for blobs, cards and highlights.

**Core**
- **Navy `#023047`:** all text, headlines, navbar, footer, and main buttons. Never pure black.
- **Background: cream `#FFF8EC` or white `#FFFFFF`. NOT DECIDED.** Lian picks when building the landing page. Use one `bg` token everywhere so switching is a one-line change. Default to cream until then.
- **Navy body `#2A4A5A`:** secondary text (sub descriptions, paragraphs) on light backgrounds.

**Blob colors** (blobs, cards, highlights, mascot tail)

| Token | Hex | Type | Text on it |
|---|---|---|---|
| red | `#D62828` | dark | white / cream |
| teal | `#219EBC` | dark | white |
| orange | `#F77F00` | light | navy |
| lemon | `#F3DA2E` | light | navy |
| lime | `#82B51F` | light | navy |
| sky | `#8ECAE6` | light | navy |

**Sky soft `#DCEFF8`:** the hero card background and soft cloud tints. Not a blob color.

**Golden `#E0B800`:** the mascot's beak and music note on light backgrounds (lemon is too faint on cream).

**Balance on a page:** about 60% background, about 28% navy, small pops of the blob colors.

**Blob text color depends on the background:**
- **Light background:** navy text on light blobs, white text on dark blobs (red, teal). Either mostly light blobs, or alternating dark / light blobs.
- **Dark background (navy, dark video):** all white text, only on red and teal blobs, alternating.
- **Section headline blobs (one word per headline): always white text**, whatever the blob color (Lian's choice). Light blobs (lemon, lime, orange) are lower contrast with white, so keep these words big (headline size only), never small text.

## Dark mode (draft)

- **Default is light.** A sun / moon toggle in the navbar switches to dark, and the choice is saved for the next visit (it does not follow the device setting).
- **Look: deep navy night** (option A). Page `#061722`, hero card and footer cloud brand navy `#023047` with small stars and a few lemon sparkles, cards `#0B2A3B`, text cream `#F3EBDD`. Blob colors and white blob text stay the same.
- How it works in code: `:root.dark` in `brand/tokens.css` overrides the token values (navy and cream swap roles), and `dark:` classes handle the rest. White clouds hide at night; `Stars` only show at night.
- **Temporary:** the logo and mascot get a thin cream outline in dark mode so their navy doesn't disappear. Lian to make proper light versions later; the step birds show on a white tile in dark mode.

## Typography

Two fonts only.

- **Bubblegum Sans** (`BubblegumSans-Regular.woff2`, 400 only): logo, headlines, blob words, buttons, card titles. Short and loud, up to about 6 words.
- **Figtree** (`Figtree-Variable.woff2`, 300 to 900): descriptions, paragraphs, labels, inputs, all app UI text people read.

Scale (see tokens): display 72 to 96px, h2 48 to 64px, h3 28 to 32px, button 18 to 20px (Bubblegum); lead 18 to 20px, body 16 to 17px, label 14 to 15px / 600, small 13px / 500 (Figtree).

Headlines are navy. To add color to a headline, make one word orange or put it on a blob; never make the whole headline orange (2.5:1 contrast on cream).

## Layout

- **Every landing section follows one pattern:** big Bubblegum headline, one short Figtree line, one button. **No eyebrow** (no small pill or label above the headline; Lian removed them). Centered by default. "From photos to video" sits on the plain page background, with a centered headline and sub; below it, a laptop with a phone in front of its right corner (mascot perched on the phone), then the 4 features as simple text in one row (2 by 2 on tablets, one column on phones). "Made for every feed" sits on the plain page background with a centered headline and sub, then frames at staggered heights with marker-blob sticker labels on their bottom edge, mascot perched on the first. Nothing else unless the section needs cards or a demo.
- **Hero:** sits inside one rounded card (`rounded 28px`, background `sky-soft #DCEFF8`) with a small gap of page background around it. **Only the hero gets this card.** The footer closes the page with its own sky-soft cloud shape. Lian tried cards on "From photos to video" and the FAQ too and removed them so the sky stays special; the other sections sit on the page background or the cloud band, so it doesn't get too much. Inside: centered navy Bubblegum headline with **one blob only, on "render."** (teal, white text). Lian compared all blobs, no blobs and one blob in red, lemon, lime and teal, and picked this. Short sub, one button, white clouds floating in the background, and the product (a 9:16 video frame) peeking up from the bottom edge of the card with small "pop" lines.
- **Cards (How it works):** one row like a fanned hand of cards. The top of each card is a **real screen from the app**, edge to edge with no color behind it (the last one is a still from a real video with a play button), fading out into the title and one line. No step numbers (Lian removed both). Thin `line` border, no shadow. **On desktop** the middle card sits higher and in front, the side cards tilt outward (6°) and sit lower. **On phones** they are a small **deck** (`StepCarousel`): all 3 show, one in front and the other two peeking out behind it on each side (8°). Tap, swipe or use the step labels below, and the picked card slides to the front while the old one tucks in behind. The one blob goes in the headline, on "Post.". Lian swapped out the mascot step drawings because they looked AI-made.
- **Navbar:** lives inside the hero card. Logo (bird + "wrenn") on the left. On the right, links inside a big cream cloud that hangs from the top and is flush with the card's right edge (4 large uneven bumps along the bottom, a round lobe on the left). Navy links, navy Download button with no shadow.
- **Footer:** one big sky-soft cloud drawn as a single continuous outline (`FooterCloud` in `web/src/components/footer-cloud.tsx`), with round bumps on all four sides and no seams. Desktop: 6 bumps top and bottom, 1 per side. Phones: their own tall shape, 3 wide, flat bumps on top and bottom, 3 big bumps per side. White clouds inside, logo top left, navy link columns. No giant wordmark. "© 2026 Wrenn" sits below the cloud on the page background (no "All rights reserved", it contradicts the MIT license). Lian picked sky over navy; separate bump pieces and side circles were tried and dropped because the joins never looked natural.
- Generous vertical spacing between sections (`3xl`). Max content width about 1160px. Phone-first: everything must work at 360px wide with 16px side padding.

## Elevation & Depth

Mostly flat. Depth comes from overlap and tilt, not heavy shadows.
- **Buttons:** flat, no shadow (Lian removed it from both the hero and navbar buttons). A small press-down on click (`translate-y 2px`) is fine.
- **Cards:** one soft shadow `0 10px 30px rgba(0, 0, 0, 0.08)`.
- No glassmorphism, no glows, no gradients.

## Shapes

- **Blobs (marker highlight):** a rounded shape with uneven corners (e.g. `45% 38% 42% 40% / 50% 46% 54% 50%`), roughened by an SVG noise filter (`feTurbulence` fractalNoise, baseFrequency `0.035`, numOctaves `2`, then `feDisplacementMap` scale `14`) so the edges look bumpy and hand-painted. Apply the filter to the color shape only, never the text. Use a different noise seed for neighbouring blobs. Tilt between -1.5° and 1.5°. Reference: `web/src/components/blob-words.tsx` (`BlobWords`, `MarkerFilters`).
- **Cloud edge:** round, uneven bumps on a colored block. Not small, even, hanging scallops. The old `CloudEdge` component (`cloud-edge.tsx`) was removed; the footer now uses `FooterCloud` (see Footer above). Never a hard straight edge between two colored sections.
- **Clouds:** soft, light tint (e.g. `#DCEFF8` on cream), floating in the hero background.
- **W brush:** many thick, rounded strokes zig-zagging, **behind the button area, reaching up to the sub** (not behind the headline, about 640px wide, never wider than the screen; the rounded ends must show in full, never clipped), overlapping like a big crayon scribble (inspo: brush-stroke bg, shape only). Light sky at low opacity. Used in **one place only** (component `Scribble`): behind the Download button. (Lian removed it from the FAQ.)
- **Hand-drawn circle:** wobbly, not a perfect oval. **Active nav item only.** Can draw itself in.
- Buttons are full pills (`rounded.pill`). Cards use `rounded.lg`.

## Components

- **Primary button:** navy, cream text, Bubblegum, pill, no shadow. On a navy background it flips to cream with navy text (`button-on-dark`).
- **Ghost button:** transparent, 2px navy border, navy text.
- **Blob word:** one word per blob, Bubblegum, padding about `0.08em 0.4em 0.14em`, marker-highlight shape (see Shapes), text color by the blob rules in Colors.
- **Card:** blob color background, Bubblegum title, Figtree description, `rounded.lg`, tilted in a fanned group.
- **Navbar:** cream cloud inside the hero card, navy Figtree links, hand-drawn circle on the active link, navy Download button (no shadow).
- **Logo (wordmark):** colorful tail feathers on the left, "wrenn" in navy Bubblegum Sans, golden sound lines after the word (`brand/logo/logo-draft.png`, used as `web/public/wrenn-logo.png`). Use it wherever the name is shown: navbar, README, social profiles.
- **Mascot:** navy body, golden beak and note, 6-color tail. Still used everywhere a character fits: perched on sections, the footer wordmark, the app icon, videos. App icon version: bird on a cream blob in a navy squircle, no note.

**Motion** (follow the Emil Kowalski skills for craft):
- Blob words pop in one by one, on the beat in videos.
- The mascot's music note changes color each time it sings, cycling through the tail colors (the Adarna story).
- Purposeful only: easing with a little overshoot, no generic fades on everything.

## Do's and Don'ts

**Do**
- Keep it alive and playful: tilt, overlap, color pops.
- Use navy for text and buttons, Bubblegum for short loud text, Figtree for everything people read.
- Keep body text 16px or bigger.
- Make neighbouring blobs and cards different colors.
- Keep text big and readable on mute in videos, and away from the corners.

**Don't**
- Eyebrow labels (small pills or text above a section headline). The headline stands alone.
- Pure black text, gradients between brand colors, glassmorphism.
- Red and orange right next to each other.
- White text on sky, lemon, lime or orange.
- Bubblegum for paragraphs, fake bold on Bubblegum, ALL CAPS headlines, or a third font.
- Smooth ovals, perfect pills or circles as blobs (they look digital, not hand-made), blobs on every heading, or more than 3 blob colors in one line.
- The W brush anywhere except the Download button, or the hand-drawn circle anywhere except the active nav item.
- Copying any inspo site's layout, illustrations or colors 1:1.

## Design review fixes (Nov 2026)

- **Section spacing:** sections use `py-xl sm:py-[3.4375rem]` (40px / 55px each side), so the gap between sections is 80px on phones and 110px on larger screens. Never `py-3xl` on both neighbours (it doubled the gap).
- **Product frames** (sample video, "your photos", size frames) never change theme inside: their contents use fixed hex colors, and the frame surface is white by day, cream `#F3EBDD` at night.
- **Made for every feed:** frames have fixed sizes scaled per screen (max 360px tall on desktop), one staggered row from tablet up. On phones it is one big frame (`SizePicker`): tap Reels, Feed, Square or YouTube below it and the frame changes to that shape. On hover or tap the Wrenn logo replaces the text inside the frame. Sticker labels: Reels red, Feed lime, Square orange, YouTube teal (red and orange never touch).
- **Feature rows** (From photos to video): icon on a marker blob, title and line. No border, no cards, no images (Lian tried the bird on each row and a fan of picture cards, and removed both).
- **FAQ:** no boxes. Only the questions show, with no lines between them (Lian removed the dividers); click one and the answer slides open (Lian: all answers at once was too much).
- **Navbar:** links are Home, How it works, Sizes (`#templates`). The hand-drawn circle draws itself once on load (about 700ms) around Home; clicks just move it.
- **Motion groups:** a parent with `data-reveal-group` reveals all its children together, left to right, 70ms apart. Used on the How it works row, feature rows, size frames and FAQ list.
- **Phone step cards** loop like a deck of cards: step 1 starts in front; a quick flick swipes.
- **W scribble in dark mode:** teal at low opacity, so it stays a soft mark.
- **Footer stars** sit only in the cloud bumps, never over text.


## Desktop app screens (Lian, 2026-11-30)

Decided while trying many versions on the app. Follow these in `desktop/`, they win over the general card rules above.

- **No shadows anywhere in the app.** Separation comes from a border or a soft tint. (Lian: "don't add shadows".)
- **Not everything gets a frame.** Only the main thing to pick on a screen gets the crayon frame, or every card looks equally important.
- **Template and Home cards** (`TemplateAccent.tsx`: `CardFrame`, `CardEdge`, `TemplateAccent`): no fill, page background behind them. A **crayon frame** in navy (the landing page's "Made for every feed" line: `#crayon` filter, a bold pass and a faint offset pass), turning the template's color on hover and keyboard focus. A **colored line down the left** that follows the rounded corners, same crayon roughness. The template's **icon on a marker blob** in the top right (like the landing page FAQ icons), ink icon on a light blob. Short cards: no minimum height. Yellow uses **golden** for lines on the light page (lemon is hard to see), lemon at night.
- **Icons on the blobs:** simple, one idea each. Feature walkthrough: cursor clicking. Logo reveal: puzzle piece. Moving words: "Aa". Product launch: megaphone. Explainer: message bubble with dots. Showreel: film strip. Make from a template: play. Edit my video: scissors. My own prompt: pencil. Lian rejected: sparkles, a phone (looked like a mouse), a sun, three dots in a row, big cut-off shapes, Lucide icons.
- **Tried and rejected for cards:** full blob color fills (too loud), soft tint fills, white fills, a gradient glow from the bottom, scalloped left edge, a solid navy border.
- **Sidebar:** works like YouTube's. A top bar holds the menu button (☰) and the full-size logo. Full sidebar: icon and label side by side on a soft navy tint (`bg-navy/[0.04]`), no border. Small: a thin rail, label under the icon, no panel.
- **Video cards:** same soft tint as the sidebar, crayon frame only on hover.
- **Text boxes:** one focus line only, a teal border (no second ring).
