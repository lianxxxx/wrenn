import { BlobWords } from "@/components/blob-words";
import { IconBlob } from "@/components/icon-blob";
import { SectionHeading } from "@/components/section-heading";

// FAQ for non-tech visitors. Only the questions show; click one to open its answer.
// It uses the browser's own <details>, so it works with the keyboard, with find-in-page and without
// JavaScript. Two columns on bigger screens, one on phones, no lines or boxes.
// The setup steps match the buttons on the app's setup screen (desktop/src/renderer/src/screens/Setup.tsx).

// Simple line icons (24x24), in the same order as the questions below
const icons = [
  // Free: a tag
  <path key="free" d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9zM7.5 7.5h.01" />,
  // How many: stacked layers
  <path key="many" d="M12 3 3 8l9 5 9-5-9-5zM3 13l9 5 9-5" />,
  // Editing: scissors
  <path key="edit" d="M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.1 7.9 20 20M8.1 16.1 20 4" />,
  // Set up: a terminal
  <path key="setup" d="M4 5h16v14H4zM8 10l2 2-2 2M12 14h4" />,
  // ElevenLabs: a microphone
  <path key="voice" d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" />,
  // Private: a lock
  <path key="private" d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />,
  // Sizes: two frames
  <path key="sizes" d="M3 7h8v14H3zM14 4h7v7h-7zM14 15h7v6h-7z" />,
  // Bird: a music note
  <path key="bird" d="M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />,
  // What you need: a checklist
  <path key="needs" d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />,
  // Mac: a laptop
  <path key="mac" d="M5 5h14v10H5zM2 19h20" />,
  // Claude Code video: a play button
  <path key="claude-video" d="M4 5h16v14H4zM10 9v6l5-3z" />,
  // Product demo: a phone
  <path key="demo" d="M8 3h8v18H8zM11 18h2" />,
];

// Exported so the page can turn it into FAQPage structured data (app/page.tsx).
// The last two come from Google's "People also ask" boxes (docs/seo/2026-12-07.md).
export const faqs: { q: string; a: string; steps?: string[] }[] = [
  {
    q: "Is Wrenn really free?",
    a: "Yes. Wrenn is free, with no sign-up, and it can build your videos with a free AI from OpenRouter or Google Gemini. You make a free key on their site and paste it in Wrenn. If you already pay for Claude or ChatGPT, use that instead and you'll get better videos. There's a small \"Made with Wrenn\" label on the last second, and you can turn it off in Settings.",
  },
  {
    q: "How many videos can I make?",
    a: "Wrenn has no limit, but the AI does. The free ones have a daily limit and get busy, so expect a few videos a day and some waiting. With Claude or ChatGPT, each video uses some of your plan. If you hit the limit, you can make more once it resets.",
  },
  {
    q: "Do I need to know video editing?",
    a: "No. You pick a template, add your photos or videos, and click \"Make my video\". Wrenn handles the timing, text, motion and music for you.",
  },
  {
    q: "How do I use Wrenn without a paid plan?",
    steps: [
      "Open Wrenn and pick Free.",
      "Pick OpenRouter or Google Gemini, and click the link to get a free key.",
      "Copy the key, paste it in Wrenn and click Check key.",
    ],
    a: "",
  },
  {
    q: "How do I set up Claude or ChatGPT?",
    steps: [
      "Get a paid plan at claude.ai or chatgpt.com, if you don't have one yet.",
      "Open Wrenn and pick Claude or ChatGPT.",
      "If its helper app isn't on your computer yet (Claude Code for Claude, Codex for ChatGPT), click Install and Wrenn adds it for you.",
      "Click Sign in and log in on the page that opens in your browser. You can switch to the other one later in Settings.",
    ],
    a: "",
  },
  {
    q: "What is ElevenLabs for? Do I need it?",
    a: "No, it's optional. Wrenn already adds music and sound effects for free. ElevenLabs can make a new song just for your video. If you want that, paste your own ElevenLabs API key in Wrenn's settings. The key stays on your computer, and each song uses your own ElevenLabs plan.",
  },
  {
    q: "Are my photos and videos private?",
    a: "Wrenn has no servers, so we never see your files, and your finished videos are saved on your computer. The AI you pick does get the photos and details you add, because it needs them to build your video. Some free AIs may use what you send to train their models, so don't add anything private when you use Free.",
  },
  {
    q: "What sizes can I make?",
    a: "TikTok, Reels and Stories (9:16), Facebook and Instagram feed (4:5), square (1:1), and YouTube or website (16:9).",
  },
  {
    q: "Why a bird?",
    a: "Wrenn's mascot is a wren, a small songbird found mostly in North and South America. The name stuck because \"Wrenn\" sounds like \"render\", which is what it does. The wren isn't from the Philippines, so it got a Filipino touch. Its rainbow tail comes from the Ibong Adarna, the magical bird from Filipino folklore whose song changes its colors.",
  },
  {
    q: "What do I need to run it?",
    a: "A Windows 10 or 11 computer (64-bit), a free OpenRouter or Gemini key (or a paid Claude or ChatGPT plan), and an internet connection while a video is being made, since the AI works online. ElevenLabs is optional.",
  },
  {
    q: "Is there a Mac version?",
    a: "Not yet. Wrenn is Windows only for now.",
  },
  {
    q: "Can Claude Code make a video?",
    a: "Yes. Claude Code can write the code for each scene of a video, and Wrenn records it to MP4. You pick a template and add your screenshots, Wrenn asks your Claude Code to build the scenes, then saves the finished video with music. You never type a prompt. It works with ChatGPT too.",
  },
  {
    q: "How do I make a product demo video for my app?",
    a: "Take a few screenshots or a short screen recording of your app. In Wrenn, pick a template and a size, drop in the files, and add your app name and a call to action. Click \"Make my video\" and you get an MP4 with motion, text and music, ready for TikTok, Reels or YouTube.",
  },
];

const half = Math.ceil(faqs.length / 2);

function FaqRow({ item, index }: { item: (typeof faqs)[number]; index: number }) {
  return (
    <li data-reveal="rise">
      <details className="faq-item group">
        <summary className="flex cursor-pointer list-none items-center gap-md rounded-sm py-md outline-none focus-visible:ring-2 focus-visible:ring-teal [&::-webkit-details-marker]:hidden">
          <IconBlob icon={icons[index]} index={index} />
          <h3 className="flex-1 font-display text-xl leading-tight text-navy">{item.q}</h3>
          <svg
            viewBox="0 0 24 24"
            aria-hidden
            className="size-5 shrink-0 text-navy-body group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-200"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        {/* Left padding = icon (44px) + gap, so the answer lines up with its question */}
        <div className="pb-lg pl-[3.75rem] text-[0.9375rem] leading-relaxed text-navy-body">
          {item.a && <p>{item.a}</p>}
          {item.steps && (
            <ol className="list-decimal space-y-xs pl-lg">
              {item.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
        </div>
      </details>
    </li>
  );
}

export function Faq() {
  return (
    <section id="faq" className="px-md py-xl sm:py-[3.4375rem]">
      <SectionHeading
        title={
          <>
            Questions? We got{" "}
            <span className="inline-flex align-baseline">
              <BlobWords className="" offset={1} pop words={[{ word: "you.", bg: "bg-lime", text: "text-white" }]} />
            </span>
          </>
        }
        sub="The quick answers before you hit download."
      />
      {/* Two separate lists, so opening an answer only moves the questions under it, not the other column */}
      <div data-reveal-group className="mx-auto mt-2xl grid max-w-[1000px] items-start gap-x-2xl text-left md:grid-cols-2">
        {[0, half].map((start) => (
          <ul key={start}>
            {faqs.slice(start, start + half).map((item, i) => (
              <FaqRow key={item.q} item={item} index={start + i} />
            ))}
          </ul>
        ))}
      </div>
    </section>
  );
}
