"use client";

import { useEffect, useRef, useState } from "react";

// A device with a video playing inside it. The frame is part of the video itself
// (iPhone 14 and MacBook Air mockups by Mobile FIRST, webmobilefirst.com, free for
// commercial use; their license doesn't allow sharing the empty frame file, so only the
// finished videos are in the repo).
//
// Chrome, Edge and Firefox play the WebM, which has a see-through background.
// Safari can't show see-through video, so it gets an MP4 with the page color behind the
// device: name.mp4 on the light page, name-dark.mp4 on the dark page (swapped when the
// theme changes, keeping the spot in the video).
// It plays muted on a loop. With reduced motion it stays paused on its poster.

// The phone's outline (body and side buttons), measured from the mockup. The phone sits in front of
// the laptop, so Safari's video needs its page-colored corners trimmed off.
const PHONE_OUTLINE = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 393 800" preserveAspectRatio="none">' +
    '<rect x="4.5" y="1.5" width="386" height="795" rx="60.5"/>' +
    '<rect x="1.5" y="145" width="8" height="28"/><rect x="2.5" y="198" width="8" height="55"/>' +
    '<rect x="2.5" y="268" width="8" height="56"/><rect x="384" y="217" width="8.5" height="87"/></svg>',
)}") 0 0 / 100% 100% no-repeat`;

function isSafari(): boolean {
  const ua = navigator.userAgent;
  return /safari/i.test(ua) && !/chrome|chromium|crios|edg|fxios|android/i.test(ua);
}
const pageIsDark = () => document.documentElement.classList.contains("dark");

export function DeviceVideo({
  name,
  label,
  width,
  height,
  className = "",
  phone = false,
}: {
  /** File name in public/demo, without the extension (name.webm, name.mp4, name-dark.mp4, name-poster.png) */
  name: string;
  label: string;
  width: number;
  height: number;
  className?: string;
  /** Trim the video to the phone's outline */
  phone?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  // Only set on Safari: the MP4 that matches the theme
  const [safariSrc, setSafariSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!isSafari()) return;
    const pick = () => setSafariSrc(`/demo/${name}${pageIsDark() ? "-dark" : ""}.mp4`);
    pick();
    const observer = new MutationObserver(pick);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [name]);

  // Start playing, and keep the same spot when Safari swaps the light/dark file
  useEffect(() => {
    const v = video.current;
    if (!v || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const at = v.currentTime;
    if (safariSrc) {
      v.load();
      v.addEventListener("loadedmetadata", () => (v.currentTime = at), { once: true });
    }
    v.play().catch(() => {
      // Autoplay blocked: the poster stays
    });
  }, [safariSrc]);

  return (
    <video
      ref={video}
      poster={`/demo/${name}-poster.png`}
      muted
      loop
      playsInline
      preload="metadata"
      aria-label={label}
      width={width}
      height={height}
      className={`block h-auto w-full ${className}`}
      style={phone ? { mask: PHONE_OUTLINE } : undefined}
    >
      {safariSrc ? (
        <source key={safariSrc} src={safariSrc} type="video/mp4" />
      ) : (
        <>
          <source src={`/demo/${name}.webm`} type="video/webm" />
          <source src={`/demo/${name}.mp4`} type="video/mp4" />
        </>
      )}
    </video>
  );
}
