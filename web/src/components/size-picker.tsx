"use client";

import Image from "next/image";
import { useState } from "react";
import { BlobWords, type BlobWord } from "@/components/blob-words";

// "Made for every feed" on phones: one crayon frame. Tap a size and the frame changes to that shape.
// Bigger screens show all 4 frames in a row instead (crayon-frames.tsx).

export type VideoSize = { label: BlobWord; size: string; ratio: string; where: string; w: number; h: number };

// The frame is as big as it can be inside this box (px)
const MAX_W = 290;
const MAX_H = 320;

/** The crayon line: a bold pass and a faint offset pass, both roughened by the #crayon filter (crayon-frames.tsx) */
export function CrayonLine() {
  return (
    <>
      <div aria-hidden className="absolute inset-[3px] rounded-[16px] border-4 border-current" style={{ filter: "url(#crayon)" }} />
      <div aria-hidden className="absolute inset-[5px] translate-y-px rounded-[18px] border-[1.5px] border-current opacity-45" style={{ filter: "url(#crayon)" }} />
    </>
  );
}

export function SizePicker({ sizes }: { sizes: VideoSize[] }) {
  const [picked, setPicked] = useState(0);
  const s = sizes[picked];
  const scale = Math.min(MAX_W / s.w, MAX_H / s.h);

  return (
    <div data-reveal="rise" className="sm:hidden">
      {/* Fixed height, so the labels stay in place while the frame changes */}
      <div className="flex items-end justify-center" style={{ height: MAX_H }}>
        <div
          className="relative grid shrink-0 place-items-center text-navy motion-safe:transition-[width,height] motion-safe:duration-300 motion-safe:ease-(--ease-pop)"
          style={{ width: s.w * scale, height: s.h * scale }}
        >
          {/* Draft PNG from brand/mascot/, swap for the SVG once it's traced */}
          <Image
            src="/wrenn-bird.png"
            alt=""
            width={1462}
            height={1076}
            sizes="80px"
            className="absolute -top-[3.3rem] left-2 z-10 w-20 dark:[filter:drop-shadow(0_0_1px_#f3ebdd)_drop-shadow(0_0_1px_#f3ebdd)]"
          />
          <CrayonLine />
          <p aria-live="polite" className="relative flex flex-col items-center gap-xs px-md text-center">
            <span className="font-display text-4xl leading-tight">{s.ratio}</span>
            <span className="text-[0.875rem] leading-snug text-navy-body">{s.where}</span>
            <span className="text-[0.8125rem] text-navy-body">{s.size}</span>
          </p>
        </div>
      </div>

      <div role="group" aria-label="Video size" className="mt-lg flex justify-center gap-xs">
        {sizes.map((x, i) => (
          <button
            key={x.size}
            type="button"
            aria-pressed={i === picked}
            onClick={() => setPicked(i)}
            className={`rounded-pill p-1 transition-[opacity,transform] duration-200 motion-reduce:transition-none ${i === picked ? "-rotate-3 scale-110" : "opacity-45"}`}
          >
            <BlobWords className="text-lg" offset={i} words={[x.label]} />
          </button>
        ))}
      </div>
    </div>
  );
}
