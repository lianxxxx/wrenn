import Image from "next/image";
import { BlobWords, type BlobWord } from "@/components/blob-words";
import { SectionHeading } from "@/components/section-heading";
import { StepCarousel } from "@/components/step-carousel";

// "Tap. Render. Post." with 3 cards fanned like a hand of cards.
// The top of each card is a real screen from the app, edge to edge, fading out into the text.
// Phones: a small deck in StepCarousel, pick a card and it comes to the front.
// Desktop: the middle card sits higher and in front, the side cards tilt outward and sit lower.

// shot = size and place of the screenshot in the top of the card. It's wider than the card, so it
// fills the space and stays readable. The last step shows the app's "Your video is ready" screen.
// play: true would put a play button picture on a card (not used right now).
const steps = [
  {
    title: "Pick a template",
    image: { src: "/steps/pick-screen.png", width: 800, height: 368 },
    body: "Choose a style, a size for TikTok, Reels or YouTube, and a vibe.",
    shot: "left-0 top-[4%] w-[165%]",
    className: "-rotate-6 translate-y-lg",
  },
  {
    title: "Drop your stuff",
    image: { src: "/steps/drop-screen.png", width: 800, height: 394 },
    body: "Add your logo, photos or videos, and your brand name.",
    shot: "left-0 top-0 w-[138%]",
    className: "z-10",
  },
  {
    title: "Hit render",
    image: { src: "/steps/render-screen.png", width: 1200, height: 800 },
    body: "Wrenn makes the video with music and saves it to your computer.",
    // Zoomed on "Your video is ready", starting right of the dark video player so none of it shows
    shot: "-left-[78%] -top-[45%] w-[180%]",
    play: false,
    className: "rotate-6 translate-y-lg",
  },
];

// One marker-blob word per step. Phones: the step picker. Desktop: a row under the cards.
const labels: BlobWord[] = [
  { word: "Pick", bg: "bg-teal", text: "text-white" },
  { word: "Drop", bg: "bg-lime", text: "text-[#023047]" },
  { word: "Render", bg: "bg-lemon", text: "text-[#023047]" },
];

function StepCard({
  step,
  className = "",
  reveal = false,
}: {
  step: (typeof steps)[number];
  className?: string;
  reveal?: boolean;
}) {
  return (
    <article
      data-reveal={reveal ? "rise" : undefined}
      className={`relative shrink-0 overflow-hidden rounded-lg border border-line bg-bg text-center text-navy ${className}`}
    >
      <div className="relative aspect-[3/2] overflow-hidden bg-[#fcfcfa] [mask-image:linear-gradient(#000_60%,transparent)]">
        <Image
          {...step.image}
          alt={`${step.title} in Wrenn`}
          sizes="500px"
          className={`absolute h-auto max-w-none ${step.shot}`}
        />
        {step.play && (
          <span aria-hidden className="absolute left-1/2 top-[44%] grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#023047] text-[#fff8ec] lg:size-16">
            <svg viewBox="0 0 24 24" className="size-7 translate-x-0.5 lg:size-8" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d="M8 5.5v13l10-6.5z" />
            </svg>
          </span>
        )}
      </div>
      <div className="px-md pb-xl pt-sm lg:px-lg">
        <h3 className="font-display text-2xl leading-tight lg:text-3xl">
          {step.title}
        </h3>
        <p className="mt-sm text-[0.9375rem] leading-relaxed">{step.body}</p>
      </div>
    </article>
  );
}

export function HowItWorks() {
  return (
    <section id="how-it-works" className="overflow-hidden px-md py-xl sm:py-[3.4375rem]">
      <SectionHeading
        title={
          <>
            Tap. Render.{" "}
            <span className="inline-flex align-baseline">
              <BlobWords className="" offset={1} pop words={[{ word: "Post.", bg: "bg-lemon", text: "text-white" }]} />
            </span>
          </>
        }
        sub="Make a promo video in three steps: no editing, no timeline."
      />
      <StepCarousel labels={labels}>
        {steps.map((step) => (
          <StepCard key={step.title} step={step} className="h-full w-[250px]" />
        ))}
      </StepCarousel>

      {/* One reveal group: the offset cards would otherwise come in out of order */}
      <div data-reveal-group className="mt-2xl hidden items-stretch justify-center pb-2xl sm:flex">
        {steps.map((step) => (
          <StepCard
            key={step.title}
            step={step}
            reveal
            className={`-mx-1 w-[212px] lg:w-[310px] ${step.className}`}
          />
        ))}
      </div>

      {/* Desktop: the same step words as the phone picker, under the cards (labels only, not buttons) */}
      <div className="hidden justify-center gap-sm sm:flex">
        {labels.map((label, i) => (
          <BlobWords key={label.word} className="text-lg lg:text-xl" offset={i} words={[label]} />
        ))}
      </div>
    </section>
  );
}
