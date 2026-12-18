# Video color fix

Roadmap idea from 2026-12-17: the saved MP4 doesn't say which color format it uses, so some players show the colors slightly off.

## What I found (tested 2026-12-18)

- Wrenn sends RGB pixels to ffmpeg and asks for `yuv420p`. ffmpeg then converts with the old TV standard (BT.601) by default.
- The MP4 has no color tag. Players see an HD video with no tag and assume the newer standard (BT.709).
- The two don't match, so colors shift. Test: brand orange `#FB8500` (251, 133, 0) plays back as `#FF8800` (255, 136, 0). Same idea for every color, a little more saturated and brighter.
- With the fix, the same orange plays back as (251, 132, 1). Off by 1, which is normal rounding.

## The fix

One change in `desktop/src/main/render/render.ts`, in the ffmpeg output arguments:

- Convert with BT.709: `-vf scale=out_color_matrix=bt709:out_range=tv,format=yuv420p` (replaces `-pix_fmt yuv420p`)
- Tag the file: `-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv`

Why: now the math and the label both say BT.709, which is what phones, browsers and social apps expect for HD video.

No new packages. Speed should be the same (ffmpeg was already doing a conversion).

## Steps

1. Test first: `tests/color.spec.ts` renders a small scene that is one solid brand orange, then checks (a) ffmpeg reports `bt709` for the file and (b) the middle pixel, read back as BT.709, is within 3 of (251, 133, 0). It fails before the fix.
2. Change the ffmpeg arguments. Test passes.
3. Run the rest of the tests and the typecheck.

## For Lian to check

Render one real video and open it next to the old one on your phone. The orange and teal blobs should look the same as in the app.
