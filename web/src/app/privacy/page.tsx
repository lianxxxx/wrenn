import type { Metadata } from "next";
import { SimplePage } from "@/components/simple-page";

export const metadata: Metadata = {
  title: "Privacy",
  alternates: { canonical: "/privacy" },
  openGraph: { title: "Privacy · Wrenn", url: "/privacy", siteName: "Wrenn", type: "website" },
  description: "What Wrenn keeps on your computer, and what goes to Claude, ChatGPT, OpenRouter, Gemini and ElevenLabs when you use them.",
};

// Matches desktop/src/main (jobs.ts, settings.ts, ai/claude.ts, ai/codex.ts, audio/elevenlabs.ts). Update this page when those change.
export default function PrivacyPage() {
  return (
    <SimplePage title="Privacy" updated="December 2026">
      <p>
        Short version: <b className="text-navy">Wrenn has no servers, no accounts and no tracking.</b> We never see
        your files. The only places your stuff goes are the services you set up yourself: Claude, ChatGPT or a free
        AI, and ElevenLabs if you add a key.
      </p>

      <h2>What stays on your computer</h2>
      <ul>
        <li>
          Your finished videos. They are saved as MP4 files in the Wrenn folder inside your Videos folder.
        </li>
        <li>
          Your settings, in a small file in Wrenn&apos;s app folder. If you add an ElevenLabs key, it&apos;s encrypted
          with Windows&apos; own protection before it&apos;s saved. On the rare computer where that isn&apos;t
          available, the key is saved as plain text in that same file.
        </li>
        <li>
          A working folder for each video. When you click &quot;Make my video&quot;, Wrenn copies the photos, screen recordings, logo
          and song you added into a new folder in its app folder, next to the details you typed (brand name, ending
          text, size, length and vibe). Wrenn keeps these folders for 30 days, so you can still use
          &quot;Fix this&quot; on the video, and then deletes them. Your original files are never moved or changed.
        </li>
      </ul>

      <h2>Claude or ChatGPT</h2>
      <p>
        Wrenn builds your video with the AI you pick, signed in to your own account. For Claude that&apos;s Claude
        Code, and for ChatGPT it&apos;s Codex, ChatGPT&apos;s coding helper. Wrenn runs it in the background inside
        that video&apos;s working folder. It reads the files and details in there to make your scenes, so they are
        sent to the company behind it:
      </p>
      <ul>
        <li>
          Claude: sent to Anthropic, under your Claude account and{" "}
          <a href="https://www.anthropic.com/legal/privacy">Anthropic&apos;s privacy policy</a>.
        </li>
        <li>
          ChatGPT: sent to OpenAI, under your OpenAI account and{" "}
          <a href="https://openai.com/policies/privacy-policy/">OpenAI&apos;s privacy policy</a>.
        </li>
      </ul>
      <p>
        If you pick your project folder, the files that show how your app looks are sent too: styles, page code,
        pictures, fonts and the README. Wrenn leaves out .env files, keys, databases, exports, and any text file that
        looks like it holds a password or key, and shows you how many files there are before anything is sent. No
        check is perfect, and pictures aren&apos;t checked, so don&apos;t pick a folder with private information in it.
      </p>
      <p>
        Wrenn never reads or saves your login. It only asks Claude Code or
        Codex whether it&apos;s installed and signed in, so it can tell you if something needs fixing.
      </p>

      <h2>Free (OpenRouter or Google Gemini)</h2>
      <p>
        If you pick Free, Wrenn sends the same files and details, with your own free key, to the service you chose:
      </p>
      <ul>
        <li>
          OpenRouter: sent to OpenRouter and the company that runs the free model, under{" "}
          <a href="https://openrouter.ai/privacy">OpenRouter&apos;s privacy policy</a>.
        </li>
        <li>
          Google Gemini: sent to Google, under <a href="https://policies.google.com/privacy">Google&apos;s privacy policy</a>.
        </li>
      </ul>
      <p>
        Some free models may use what you send to train their AI, so don&apos;t add anything private. If you save a key
        for both, Wrenn uses the other one when the first is full.
      </p>

      <h2>ElevenLabs (optional)</h2>
      <p>
        You can add your own ElevenLabs key in Settings. Wrenn only uses it for two things. When you pick
        &quot;A new song&quot;, it sends a short description of the style of music (based on the vibe you picked) and
        how long the song should be. When you pick an AI voice, it sends the words the voice should say. No photos or
        videos are sent. This falls
        under <a href="https://elevenlabs.io/privacy-policy">ElevenLabs&apos; privacy policy</a> and your ElevenLabs
        plan. Without a key, nothing goes to ElevenLabs.
      </p>

      <h2>Updates</h2>
      <p>
        When Wrenn starts, it checks GitHub Releases for a new version and downloads it in the background. That&apos;s a normal request to GitHub, like opening a
        web page, so GitHub sees your IP address. It doesn&apos;t include your files or anything about your videos.
      </p>

      <h2>Only when you use them</h2>
      <ul>
        <li>
          Your website link: Wrenn opens the page on your computer, like a browser, to take pictures of it and read its
          logo, colors and fonts. The site sees a normal visit.
        </li>
        <li>A GitHub release link: Wrenn asks GitHub for the public release notes.</li>
        <li>
          Subtitles: the first time, Wrenn downloads the speech model (about 80 MB) from Hugging Face. After that it
          listens on your own computer, and your voice is never sent anywhere for subtitles.
        </li>
      </ul>

      <h2>What Wrenn doesn&apos;t do</h2>
      <ul>
        <li>No account or sign-up.</li>
        <li>No analytics, tracking or ads in the app.</li>
        <li>No selling or sharing your data. We never have it in the first place.</li>
      </ul>

      <h2>This website</h2>
      <p>
        This website has no analytics, cookies or ads. If you switch to dark mode, your browser remembers that
        choice on your own device. The site is hosted on Vercel, which, like any web host, may keep basic request
        logs (such as IP addresses) to keep the site running.
      </p>

      <h2>Questions</h2>
      <p>If something here is unclear, open an issue on Wrenn&apos;s GitHub page.</p>
    </SimplePage>
  );
}
