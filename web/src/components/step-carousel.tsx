"use client";

import { Children, useEffect, useRef, useState } from "react";
import { BlobWords, type BlobWord } from "@/components/blob-words";

// Phone-only deck of 3 cards. All three always show: one in front, the other two peeking out
// behind it, one on each side. Picking a card (tap, swipe or the labels) shuffles the deck:
// the two cards slide apart, then the picked one lands in front and the old one tucks in behind.

// How long the cards slide apart before they swap places (milliseconds)
const APART_MS = 180;
const SWIPE_DISTANCE = 40;
// A quick flick counts as a swipe even when it's short (pixels per millisecond)
const SWIPE_VELOCITY = 0.11;
// Below this it's a tap, however fast
const MIN_FLICK_DISTANCE = 10;

// labels: one marker-blob word per card (Pick, Drop, Render). They are the step picker under the cards.
export function StepCarousel({ children, labels }: { children: React.ReactNode; labels: BlobWord[] }) {
  const cards = Children.toArray(children);
  const [active, setActive] = useState(0);
  // The card on its way to the front, while the two cards are still sliding apart
  const [picked, setPicked] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  // A swipe also ends in a click on the card under the finger; this skips that click
  const swiped = useRef(false);
  const dragStart = useRef<{ x: number; time: number } | null>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Where a card sits compared to the front one: 0 = front, 1 = behind on the right, 2 = behind on the left
  const placeOf = (i: number) => (i - active + cards.length) % cards.length;

  function pick(i: number) {
    // Already in front, or the cards are still moving
    if (i === active || picked !== null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setActive(i);
      return;
    }
    setPicked(i);
    timer.current = window.setTimeout(() => {
      setActive(i);
      setPicked(null);
    }, APART_MS);
  }

  const move = (step: number) => pick((active + step + cards.length) % cards.length);

  function cardStyle(i: number): React.CSSProperties {
    const place = placeOf(i);
    const side = place === 1 ? 1 : -1;
    if (picked !== null && (i === picked || place === 0)) {
      // Sliding apart: the picked card goes out on its own side, the front card the other way
      const out = placeOf(picked) === 1 ? 1 : -1;
      const x = i === picked ? out * 58 : out * -58;
      return { transform: `translateX(${x}%) rotate(${x / 6}deg)`, zIndex: place === 0 ? 20 : 10 };
    }
    if (place === 0) return { transform: "none", zIndex: 20 };
    return { transform: `translate(${side * 17}%, 10px) rotate(${side * 8}deg) scale(0.94)`, zIndex: 10 };
  }

  // Pointer events cover both fingers and a mouse drag
  function handlePointerUp(e: React.PointerEvent) {
    if (dragStart.current === null) return;
    const distance = e.clientX - dragStart.current.x;
    const elapsed = Math.max(1, e.timeStamp - dragStart.current.time);
    dragStart.current = null;
    const flick = Math.abs(distance) >= MIN_FLICK_DISTANCE && Math.abs(distance) / elapsed > SWIPE_VELOCITY;
    if (Math.abs(distance) >= SWIPE_DISTANCE || flick) {
      swiped.current = true;
      move(distance < 0 ? 1 : -1);
    }
  }

  return (
    <div className="mt-2xl sm:hidden">
      <div
        className="grid cursor-grab touch-pan-y select-none justify-center pb-xl active:cursor-grabbing"
        onPointerDown={(e) => {
          swiped.current = false;
          dragStart.current = { x: e.clientX, time: e.timeStamp };
        }}
        onPointerUp={handlePointerUp}
        onDragStart={(e) => e.preventDefault()}
      >
        {cards.map((card, i) => (
          <div
            key={i}
            onClick={() => !swiped.current && pick(i)}
            className="col-start-1 row-start-1 transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
            style={cardStyle(i)}
          >
            {card}
          </div>
        ))}
      </div>

      {/* Step picker: the step names on marker blobs, like the headline highlights.
          The current one pops and tilts, the others fade. Each is well over the 24px tap minimum. */}
      <div className="mt-md flex justify-center gap-xs">
        {cards.map((_, i) => {
          // The label changes right away, without waiting for the cards
          const current = i === (picked ?? active);
          return (
          <button
            key={i}
            type="button"
            aria-label={`Show step ${i + 1}: ${labels[i]?.word ?? ""}`}
            aria-current={current}
            onClick={() => pick(i)}
            className={`rounded-pill p-1 transition-[opacity,transform] duration-200 motion-reduce:transition-none ${current ? "-rotate-3 scale-110 opacity-100" : "opacity-45"}`}
          >
            {labels[i] && <BlobWords className="text-base" offset={i} words={[labels[i]]} />}
          </button>
          );
        })}
      </div>
    </div>
  );
}
