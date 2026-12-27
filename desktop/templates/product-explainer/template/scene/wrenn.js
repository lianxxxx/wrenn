/*
  wrenn.js: small helpers for Wrenn video scenes.

  Plain script (no modules, no build step). Load it right after GSAP:
    <script src="vendor/gsap.min.js"></script>
    <script src="wrenn.js"></script>

  The contract with the Wrenn renderer:
    window.WRENN      = { width, height, fps: 30, duration }   (duration in seconds)
    window.seek(t)    jumps the paused master timeline to t seconds. Returns a Promise
                      (it waits for screen recordings to finish seeking). Always await it.
    window.wrennReady a Promise that resolves once fonts, images and videos are loaded
                      and the first frame is drawn. It rejects if something is missing.

  Everything moves only through the paused GSAP timeline, so the same t always
  gives the same picture.
*/
(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // Ready promise. Made right away, so the renderer can await it at any time.
  // ---------------------------------------------------------------------------
  let resolveReady;
  let rejectReady;
  window.wrennReady = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  // Stop "unhandled rejection" noise; the renderer still sees the rejection.
  window.wrennReady.catch(() => {});

  // ---------------------------------------------------------------------------
  // Determinism guard: CSS animations and transitions would run on the clock,
  // not on the timeline, so they are switched off for the whole page.
  // ---------------------------------------------------------------------------
  const guard = document.createElement("style");
  guard.textContent =
    "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}";
  document.head.appendChild(guard);

  // Note: GSAP tweens made outside the master timeline (gsap.to, gsap.from)
  // would play in real time. Only use tl.to / tl.from / tl.fromTo / tl.set,
  // and gsap.set for starting positions (it applies right away and never moves).

  // ---------------------------------------------------------------------------
  // Sizes and vibes
  // ---------------------------------------------------------------------------
  const SIZES = {
    reels: { width: 1080, height: 1920 },
    feed: { width: 1080, height: 1350 },
    square: { width: 1080, height: 1080 },
    youtube: { width: 1920, height: 1080 },
  };

  // speed > 1 means faster. Use v.d(seconds) to scale any duration by the vibe.
  const VIBES = {
    playful: { enter: "back.out(1.4)", exit: "power3.in", move: "power3.inOut", pop: "back.out(1.8)", speed: 1.1, stagger: 0.06 },
    clean: { enter: "expo.out", exit: "power3.in", move: "expo.inOut", pop: "back.out(1.2)", speed: 1, stagger: 0.05 },
    bold: { enter: "expo.out", exit: "power4.in", move: "power4.inOut", pop: "back.out(1.6)", speed: 1.25, stagger: 0.04 },
    calm: { enter: "power3.out", exit: "power2.in", move: "power2.inOut", pop: "back.out(1.1)", speed: 0.8, stagger: 0.08 },
  };

  function vibe(name) {
    const base = VIBES[name] || VIBES.clean;
    return Object.assign({ name: VIBES[name] ? name : "clean" }, base, {
      d: (seconds) => seconds / base.speed,
    });
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  // ---------------------------------------------------------------------------
  // Canvas: sets the page size and gives back handy numbers for layout.
  //   const C = Wrenn.canvas("reels")  or  Wrenn.canvas({ width: 1080, height: 1920 })
  //   C.u        1% of the shorter side, in px (also CSS var --u)
  //   C.safe     the box everything important must stay inside (6% in from each edge)
  //   C.shape    "portrait", "landscape" or "square" (also a class on <body>)
  // ---------------------------------------------------------------------------
  let canvasInfo = null;

  function canvas(size) {
    const dims = typeof size === "string" ? SIZES[size] : size;
    if (!dims) throw new Error('Unknown size "' + size + '". Use reels, feed, square or youtube.');
    const { width, height } = dims;
    const u = Math.min(width, height) / 100;
    const insetX = Math.round(width * 0.06);
    const insetY = Math.round(height * 0.06);
    const shape = width === height ? "square" : height > width ? "portrait" : "landscape";

    const root = document.documentElement;
    root.style.setProperty("--w", width + "px");
    root.style.setProperty("--h", height + "px");
    root.style.setProperty("--u", u + "px");
    root.style.width = width + "px";
    root.style.height = height + "px";
    document.body.style.width = width + "px";
    document.body.style.height = height + "px";
    document.body.classList.add("is-" + shape);

    canvasInfo = {
      width,
      height,
      u,
      shape,
      cx: width / 2,
      cy: height / 2,
      safe: {
        left: insetX,
        top: insetY,
        right: width - insetX,
        bottom: height - insetY,
        width: width - insetX * 2,
        height: height - insetY * 2,
      },
    };
    return canvasInfo;
  }

  // ---------------------------------------------------------------------------
  // Timing: splits the video into Hook, Features, Logo and Ending.
  //   Wrenn.timing(15, 4) -> [{ name: "hook", start, end }, { name: "feature", index: 0, ... }, ...]
  // Each part also has .dur. Feel free to adjust, this is just a fair start.
  // ---------------------------------------------------------------------------
  function timing(duration, featureCount) {
    const n = Math.max(0, featureCount | 0);
    let hook = clamp(duration * 0.13, 1.8, 5);
    let logo = clamp(duration * 0.1, 1.4, 4);
    let ending = clamp(duration * 0.12, 1.6, 5);
    if (n === 0) {
      const extra = duration - hook - logo - ending;
      hook += extra * 0.5;
      logo += extra * 0.25;
      ending += extra * 0.25;
    }
    const each = n ? (duration - hook - logo - ending) / n : 0;

    const parts = [];
    let t = 0;
    const push = (part, dur) => {
      parts.push(Object.assign(part, { start: t, end: t + dur, dur }));
      t += dur;
    };
    push({ name: "hook" }, hook);
    for (let i = 0; i < n; i++) push({ name: "feature", index: i }, each);
    push({ name: "logo" }, logo);
    push({ name: "ending" }, ending);
    return parts;
  }

  // ---------------------------------------------------------------------------
  // Loading assets
  // ---------------------------------------------------------------------------
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "sync";
      img.onload = () => img.decode().then(() => resolve(img), () => resolve(img));
      img.onerror = () => reject(new Error("Could not load image: " + src));
      img.src = src;
    });
  }

  function loadImages(srcs) {
    return Promise.all(srcs.map(loadImage));
  }

  // Screen recordings. Never autoplay: frames are picked by seek().
  function loadVideo(src) {
    return new Promise((resolve, reject) => {
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.autoplay = false;
      const ok = () => {
        video.pause();
        resolve(video);
      };
      video.addEventListener("loadeddata", ok, { once: true });
      video.addEventListener("error", () => reject(new Error("Could not load video: " + src)), { once: true });
      video.src = src;
      video.load();
    });
  }

  // Waits for every @font-face on the page. Call it before measuring text.
  async function fontsReady() {
    const faces = Array.from(document.fonts);
    await Promise.all(
      faces.map((f) =>
        f.load().catch(() => console.warn("[wrenn] Font did not load: " + f.family))
      )
    );
    await document.fonts.ready;
  }

  // ---------------------------------------------------------------------------
  // Videos synced to the timeline
  //   Wrenn.syncVideo(video, { start: 4.2, from: 0, rate: 1 })
  //   start: timeline second where the clip begins, from: second inside the clip.
  // ---------------------------------------------------------------------------
  const syncedVideos = [];

  function syncVideo(video, opts) {
    const o = Object.assign({ start: 0, from: 0, rate: 1 }, opts);
    syncedVideos.push({ video, start: o.start, from: o.from, rate: o.rate });
    return video;
  }

  function seekVideo(item, t) {
    const v = item.video;
    const end = isFinite(v.duration) ? Math.max(0, v.duration - 0.04) : 0;
    const target = clamp(item.from + (t - item.start) * item.rate, 0, end);
    if (Math.abs(v.currentTime - target) < 0.0005) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        console.warn("[wrenn] Video seek timed out at " + target.toFixed(3));
        resolve();
      }, 5000);
      v.addEventListener(
        "seeked",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
      v.currentTime = target;
    });
  }

  // ---------------------------------------------------------------------------
  // Install: hooks the master timeline up to the renderer. Call it last.
  //   Wrenn.install({ timeline: tl, duration: 15 })
  // ---------------------------------------------------------------------------
  let master = null;
  let total = 0;

  function seek(t) {
    if (!master) return Promise.reject(new Error("Wrenn.install() was not called yet."));
    const time = clamp(Number(t) || 0, 0, total);
    master.seek(time, false);
    if (!syncedVideos.length) return Promise.resolve();
    return Promise.all(syncedVideos.map((item) => seekVideo(item, time))).then(() => undefined);
  }

  async function waitForPageAssets() {
    const imgs = Array.from(document.images);
    await Promise.all(
      imgs.map((img) =>
        img.complete && img.naturalWidth > 0
          ? img.decode().catch(() => {})
          : new Promise((resolve, reject) => {
              img.addEventListener("load", resolve, { once: true });
              img.addEventListener("error", () => reject(new Error("Could not load image: " + img.src)), { once: true });
            })
      )
    );
    const videos = Array.from(document.querySelectorAll("video"));
    await Promise.all(
      videos.map((v) =>
        v.readyState >= 2
          ? null
          : new Promise((resolve, reject) => {
              v.addEventListener("loadeddata", resolve, { once: true });
              v.addEventListener("error", () => reject(new Error("Could not load video: " + v.src)), { once: true });
            })
      )
    );
    await fontsReady();
    // The device mockup styles, if Wrenn.mockup() was used
    if (mockupCssLoaded) await mockupCssLoaded;
  }

  function install(opts) {
    const timeline = opts && opts.timeline;
    const duration = Number(opts && opts.duration);
    if (!canvasInfo) throw new Error("Call Wrenn.canvas(size) before Wrenn.install().");
    if (!timeline) throw new Error("Wrenn.install() needs { timeline }.");
    if (!(duration > 0)) throw new Error("Wrenn.install() needs { duration } in seconds.");

    if (timeline.duration() > duration + 0.001) {
      console.warn(
        "[wrenn] Timeline is " + timeline.duration().toFixed(2) + "s but the video is " + duration + "s. The end will be cut."
      );
    }
    timeline.pause();
    timeline.set({}, {}, duration); // pad so the timeline is at least the full length

    master = timeline;
    total = duration;
    window.WRENN = Object.freeze({
      width: canvasInfo.width,
      height: canvasInfo.height,
      fps: 30,
      duration: duration,
    });
    window.seek = seek;
    if (soundHits.length) {
      window.WRENN_SOUND = sound();
      console.log("[wrenn] scene/sound.json:\n" + JSON.stringify(window.WRENN_SOUND, null, 2));
    }

    waitForPageAssets()
      .then(() => seek(0))
      .then(() => {
        if (location.hash.indexOf("debug") !== -1) showSafeArea();
        resolveReady(window.WRENN);
      })
      .catch(fail);
  }

  // Use as: (async () => { ... })().catch(Wrenn.fail)
  function fail(err) {
    console.error("[wrenn]", err);
    rejectReady(err instanceof Error ? err : new Error(String(err)));
  }

  // ---------------------------------------------------------------------------
  // Device frames, drawn in CSS
  //   const d = Wrenn.device(img, { maxWidth, maxHeight, kind: "auto" })
  //   parent.appendChild(d.el)
  //   d.focus(tl, { x: 0.7, y: 0.3, zoom: 1.8, at: 3, duration: 1.2, ease })
  // kind "auto" picks a phone for tall screenshots and a browser window otherwise.
  // Pass { aspect } (height / width) when the media is not an image or video.
  // ---------------------------------------------------------------------------
  const deviceCss = `
    .wrenn-device { position: absolute; will-change: transform; }
    .wrenn-screen { position: relative; overflow: hidden; background: #fff; }
    .wrenn-pan { position: absolute; left: 0; top: 0; width: 100%; height: 100%; transform-origin: 0 0; will-change: transform; }
    .wrenn-pan > img, .wrenn-pan > video, .wrenn-pan > .wrenn-fill { display: block; width: 100%; height: 100%; object-fit: cover; }
    .wrenn-browser { background: var(--device-body, #f4f4f2); box-shadow: 0 calc(var(--u) * 1.2) calc(var(--u) * 4) rgba(0,0,0,.10), 0 0 0 1px rgba(0,0,0,.07); }
    .wrenn-browser .wrenn-bar { display: flex; align-items: center; gap: calc(var(--bar) * 0.28); padding: 0 calc(var(--bar) * 0.45); height: var(--bar); }
    .wrenn-browser .wrenn-bar i { width: calc(var(--bar) * 0.26); height: calc(var(--bar) * 0.26); border-radius: 50%; background: var(--device-dots, rgba(0,0,0,.18)); }
    .wrenn-phone { background: var(--device-body, #121214); box-shadow: 0 calc(var(--u) * 1.4) calc(var(--u) * 4.5) rgba(0,0,0,.16), inset 0 0 0 2px rgba(255,255,255,.08); }
    .wrenn-phone .wrenn-notch { position: absolute; left: 50%; top: calc(var(--bez) * 1.6); width: 26%; height: calc(var(--bez) * 2.2); transform: translateX(-50%); border-radius: 999px; background: var(--device-body, #121214); z-index: 2; }
  `;
  let deviceCssAdded = false;

  // One picture can only sit in one place on the page: putting it somewhere else takes it out of
  // the first place, and that frame goes white. So every use after the first gets a copy.
  const placed = new WeakSet();

  function own(media) {
    if (!placed.has(media)) {
      placed.add(media);
      return media;
    }
    const copy = media.cloneNode();
    copy.removeAttribute("style");
    if (copy.tagName === "VIDEO") copy.muted = true;
    return copy;
  }

  function mediaAspect(media, fallback) {
    if (fallback) return fallback;
    if (media.naturalWidth) return media.naturalHeight / media.naturalWidth;
    if (media.videoWidth) return media.videoHeight / media.videoWidth;
    throw new Error("Wrenn.device: media is not loaded yet, or pass { aspect }.");
  }

  function device(media, opts) {
    if (!deviceCssAdded) {
      const s = document.createElement("style");
      s.textContent = deviceCss;
      document.head.appendChild(s);
      deviceCssAdded = true;
    }
    const C = canvasInfo || { safe: { width: 1000, height: 1000 }, u: 10 };
    const o = Object.assign({ kind: "auto", maxWidth: C.safe.width, maxHeight: C.safe.height }, opts);
    const aspect = mediaAspect(media, o.aspect);
    media = own(media);
    const kind = o.kind === "auto" ? (aspect > 1.25 ? "phone" : "browser") : o.kind;

    const el = document.createElement("div");
    el.className = "wrenn-device wrenn-" + kind;
    const screen = document.createElement("div");
    screen.className = "wrenn-screen";
    const pan = document.createElement("div");
    pan.className = "wrenn-pan";
    pan.appendChild(media);
    screen.appendChild(pan);

    let width, screenW, screenH;
    if (kind === "phone") {
      // bezel and corner sizes are a share of the phone width
      const fit = (w) => ({ w, sw: w * 0.93, sh: w * 0.93 * aspect, h: w * 0.93 * aspect + w * 0.07 });
      let f = fit(o.maxWidth);
      if (f.h > o.maxHeight) f = fit(o.maxWidth * (o.maxHeight / f.h));
      width = f.w;
      screenW = f.sw;
      screenH = f.sh;
      const bez = width * 0.035;
      el.style.setProperty("--bez", bez + "px");
      el.style.padding = bez + "px";
      el.style.borderRadius = width * 0.15 + "px";
      screen.style.borderRadius = width * 0.12 + "px";
      const notch = document.createElement("div");
      notch.className = "wrenn-notch";
      el.appendChild(notch);
      el.appendChild(screen);
      el.style.height = screenH + bez * 2 + "px";
    } else {
      const barFor = (w) => Math.max(18, w * 0.045);
      let w = o.maxWidth;
      let h = barFor(w) + w * aspect;
      if (h > o.maxHeight) {
        w = w * (o.maxHeight / h);
        h = barFor(w) + w * aspect;
      }
      width = w;
      screenW = w;
      screenH = w * aspect;
      const bar = barFor(w);
      el.style.setProperty("--bar", bar + "px");
      el.style.borderRadius = Math.max(10, w * 0.018) + "px";
      el.style.overflow = "hidden";
      const barEl = document.createElement("div");
      barEl.className = "wrenn-bar";
      barEl.innerHTML = "<i></i><i></i><i></i>";
      el.appendChild(barEl);
      el.appendChild(screen);
      el.style.height = bar + screenH + "px";
    }
    el.style.width = width + "px";
    screen.style.width = screenW + "px";
    screen.style.height = screenH + "px";

    const d = {
      el,
      screen,
      pan,
      media,
      kind,
      width,
      height: parseFloat(el.style.height),
      screenWidth: screenW,
      screenHeight: screenH,
      // Center the frame on a point (left and top in px).
      place(cx, cy) {
        el.style.left = cx - d.width / 2 + "px";
        el.style.top = cy - d.height / 2 + "px";
        return d;
      },
      // Zoom and pan the screen to a spot. x and y are 0..1 of the screenshot.
      focus(tl, f) {
        const z = Math.max(1, f.zoom || 1);
        const x = clamp(f.x == null ? 0.5 : f.x, 0, 1);
        const y = clamp(f.y == null ? 0.5 : f.y, 0, 1);
        const tx = clamp(screenW / 2 - x * screenW * z, screenW - screenW * z, 0);
        const ty = clamp(screenH / 2 - y * screenH * z, screenH - screenH * z, 0);
        tl.to(pan, { x: tx, y: ty, scale: z, duration: f.duration || 1, ease: f.ease || "power3.inOut" }, f.at);
        return d;
      },
    };
    return d;
  }

  // ---------------------------------------------------------------------------
  // Real device mockups (Devices.css by Yan Zhu, MIT, scene/vendor/devices.min.css)
  //   const m = Wrenn.mockup(img, { model: "iphone-14-pro", width: 360 })
  //   parent.appendChild(m.el); m.place(cx, cy)
  //   m.scroll(tl, { to: 0.6, at: 2, duration: 2 })   // scroll a tall screenshot inside the screen
  //   m.focus(tl, { x: 0.5, y: 0.3, zoom: 1.6, at: 4 }) // zoom into a spot, like Wrenn.device
  // Models: phones "iphone-14-pro", "iphone-14", "google-pixel-6-pro", "galaxy-s8";
  // laptops "macbook-pro", "macbook-pro-2018"; tablet "ipad-pro"; desktop "imac".
  // Give either width or height (px); the frame keeps its real proportions.
  // Optional color: "silver", "gold", "black" etc. where the model has it (Devices.css color classes).
  // ---------------------------------------------------------------------------
  // Measured from Devices.css: frame size and where the screen sits inside it (px at 1x)
  const MOCKUPS = {
    "iphone-14-pro": { w: 428, h: 868, sx: 20, sy: 20, sw: 390, sh: 830 },
    "iphone-14": { w: 428, h: 868, sx: 20, sy: 20, sw: 390, sh: 830 },
    "google-pixel-6-pro": { w: 404, h: 862, sx: 14, sy: 20, sw: 376, sh: 816 },
    "galaxy-s8": { w: 380, h: 828, sx: 10, sy: 53, sw: 360, sh: 740 },
    "macbook-pro": { w: 740, h: 434, sx: 70, sy: 9, sw: 600, sh: 375 },
    "macbook-pro-2018": { w: 740, h: 444, sx: 82, sy: 29, sw: 576, sh: 360 },
    "ipad-pro": { w: 560, h: 778, sx: 27, sy: 27, sw: 506, sh: 724 },
    imac: { w: 640, h: 540, sx: 16, sy: 16, sw: 608, sh: 342 },
  };
  const mockupCss = `
    .wrenn-mockup { position: absolute; will-change: transform; }
    .wrenn-mockup > .device { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
    .wrenn-mockup .device-screen { position: relative; overflow: hidden; background: #fff; }
    .wrenn-mockup .wrenn-pan { position: absolute; left: 0; top: 0; width: 100%; transform-origin: 0 0; will-change: transform; }
    .wrenn-mockup .wrenn-pan > img, .wrenn-mockup .wrenn-pan > video { display: block; width: 100%; height: auto; }
    .wrenn-mockup .wrenn-pan.cover, .wrenn-mockup .wrenn-pan.cover > img, .wrenn-mockup .wrenn-pan.cover > video { height: 100%; object-fit: cover; object-position: 50% 0; }
  `;
  let mockupCssLoaded = null;

  // Adds the Devices.css file once. waitForPageAssets() waits for it, so frame 0 is already styled.
  function loadMockupCss() {
    if (mockupCssLoaded) return;
    const s = document.createElement("style");
    s.textContent = mockupCss;
    document.head.appendChild(s);
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "vendor/devices.min.css";
    mockupCssLoaded = new Promise((resolve, reject) => {
      link.onload = resolve;
      link.onerror = () => reject(new Error("Could not load vendor/devices.min.css"));
    });
    document.head.appendChild(link);
  }

  function mockup(media, opts) {
    const o = Object.assign({ model: "iphone-14-pro" }, opts);
    const spec = MOCKUPS[o.model];
    if (!spec) throw new Error("Wrenn.mockup: unknown model " + o.model + ". Use one of: " + Object.keys(MOCKUPS).join(", "));
    loadMockupCss();
    const scale = o.width ? o.width / spec.w : o.height ? o.height / spec.h : 1;
    const width = spec.w * scale;
    const height = spec.h * scale;

    const el = document.createElement("div");
    el.className = "wrenn-mockup";
    el.style.width = width + "px";
    el.style.height = height + "px";
    const dev = document.createElement("div");
    dev.className = "device device-" + o.model + (o.color ? " device-" + o.color : "");
    dev.style.transform = "scale(" + scale + ")";
    dev.innerHTML =
      '<div class="device-frame"><div class="device-screen"></div></div>' +
      '<div class="device-stripe"></div><div class="device-header"></div><div class="device-sensors"></div>' +
      '<div class="device-btns"></div><div class="device-power"></div><div class="device-home"></div>';
    el.appendChild(dev);
    const screen = dev.querySelector(".device-screen");
    // A screenshot taller than the screen keeps its full width and can scroll; otherwise it covers the screen
    const aspect = media.naturalWidth ? media.naturalHeight / media.naturalWidth : media.videoWidth ? media.videoHeight / media.videoWidth : 0;
    media = own(media);
    const pan = document.createElement("div");
    pan.className = "wrenn-pan";
    pan.appendChild(media);
    screen.appendChild(pan);

    const contentH = aspect ? spec.sw * aspect : spec.sh;
    const tall = contentH > spec.sh * 1.02;
    if (!tall) pan.classList.add("cover");
    pan.style.height = (tall ? contentH : spec.sh) + "px";

    const m = {
      el,
      device: dev,
      screen,
      pan,
      media,
      model: o.model,
      width,
      height,
      // The screen's box inside the frame, in page px (for lining up highlights or a cursor)
      screenBox: { x: spec.sx * scale, y: spec.sy * scale, width: spec.sw * scale, height: spec.sh * scale },
      place(cx, cy) {
        el.style.left = cx - width / 2 + "px";
        el.style.top = cy - height / 2 + "px";
        return m;
      },
      // Scroll a tall screenshot: to = 0 (top) .. 1 (bottom of the screenshot)
      scroll(tl, f) {
        const maxY = Math.max(0, contentH - spec.sh);
        tl.to(pan, { y: -maxY * clamp(f.to == null ? 1 : f.to, 0, 1), duration: f.duration || 1.5, ease: f.ease || "power2.inOut" }, f.at);
        return m;
      },
      // Zoom and pan to a spot of what's on screen. x and y are 0..1 of the screen.
      focus(tl, f) {
        const z = Math.max(1, f.zoom || 1);
        const x = clamp(f.x == null ? 0.5 : f.x, 0, 1);
        const y = clamp(f.y == null ? 0.5 : f.y, 0, 1);
        const tx = clamp(spec.sw / 2 - x * spec.sw * z, spec.sw - spec.sw * z, 0);
        const ty = clamp(spec.sh / 2 - y * spec.sh * z, spec.sh - spec.sh * z, 0);
        tl.to(pan, { x: tx, y: ty, scale: z, duration: f.duration || 1, ease: f.ease || "power3.inOut" }, f.at);
        return m;
      },
    };
    return m;
  }

  // ---------------------------------------------------------------------------
  // Text reveal
  //   Wrenn.reveal(tl, el, { by: "words" | "lines", at: 0.4, vibe: v })  -> end time
  //   Wrenn.hide(tl, el, { at: 3.2, vibe: v })
  // Each word sits in a mask and rises in with the vibe's enter ease (pass tilt: 4 for a small lean).
  // Hidden words sit 160% away (not 115%), so no thin slice of them peeks out of the mask padding.
  // ---------------------------------------------------------------------------
  const textCss = `
    .wrenn-w { display: inline-block; overflow: hidden; vertical-align: top; padding: 0.12em 0.04em 0.16em; margin: -0.12em -0.04em -0.16em; }
    .wrenn-wi { display: inline-block; will-change: transform; }
  `;
  let textCssAdded = false;

  function split(el) {
    if (el.__wrennWords) return el.__wrennWords;
    if (!textCssAdded) {
      const s = document.createElement("style");
      s.textContent = textCss;
      document.head.appendChild(s);
      textCssAdded = true;
    }
    const words = el.textContent.trim().split(/\s+/);
    el.textContent = "";
    const inners = [];
    words.forEach((word, i) => {
      const outer = document.createElement("span");
      outer.className = "wrenn-w";
      const inner = document.createElement("span");
      inner.className = "wrenn-wi";
      inner.textContent = word;
      outer.appendChild(inner);
      el.appendChild(outer);
      if (i < words.length - 1) el.appendChild(document.createTextNode(" "));
      inners.push(inner);
    });
    el.__wrennWords = inners;
    return inners;
  }

  // Groups word spans by line (needs fonts loaded and the element in the page).
  function lineIndexes(inners) {
    let line = -1;
    let lastTop = null;
    return inners.map((w) => {
      const top = w.parentNode.offsetTop;
      if (lastTop === null || Math.abs(top - lastTop) > 2) {
        line++;
        lastTop = top;
      }
      return line;
    });
  }

  function reveal(tl, el, opts) {
    const o = Object.assign({ by: "words", at: 0 }, opts);
    const v = o.vibe || vibe("clean");
    const inners = split(el);
    const dur = o.duration || v.d(0.7);
    const stagger = o.stagger != null ? o.stagger : o.by === "lines" ? v.stagger * 2.5 : v.stagger;
    const order = o.by === "lines" ? lineIndexes(inners) : inners.map((_, i) => i);
    inners.forEach((w, i) => {
      tl.fromTo(
        w,
        { yPercent: 160, rotation: o.tilt == null ? 0 : o.tilt },
        { yPercent: 0, rotation: 0, duration: dur, ease: o.ease || v.enter },
        o.at + order[i] * stagger
      );
    });
    return o.at + order[order.length - 1] * stagger + dur;
  }

  function hide(tl, el, opts) {
    const o = Object.assign({ at: 0 }, opts);
    const v = o.vibe || vibe("clean");
    const inners = split(el);
    const dur = o.duration || v.d(0.4);
    tl.to(inners, { yPercent: -160, duration: dur, ease: o.ease || v.exit, stagger: v.stagger * 0.5 }, o.at);
    return o.at + dur + v.stagger * 0.5 * (inners.length - 1);
  }

  // ---------------------------------------------------------------------------
  // Colors
  // ---------------------------------------------------------------------------
  function hexToRgb(hex) {
    let h = String(hex).replace("#", "").trim();
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbToHex(c) {
    const p = (x) => Math.round(clamp(x, 0, 255)).toString(16).padStart(2, "0");
    return "#" + p(c.r) + p(c.g) + p(c.b);
  }

  // mix("#ff0000", "#0000ff", 0.5) -> halfway between
  function mix(a, b, t) {
    const x = hexToRgb(a);
    const y = hexToRgb(b);
    return rgbToHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
  }

  // amount > 0 lightens toward white, < 0 darkens toward black
  function shade(hex, amount) {
    return amount >= 0 ? mix(hex, "#ffffff", amount) : mix(hex, "#000000", -amount);
  }

  function luminance(hex) {
    const c = hexToRgb(hex);
    const ch = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  }

  function contrast(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // Picks whichever of the two text colors reads better on bg.
  function readableOn(bg, dark, light) {
    const d = dark || "#111111";
    const l = light || "#ffffff";
    return contrast(bg, d) >= contrast(bg, l) ? d : l;
  }

  function alpha(hex, a) {
    const c = hexToRgb(hex);
    return "rgba(" + c.r + "," + c.g + "," + c.b + "," + a + ")";
  }

  // ---------------------------------------------------------------------------
  // Sound hits (for scene/sound.json)
  //   Wrenn.hit(2.0, "whoosh")  -> notes a sound at timeline second 2.0, returns 2.0
  //   Wrenn.sound()             -> { hits: [...] }, sorted, ready for scene/sound.json
  // Types: pop, whoosh, click, impact, riser. After Wrenn.install() the list is also
  // on window.WRENN_SOUND and printed in the console. The page can't write files:
  // you still write scene/sound.json yourself.
  // ---------------------------------------------------------------------------
  const SOUND_TYPES = ["pop", "whoosh", "click", "impact", "riser"];
  const soundHits = [];

  function hit(t, type) {
    const time = Number(t);
    if (!(time >= 0) || SOUND_TYPES.indexOf(type) === -1) {
      console.warn("[wrenn] Wrenn.hit() skipped: needs a time in seconds and one of " + SOUND_TYPES.join(", ") + ".");
      return time;
    }
    soundHits.push({ t: Math.round(time * 1000) / 1000, type: type });
    return time;
  }

  function sound() {
    const hits = soundHits
      .filter((h) => !total || h.t <= total)
      .sort((a, b) => a.t - b.t)
      .slice(0, 60);
    return { hits: hits.map((h) => ({ t: h.t, type: h.type })) };
  }

  // ---------------------------------------------------------------------------
  // Seeded random (Math.random would change every render)
  //   const rand = Wrenn.random(7); rand() -> 0..1, same list every time
  // ---------------------------------------------------------------------------
  function random(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------------------
  // Ready-made moments: big color shapes, large screens, bold type.
  //   const kit = Wrenn.kit(tl, { vibe: v, dark, light, brand: ["#f2d32e", "#1f9fc6"], bg })
  //   kit.hook, kit.feature, kit.grid, kit.words, kit.brand, kit.ending: see CLAUDE.md, "Ready-made moments"
  // One big shape lives behind everything and changes place, form and color from moment to
  // moment, so the video feels like one piece. "at" is the beat a moment lands on, "until" is
  // the next moment's "at". Everything is sized from C.safe and C.u, so it works in all 4 sizes.
  // ---------------------------------------------------------------------------

  // Corner radii in % (across, down): top left, top right, bottom right, bottom left
  const KINDS = {
    blob: ["46% 52%", "54% 44%", "58% 56%", "42% 48%"],
    pebble: ["58% 46%", "42% 58%", "44% 42%", "56% 54%"],
    circle: ["50% 50%", "50% 50%", "50% 50%", "50% 50%"],
    leaf: ["50% 50%", "6% 6%", "50% 50%", "6% 6%"],
    arch: ["50% 50%", "50% 50%", "5% 5%", "5% 5%"],
    slab: ["4% 4%", "4% 4%", "4% 4%", "4% 4%"],
  };
  // What each vibe uses when the scene doesn't pick
  const KIT_VIBES = {
    playful: { kinds: ["blob", "pebble", "leaf", "circle"], weight: 800, tilt: 6 },
    clean: { kinds: ["circle", "arch", "leaf"], weight: 700, tilt: 0 },
    bold: { kinds: ["slab", "leaf", "slab", "circle"], weight: 800, tilt: 5 },
    calm: { kinds: ["circle", "arch"], weight: 600, tilt: 0 },
  };
  const cornerProps = (kind) => {
    const [a, b, c, d] = KINDS[kind] || KINDS.blob;
    return { borderTopLeftRadius: a, borderTopRightRadius: b, borderBottomRightRadius: c, borderBottomLeftRadius: d };
  };
  const CURSOR =
    '<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M5 2l14 11.2-6.3.8 3.6 7-3 1.5-3.6-7.1L5 20z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  function box(parent, css) {
    const el = document.createElement("div");
    el.style.position = "absolute";
    Object.assign(el.style, css);
    if (parent) parent.appendChild(el);
    return el;
  }

  // Makes the text smaller until it fits (never cuts it)
  function fitText(el, maxW, maxH, size) {
    let px = size;
    el.style.fontSize = px + "px";
    while (px > 12 && (el.scrollWidth > maxW + 1 || el.offsetHeight > maxH + 1)) {
      px *= 0.97;
      el.style.fontSize = px + "px";
    }
    return px;
  }

  // One part of a screenshot in its own rounded card. region = { x, y, w, h }, 0..1 of the image.
  function cropCard(media, region, maxW, maxH, border) {
    const natW = media.naturalWidth || media.videoWidth;
    const natH = media.naturalHeight || media.videoHeight;
    const ratio = (region.h * natH) / (region.w * natW);
    media = own(media);
    const width = Math.min(maxW, maxH / ratio);
    const height = width * ratio;
    const el = box(null, { width: width + "px", height: height + "px", overflow: "hidden", background: "#fff", borderRadius: canvasInfo.u * 2 + "px" });
    el.className = "wrenn-device";
    if (border) el.style.boxShadow = "0 0 0 " + canvasInfo.u * 0.9 + "px " + border; // a solid ring, no blur
    const full = width / region.w;
    Object.assign(media.style, {
      position: "absolute",
      display: "block",
      maxWidth: "none",
      width: full + "px",
      height: "auto",
      left: -region.x * full + "px",
      top: (-region.y * full * natH) / natW + "px",
    });
    el.appendChild(media);
    return { el, media, width, height };
  }

  // Puts a screenshot or recording in the frame that shows all of it: a phone, a laptop, or a browser window
  function screenFrame(media, model, maxW, maxH) {
    const aspect = mediaAspect(media);
    const w = media.naturalWidth || media.videoWidth;
    if (!model && aspect > 2.4) model = w > 900 ? "macbook-pro" : "iphone-14-pro"; // full-page screenshot
    if (!model && aspect >= 2.08) model = "iphone-14-pro";
    if (!model || model === "browser") {
      const d = device(media, { kind: aspect > 1.7 ? "phone" : "browser", maxWidth: maxW, maxHeight: maxH });
      const inset = d.kind === "phone" ? d.width * 0.035 : 0;
      const top = d.kind === "phone" ? inset : d.height - d.screenHeight;
      d.image = { x: inset, y: top, w: d.screenWidth, h: d.screenHeight };
      return d;
    }
    const spec = MOCKUPS[model];
    if (!spec) throw new Error("Unknown model " + model + ". Use one of: browser, " + Object.keys(MOCKUPS).join(", "));
    const m = mockup(media, { model, width: Math.min(maxW, (maxH * spec.w) / spec.h) });
    const s = m.screenBox;
    m.tall = s.width * aspect > s.height * 1.02;
    const imgW = m.tall ? s.width : Math.max(s.width, s.height / aspect);
    m.image = { x: s.x + (s.width - imgW) / 2, y: s.y, w: imgW, h: imgW * aspect };
    return m;
  }

  function kit(tl, opts) {
    if (!canvasInfo) throw new Error("Call Wrenn.canvas(size) before Wrenn.kit().");
    const C = canvasInfo;
    const U = C.u;
    const o = Object.assign({ dark: "#111318", light: "#ffffff", brand: ["#2f5bd3"] }, opts);
    const v = o.vibe && o.vibe.enter ? o.vibe : vibe(o.vibe);
    const look = KIT_VIBES[v.name];
    const weight = o.weight || look.weight;
    const base = o.bg || (v.name === "bold" || v.name === "playful" ? o.dark : o.light);
    const inkOn = (color) => readableOn(color, o.dark, o.light);
    // A color that can be seen on another one
    const seenOn = (color, under) => (contrast(color, under) >= 1.35 ? color : mix(color, inkOn(under), 0.4));
    const brand = o.brand.length > 1 ? o.brand : [o.brand[0], mix(o.brand[0], inkOn(base), 0.35)];
    const wide = C.shape === "landscape";

    // The part of the frame moments may use. With burned-in subtitles, pass band: brief.subtitles.band
    const inset = U * 1.5;
    const A = { left: C.safe.left + inset, top: C.safe.top + inset, width: C.safe.width - inset * 2, height: C.safe.height - inset * 2 };
    if (o.band) {
      const above = o.band.top - C.safe.top;
      const below = C.safe.bottom - o.band.bottom;
      A.height = Math.max(above, below) - U * 2;
      if (below > above) A.top = o.band.bottom + U * 2;
    }
    const cx = A.left + A.width / 2;
    const cy = A.top + A.height / 2;

    const root = document.documentElement;
    if (!getComputedStyle(root).getPropertyValue("--font-display").trim()) root.style.setProperty("--font-display", getComputedStyle(document.body).fontFamily);
    const stage = document.getElementById("stage") || box(document.body, { inset: 0, overflow: "hidden" });
    const ground = box(stage, { inset: 0, overflow: "hidden", background: base });
    const shape = box(stage, { left: 0, top: 0, overflow: "hidden" });
    let first = true;
    let count = 0; // features so far, to vary the look
    let wordCount = 0;
    let bgNow = base;

    // A disc of a new color grows inside el and becomes its color. x and y: the disc's center (CSS)
    function pour(el, color, x, y, radius, at) {
      const size = radius * 2 + "px";
      const disc = box(el, { left: x, top: y, width: size, height: size, margin: -radius + "px", borderRadius: "50%", background: color });
      gsap.set(disc, { scale: 0 });
      tl.to(disc, { scale: 1, duration: 0.5, ease: "power3.inOut" }, at);
      tl.set(el, { backgroundColor: color }, at + 0.5);
      tl.set(disc, { autoAlpha: 0 }, at + 0.5);
    }

    // Moves the big shape (and changes the background) to where the next moment needs it.
    // s = { at, x, y, w, h, kind, color, bg, rotation }, x and y are the shape's center in px
    function backdrop(s) {
      const kind = s.kind || look.kinds[0];
      const rotation = s.rotation == null ? (kind === "slab" ? -look.tilt : 0) : s.rotation;
      const bg = s.bg || bgNow;
      const color = seenOn(s.color || brand[0], bg);
      const to = Object.assign({ x: s.x, y: s.y, width: s.w, height: s.h, rotation, scale: 1 }, cornerProps(kind));
      if (first) {
        ground.style.background = bg;
        shape.style.background = color;
        gsap.set(shape, Object.assign({}, to, { xPercent: -50, yPercent: -50, scale: 0.35 }));
        tl.to(shape, { scale: 1, duration: v.d(0.7), ease: v.pop }, Math.max(0, s.at - 0.1));
      } else {
        const start = Math.max(0, s.at - 0.2);
        if (bg !== bgNow) pour(ground, bg, s.x + "px", s.y + "px", Math.hypot(C.width, C.height), start);
        if (color !== backdrop.color) pour(shape, color, "50%", "50%", Math.max(s.w, s.h), start);
        tl.to(shape, Object.assign(to, { duration: v.d(0.55), ease: v.move }), start);
      }
      // A slow turn, so the shape is never frozen
      const settle = s.at + v.d(0.7);
      if (s.until > settle + 0.4) {
        const turn = kind === "circle" ? 0 : kind === "blob" || kind === "pebble" ? 10 : 2;
        tl.to(shape, { rotation: rotation + turn, scale: 1.03, duration: s.until - 0.25 - settle, ease: "sine.inOut" }, settle);
      }
      first = false;
      bgNow = bg;
      backdrop.color = color;
      return color;
    }

    // A container that is only visible during its moment
    function layer(at, until) {
      const el = box(stage, { inset: 0 });
      const start = at - 0.2;
      if (start > 0) {
        gsap.set(el, { visibility: "hidden" });
        tl.set(el, { visibility: "visible" }, start);
      }
      if (until) tl.set(el, { visibility: "hidden" }, until + 0.05);
      return el;
    }

    // Text: a string (wraps by itself) or a list of lines. Returns its real size.
    function textBlock(parent, text, t) {
      const lines = Array.isArray(text) ? text : null;
      const wrap = box(parent, {
        width: lines ? "max-content" : t.width + "px",
        fontFamily: "var(--font-display)",
        fontWeight: weight,
        lineHeight: 1.04,
        letterSpacing: "-0.025em",
        textAlign: t.align || "center",
        color: t.color,
      });
      const els = (lines || [text]).map((line) => {
        const p = document.createElement("p");
        p.textContent = line;
        p.style.margin = 0;
        if (lines) p.style.whiteSpace = "nowrap";
        else p.style.textWrap = "balance";
        wrap.appendChild(p);
        return p;
      });
      const size = fitText(wrap, t.width, t.maxHeight || A.height, t.size);
      const words = els.map((p) => split(p));
      const rects = [].concat(...words).map((w) => w.getBoundingClientRect());
      const left = Math.min(...rects.map((r) => r.left));
      const right = Math.max(...rects.map((r) => r.right));
      const b = { el: wrap, els, words, size, width: right - left, height: wrap.offsetHeight };
      // x is the middle of the block (or its left edge when align is "left"), y its middle
      b.place = (x, y) => {
        wrap.style.left = (t.align === "left" ? x : x - wrap.offsetWidth / 2) + "px";
        wrap.style.top = y - b.height / 2 + "px";
        return b;
      };
      return b;
    }

    // Brings text in, keeps it drifting, takes it out just before the next moment
    function playText(b, m, style, step) {
      const gap = step == null ? (m.until - m.at >= 1.75 ? 0.5 : 0.25) : step;
      const soft = v.name === "calm" ? "power3.out" : "expo.out"; // text never bounces
      if (style === "slam") {
        tl.fromTo(b.el, { scale: 1.5, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.3, ease: "power4.out" }, Math.max(0, m.at - 0.05));
      } else if (style === "letters") {
        let n = 0;
        [].concat(...b.words).forEach((w) => {
          const letters = Array.from(w.textContent);
          w.textContent = "";
          letters.forEach((ch) => {
            const s = document.createElement("span");
            s.textContent = ch;
            s.style.display = "inline-block";
            w.appendChild(s);
            tl.fromTo(s, { yPercent: 160 }, { yPercent: 0, duration: v.d(0.5), ease: soft }, m.at + n++ * 0.025);
          });
        });
      } else {
        b.els.forEach((p, i) => reveal(tl, p, { at: m.at + i * gap, vibe: v, ease: soft, duration: v.d(0.55) }));
      }
      const beat = Math.round(m.at * 4) / 4;
      hit(beat, "pop");
      if (style !== "slam" && style !== "letters") b.els.slice(1).forEach((_, i) => hit(beat + (i + 1) * gap, "pop"));
      if (m.until - m.at > 0.8) tl.fromTo(b.el, { scale: 1 }, { scale: 1.04, duration: m.until - m.at - 0.35, ease: "sine.inOut", immediateRender: false }, m.at + 0.35);
      if (!m.last) b.els.forEach((p) => hide(tl, p, { at: m.until - 0.25, duration: 0.25, vibe: v }));
    }

    // A label rises in, and leaves just before the next moment
    function playLabel(label, m) {
      const p = label.el.firstChild;
      reveal(tl, p, { at: m.at + 0.12, vibe: v, ease: "expo.out", duration: v.d(0.5) });
      hide(tl, p, { at: m.until - 0.25, duration: 0.25, vibe: v });
    }

    // The hook: huge words on one big shape
    function hook(m) {
      const color = m.color || brand[0];
      const bg = m.bg || bgNow;
      const el = layer(m.at, m.until);
      const b = textBlock(el, m.lines || m.text, { width: A.width * 0.94, maxHeight: A.height * 0.62, size: U * (m.size || 24), color: inkOn(seenOn(color, bg)) });
      b.place(cx, cy);
      backdrop({ at: m.at, until: m.until, x: cx, y: cy, w: Math.max(b.width * 1.5, U * 108), h: Math.max(b.height * 2, b.width * 0.95, U * (wide ? 92 : 108)), kind: m.kind || look.kinds[0], color, bg });
      playText(b, { at: m.at + (m.at < 0.1 ? 0.1 : 0), until: m.until }, m.style);
      return { el, text: b };
    }

    // Big words on a flat color. The shape becomes a marker behind the "mark" word, or a thick line under the text.
    function words(m) {
      const flood = [base, brand[0], inkOn(base), brand[1]][wordCount++ % 4];
      const bg = m.bg || flood;
      const color = seenOn(m.color || brand.find((c) => contrast(c, bg) >= 1.9) || inkOn(bg), bg);
      const el = layer(m.at, m.until);
      const b = textBlock(el, m.lines || m.text, { width: A.width * 0.88, maxHeight: A.height * 0.7, size: U * (m.size || 24), color: inkOn(bg) });
      const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      const marked = m.mark && [].concat(...b.words).find((w) => plain(w.textContent) === plain(m.mark));
      // Room for the marker, so it never touches the next word
      if (marked) {
        marked.parentNode.style.margin = "-0.12em 0.12em -0.16em";
        b.size = fitText(b.el, A.width * 0.88, A.height * 0.7, b.size); // the lines may have changed
        b.height = b.el.offsetHeight;
      }
      b.place(cx, cy);
      let s = { x: cx, y: cy + b.height / 2 + b.size * 0.28, w: Math.min(b.width * 0.5, U * 50), h: b.size * 0.16 };
      if (marked) {
        const r = marked.getBoundingClientRect();
        s = { x: r.left + r.width / 2, y: r.top + r.height / 2 + b.size * 0.04, w: r.width + b.size * 0.24, h: b.size * 1.06 };
        marked.style.color = inkOn(color);
      }
      backdrop(Object.assign(s, { at: m.at, kind: "slab", rotation: marked && look.tilt ? -2 : 0, color, bg }));
      playText(b, m, m.style);
      // The marker drifts with the words
      if (m.until - m.at > 0.8) tl.to(shape, { x: cx + (s.x - cx) * 1.04, y: cy + (s.y - cy) * 1.04, scale: 1.04, duration: m.until - m.at - 0.65, ease: "sine.inOut" }, m.at + 0.4);
      return { el, text: b };
    }

    // One screen, large, on the big shape, with a short label. Works without a label too.
    // detail = { x, y, w, h }: that part lifts off the screen, bigger. crop = same, but shows only that part.
    // ring = same: a thick ring draws around that part. tap = { x, y }: a cursor clicks there. All 0..1 of the screenshot.
    function feature(m) {
      const i = count++;
      const flip = i % 3 === 2; // every third screen: full brand color, with the shape in the base color
      const pick = brand[i % brand.length];
      const bg = m.bg || (flip && !m.color ? pick : base);
      const color = m.color || (flip ? base : pick);
      const kind = m.kind || look.kinds[(i + 1) % look.kinds.length];
      const el = layer(m.at, m.until);
      const phoneLike = !m.crop && mediaAspect(m.media) > 1.7;
      const beside = m.label && (wide || (C.shape === "square" && phoneLike));
      const side = m.side || (i % 2 ? "left" : "right"); // where the screen sits when the label is beside it

      let label = null;
      const gap = U * 5;
      const labelW = beside ? A.width * (phoneLike ? 0.48 : 0.36) : A.width;
      if (m.label) {
        label = textBlock(el, m.label, { width: labelW, maxHeight: beside ? A.height * 0.7 : U * 23, size: U * (m.labelSize || (beside && !phoneLike ? 13 : beside ? 14 : 10.5)), align: beside ? "left" : "center", color: inkOn(bg) });
      }
      const maxW = beside ? A.width - labelW - gap * 1.4 : A.width;
      const air = phoneLike ? gap : gap * 0.6; // between the label and the screen
      const maxH = beside || !label ? A.height * 0.94 : A.height - label.height - gap;
      const rig = box(el, { left: 0, top: 0, willChange: "transform" });
      const d = m.crop ? cropCard(m.media, m.crop, maxW, maxH, null) : screenFrame(m.media, m.model, maxW, maxH);
      Object.assign(rig.style, { width: d.width + "px", height: d.height + "px" });
      d.el.style.left = d.el.style.top = 0;
      rig.appendChild(d.el);

      // Shape: never under the label, free to run off the other edges
      let x = cx;
      let y = cy;
      const s = { w: Math.max(d.width * 1.22, U * 104), h: Math.max(d.height * 1.3, U * 100) };
      if (phoneLike) Object.assign(s, { w: Math.max(d.width * 1.5, U * 88), h: d.height * 0.78 });
      if (beside) {
        const free = maxW + gap * 0.7;
        x = side === "right" ? A.left + A.width - maxW / 2 : A.left + maxW / 2;
        s.w = Math.max(d.width * 1.2, U * 92);
        s.h = Math.max(d.height * 1.25, U * 92);
        // grow outward only: the edge near the label stays put
        s.x = side === "right" ? A.left + A.width - free + s.w / 2 : A.left + free - s.w / 2;
        label.place(side === "right" ? A.left : A.left + A.width - labelW, y);
      } else if (label) {
        s.h = Math.min(s.h, A.height - label.height - air);
        const block = Math.max(d.height, s.h);
        const top = cy - (label.height + air + block) / 2;
        label.place(cx, top + label.height / 2);
        y = top + label.height + air + block / 2;
      }
      if (kind === "circle" && !phoneLike) s.w = s.h = beside ? s.w : Math.min(Math.max(s.w, s.h), label ? s.h : Infinity);
      backdrop({ at: m.at, until: m.until, x: s.x || x, y, w: s.w, h: s.h, kind, color, bg });

      // In
      gsap.set(rig, { x: x - d.width / 2, y: y - d.height / 2 });
      const home = { x: x - d.width / 2, y: y - d.height / 2, scale: 1, rotation: 0 };
      const enter = m.enter || ["pop", "rise", "side"][i % 3];
      const from = { pop: { scale: 0.3, rotation: look.tilt }, rise: { y: C.height + U * 4, rotation: -look.tilt }, side: { x: side === "right" || !beside ? C.width + U * 4 : -d.width - U * 4, rotation: look.tilt } }[enter];
      tl.fromTo(rig, Object.assign({}, home, from), Object.assign({}, home, { duration: v.d(0.6), ease: enter === "pop" ? v.enter : "expo.out" }), Math.max(0, m.at - 0.12));
      hit(m.at, "whoosh");
      if (label) playLabel(label, m);

      // Hold: a slow push, so nothing freezes
      const settled = m.at + v.d(0.6) - 0.1;
      const out = m.until - 0.2;
      if (out > settled + 0.2) tl.to(rig, { scale: beside || !label ? 1.03 : 1.02, rotation: look.tilt ? (i % 2 ? 0.8 : -0.8) : 0, duration: out - settled, ease: "sine.inOut" }, settled);

      const focusAt = m.focusAt || m.at + 1;
      if (d.media.tagName === "VIDEO") syncVideo(d.media, { start: m.at, from: m.from || 0 });
      if (d.tall && !m.detail && !m.tap && !m.ring) d.scroll(tl, { to: m.scrollTo || 0.5, at: m.at + 0.75, duration: Math.max(0.6, m.until - m.at - 1.25), ease: "power2.inOut" });
      // A brand color that shows on a screen and isn't already around it
      const accent = seenOn(brand.find((c) => c !== color && c !== bg && contrast(c, "#ffffff") >= 1.35) || brand[0], "#ffffff");
      if (m.detail && !m.crop && m.media.tagName !== "VIDEO") {
        const I = d.image;
        const r = m.detail;
        const limitW = beside ? d.width * 0.94 : Math.min(A.width - U * 4, d.width * 1.05);
        // Never blown up past 1.6 times the real pixels
        const natural = r.w * (m.media.naturalWidth || m.media.videoWidth) * 1.6;
        const card = cropCard(m.media.cloneNode(), r, Math.min(limitW, natural), d.height * 0.8, accent);
        rig.appendChild(card.el);
        const fx = I.x + (r.x + r.w / 2) * I.w - card.width / 2;
        const fy = I.y + (r.y + r.h / 2) * I.h - card.height / 2;
        const px = clamp(fx, (d.width - limitW) / 2, (d.width + limitW) / 2 - card.width);
        const py = clamp(fy, d.height * 0.06, d.height * 0.94 - card.height);
        gsap.set(card.el, { left: 0, top: 0, x: fx, y: fy, scale: (r.w * I.w) / card.width, autoAlpha: 0 });
        tl.set(card.el, { autoAlpha: 1 }, focusAt - 0.15);
        tl.to(card.el, { x: px, y: py, scale: 1, duration: v.d(0.5), ease: v.move }, focusAt - 0.15);
        tl.fromTo(d.el, { filter: "brightness(1)" }, { filter: "brightness(0.55)", duration: v.d(0.4), ease: "power2.out", immediateRender: false }, focusAt - 0.1);
        hit(focusAt, "click");
      }
      if (m.tap && !m.crop) click(rig, d.image.x + m.tap.x * d.image.w, d.image.y + m.tap.y * d.image.h, focusAt, accent);
      if (m.ring && !m.crop) {
        const { x: imgX, y: imgY, w: imgW, h: imgH } = d.image;
        const line = box(rig, { left: imgX + m.ring.x * imgW - U + "px", top: imgY + m.ring.y * imgH - U + "px", width: m.ring.w * imgW + U * 2 + "px", height: m.ring.h * imgH + U * 2 + "px", boxSizing: "border-box", border: U * 0.9 + "px solid " + accent, borderRadius: U * 2.4 + "px" });
        tl.fromTo(line, { scale: 1.35, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: v.d(0.4), ease: "expo.out" }, focusAt - 0.1);
        hit(focusAt, "click");
      }

      // Out, the way it's heading
      const exit = enter === "side" ? { x: beside && side === "right" ? C.width + U * 4 : -d.width - U * 4 } : enter === "rise" ? { y: -d.height - U * 4 } : { scale: 0, rotation: -look.tilt };
      tl.to(rig, Object.assign(exit, { duration: 0.28, ease: "power3.in" }), out);
      return { el, rig, device: d, label };
    }

    // A cursor that glides to a point, presses, and a ring that answers
    function click(parent, x, y, at, color) {
      const ring = box(parent, { left: x - U * 5 + "px", top: y - U * 5 + "px", width: U * 10 + "px", height: U * 10 + "px", borderRadius: "50%", border: U * 0.9 + "px solid " + color });
      tl.fromTo(ring, { scale: 0.2, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.12, ease: "power2.out" }, at);
      tl.to(ring, { scale: 1.5, autoAlpha: 0, duration: 0.35, ease: "power2.out" }, at + 0.12);
      const c = box(parent, { left: x + "px", top: y + "px", width: U * 8 + "px", height: U * 8 + "px" });
      c.innerHTML = CURSOR;
      const start = Math.max(0, at - 0.6);
      tl.fromTo(c, { x: U * 26, y: U * 30, scale: 1, autoAlpha: 0 }, { x: 0, y: 0, autoAlpha: 1, duration: 0.55, ease: "power3.inOut" }, start);
      tl.to(c, { scale: 0.8, duration: 0.08, yoyo: true, repeat: 1, ease: "power2.out" }, at);
      tl.to(c, { x: U * 5, y: U * 7, duration: 0.4, ease: "power2.inOut" }, at + 0.35);
      hit(at, "click");
      return c;
    }

    // 2 to 6 screens landing one after another, as large as they fit
    function grid(m) {
      const i = count++;
      const bg = m.bg || base;
      const color = m.color || brand[i % brand.length];
      const el = layer(m.at, m.until);
      const label = m.label ? textBlock(el, m.label, { width: A.width, maxHeight: U * 14, size: U * 9.5, color: inkOn(bg) }) : null;
      const top = A.top + (label ? label.height + U * 4 : 0);
      const H = A.top + A.height - top;
      if (label) label.place(cx, A.top + label.height / 2);
      const n = m.media.length;
      const g = U * 3.5;
      const aspect = Math.max(...m.media.map((x) => mediaAspect(x)));
      let best = { w: 0 };
      for (let cols = 1; cols <= n; cols++) {
        const rows = Math.ceil(n / cols);
        const cellW = (A.width - g * (cols - 1)) / cols;
        const cellH = (H - g * (rows - 1)) / rows;
        const w = Math.min(cellW, cellH / (aspect + 0.045));
        if (w > best.w) best = { w, cols, rows, h: cellH };
      }
      backdrop({ at: m.at, until: m.until, x: cx, y: top + H / 2, w: A.width * 0.94, h: H * 0.72, kind: m.kind || look.kinds[(i + 1) % look.kinds.length], color, bg });
      const step = m.until - m.at >= n * 0.25 + 1 ? 0.25 : 0.125;
      const frames = m.media.map((media) => screenFrame(media, m.model, best.w, best.h));
      const rowH = Math.max(...frames.map((d) => d.height));
      frames.forEach((d, k) => {
        const row = Math.floor(k / best.cols);
        const inRow = Math.min(best.cols, n - row * best.cols);
        d.place(cx + ((k % best.cols) - (inRow - 1) / 2) * (best.w + g), top + H / 2 + (row - (best.rows - 1) / 2) * (rowH + g));
        el.appendChild(d.el);
        const t = m.at + k * step;
        tl.fromTo(d.el, { y: C.height, rotation: k % 2 ? look.tilt * 1.5 : -look.tilt * 1.5 }, { y: 0, rotation: 0, duration: v.d(0.55), ease: "expo.out" }, Math.max(0, t - 0.12));
        hit(t, "pop");
        const settled = t + v.d(0.55) - 0.12;
        if (m.until - 0.3 > settled) tl.to(d.el, { y: (k % 2 ? 1 : -1) * U * 1.2, duration: m.until - 0.3 - settled, ease: "sine.inOut" }, settled);
        tl.to(d.el, { y: -C.height, duration: 0.3, ease: "power3.in" }, m.until - 0.28 + (k % best.cols) * 0.02);
      });
      if (label) playLabel(label, m);
      return { el, frames, label };
    }

    // The logo cut in strips that drop in one per beat and click together. Returns when the last one lands.
    function assemble(holder, logo, n, at) {
      const landed = at + (n - 1) * 0.5;
      for (let k = 0; k < n; k++) {
        const strip = logo.cloneNode();
        strip.style.clipPath = "inset(0 " + (100 - ((k + 1) * 100) / n) + "% 0 " + (k * 100) / n + "%)";
        strip.style.position = "absolute";
        strip.style.left = strip.style.top = 0;
        holder.appendChild(strip);
        const t = at + k * 0.5;
        tl.fromTo(strip, { y: (k % 2 ? 1 : -1) * C.height, rotation: k % 2 ? -8 : 8 }, { y: 0, rotation: 0, duration: 0.45, ease: "expo.out" }, Math.max(0, t - 0.15));
        tl.set(strip, { autoAlpha: 0 }, landed + 0.4);
        hit(t, k === n - 1 ? "impact" : "pop");
      }
      gsap.set(logo, { autoAlpha: 0 });
      tl.set(logo, { autoAlpha: 1 }, landed + 0.4); // the whole logo takes over, so no seams show
      tl.to(holder, { scale: 1.08, duration: 0.12, yoyo: true, repeat: 1, ease: "power2.out" }, landed + 0.05);
      return landed;
    }

    // The logo (and name) on a shape in the base color, the brand color all around it.
    // With "button" it's the ending: a real button, a cursor that clicks it, and a last pulse.
    function brandMoment(m) {
      if (m.logo) m = Object.assign({}, m, { logo: own(m.logo) });
      const under = m.bg || base; // the color the logo sits on
      // The button is half on this color: when the two look alike, the next brand color goes around it
      const seen = (c) => contrast(c, inkOn(under)) >= 1.6 && contrast(c, under) >= 1.2;
      const around = m.color || (m.button && !seen(brand[0]) && brand.find(seen)) || brand[0];
      const el = layer(m.at, m.last ? 0 : m.until);
      const stack = [];
      const maxH = m.button ? A.height * 0.36 : A.height * 0.5;
      if (m.logo) {
        const ratio = m.logo.naturalHeight / m.logo.naturalWidth;
        const w = Math.min(A.width * (wide ? 0.42 : 0.7), (m.name ? maxH * 0.6 : maxH) / ratio);
        const holder = box(el, { width: w + "px", height: w * ratio + "px" });
        Object.assign(m.logo.style, { display: "block", width: "100%", height: "100%" });
        holder.appendChild(m.logo);
        stack.push({ el: holder, width: w, height: w * ratio, logo: true });
      }
      const name = m.name || (m.logo ? "" : m.brandName);
      if (name) {
        const b = textBlock(el, [name], { width: A.width * (m.logo ? 0.6 : 0.74), maxHeight: maxH, size: U * (m.logo ? 13 : 22), color: inkOn(under) });
        stack.push({ el: b.el, width: b.width, height: b.height, text: b, at: 0.25 });
      }
      if (m.tagline) {
        const b = textBlock(el, m.tagline, { width: A.width * (wide ? 0.6 : 0.7), maxHeight: U * 18, size: U * 8, color: inkOn(under) });
        stack.push({ el: b.el, width: b.width, height: b.height, text: b, at: 0.75 });
      }
      const gap = U * 3;
      const innerH = stack.reduce((sum, p) => sum + p.height, gap * (stack.length - 1));
      const innerW = Math.max(...stack.map((p) => p.width));

      let btn = null;
      let btnH = 0;
      if (m.button) {
        const fill = inkOn(under);
        btn = box(el, { boxSizing: "border-box", background: fill, color: inkOn(fill), borderRadius: m.radius || "999px", padding: U * 4 + "px " + U * 7 + "px", fontFamily: "var(--font-display)", fontWeight: weight, lineHeight: 1.08, letterSpacing: "-0.02em", textAlign: "center", whiteSpace: "nowrap", width: "max-content" });
        btn.setAttribute("data-safe", "");
        btn.textContent = m.button;
        const size = (px) => (btn.style.fontSize = px + "px");
        let px = U * 9.5;
        size(px);
        while (btn.offsetWidth > A.width * 0.94 && px > U * 6.5) size((px *= 0.97));
        if (btn.offsetWidth > A.width * 0.94) Object.assign(btn.style, { whiteSpace: "normal", width: A.width * 0.94 + "px", textWrap: "balance", borderRadius: m.radius || U * 6 + "px" });
        btnH = btn.offsetHeight;
      }

      const kind = m.kind || "circle";
      // An ellipse has to be this much bigger than what sits in it
      const shapeW = Math.max(innerW * 1.5, U * 84);
      let shapeH = Math.max(innerH * 2, innerW * 0.95, U * (wide ? 62 : 84));
      if (m.button) shapeH = Math.min(shapeH, A.height - btnH * 0.6);
      const top = cy - (shapeH + btnH * 0.6) / 2;
      const midY = top + shapeH / 2 - (btn ? btnH * 0.15 : 0);
      backdrop({ at: m.at, until: m.until, x: cx, y: top + shapeH / 2, w: shapeW, h: shapeH, kind, color: under, bg: around });

      let landed = m.at;
      let yy = midY - innerH / 2;
      stack.forEach((p) => {
        p.el.style.left = cx - p.el.offsetWidth / 2 + "px";
        p.el.style.top = yy + "px";
        yy += p.height + gap;
        if (p.logo && m.pieces) landed = assemble(p.el, m.logo, m.pieces, m.at);
        else if (p.logo) tl.fromTo(p.el, { scale: 0.4, rotation: -look.tilt, autoAlpha: 0 }, { scale: 1, rotation: 0, autoAlpha: 1, duration: v.d(0.6), ease: v.pop }, m.at ? m.at + 0.05 : 0); // once the last screen is gone, so the logo never sits on it
        else p.text.els.forEach((e) => reveal(tl, e, { at: landed + (m.logo || p.at > 0.5 ? p.at : 0), vibe: v, ease: "expo.out" }));
        if (!m.last) tl.to(p.el, { scale: 0.4, autoAlpha: 0, duration: 0.25, ease: "power3.in" }, m.until - 0.25);
      });
      if (!m.pieces) hit(m.at, "impact");
      if (btn) {
        btn.style.left = cx - btn.offsetWidth / 2 + "px";
        btn.style.top = top + shapeH - btnH * 0.4 + "px";
        tl.fromTo(btn, { y: U * 5, scale: 0.6, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: v.d(0.5), ease: v.pop }, m.at + 0.4);
        hit(m.at + 0.5, "pop");
        const tapAt = m.at + 1.5;
        if (m.until - tapAt > 0.5) {
          const c = click(el, cx + Math.min(btn.offsetWidth * 0.3, U * 26), parseFloat(btn.style.top) + btnH * 0.72, tapAt, around === inkOn(under) ? brand[0] : around);
          tl.to(c, { x: U * 10, y: U * 9, autoAlpha: 0, duration: 0.4, ease: "power2.in" }, tapAt + 0.75);
          tl.to(btn, { scale: 0.93, duration: 0.09, yoyo: true, repeat: 1, ease: "power2.out" }, tapAt);
        }
        // Last pulse, half a second before the end
        if (m.until - tapAt > 1.2) tl.to(btn, { scale: 1.06, duration: 0.14, yoyo: true, repeat: 1, ease: "power2.out" }, m.until - 0.5);
      }
      return { el, button: btn };
    }

    return {
      stage, shape, area: A,
      layer, backdrop, textBlock, playText, click,
      hook, words, feature, grid,
      brand: (m) => brandMoment(m),
      ending: (m) => brandMoment(Object.assign({ last: true }, m)),
    };
  }

  // ---------------------------------------------------------------------------
  // Safe area check
  //   await Wrenn.checkSafeArea()  -> list of problems, empty when all is well
  // Nothing visible may touch a corner zone (6% of width by 6% of height at each
  // corner). Text must also stay inside the safe box. A device frame may slide in
  // or out through an edge, as long as it misses the corners.
  // Checks text, images, videos, device frames and anything with [data-safe].
  // Open the page with #debug in the URL to see the safe box and corner zones.
  // ---------------------------------------------------------------------------
  function isVisible(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentNode) {
      const cs = getComputedStyle(n);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.02) return false;
    }
    return true;
  }

  function describe(el) {
    if (el.id) return "#" + el.id;
    const cls = typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).join(".") : "";
    const text = (el.textContent || "").trim().slice(0, 24);
    return el.tagName.toLowerCase() + cls + (text ? ' "' + text + '"' : "");
  }

  async function checkSafeArea(opts) {
    if (!master || !canvasInfo) throw new Error("Call Wrenn.install() first.");
    const step = (opts && opts.step) || 0.25;
    const s = canvasInfo.safe;
    const found = new Map();
    const W = canvasInfo.width;
    const H = canvasInfo.height;
    const corners = [
      [0, 0, s.left, s.top],
      [s.right, 0, W, s.top],
      [0, s.bottom, s.left, H],
      [s.right, s.bottom, W, H],
    ];
    const hitsCorner = (r) => corners.some(([x1, y1, x2, y2]) => r.left < x2 && r.right > x1 && r.top < y2 && r.bottom > y1);
    // Text: split words, or text blocks that were not split. Things inside a device frame are skipped.
    const isText = (el) => el.classList.contains("wrenn-w") || /^(H1|H2|H3|P)$/.test(el.tagName) || el.hasAttribute("data-safe");
    const targets = () =>
      Array.from(document.querySelectorAll(".wrenn-w, h1, h2, h3, p, img, video, .wrenn-device, .wrenn-mockup, [data-safe]")).filter(
        (el) =>
          (!el.closest(".wrenn-device, .wrenn-mockup") || el.classList.contains("wrenn-device") || el.classList.contains("wrenn-mockup")) &&
          !(/^(H1|H2|H3|P)$/.test(el.tagName) && el.querySelector(".wrenn-w"))
      );
    for (let t = 0; t <= total + 1e-6; t += step) {
      await seek(t);
      for (const el of targets()) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const onCanvas = r.right > 0 && r.bottom > 0 && r.left < W && r.top < H;
        if (!onCanvas || found.has(el) || !isVisible(el)) continue;
        const outOfSafe = r.left < s.left - 0.5 || r.top < s.top - 0.5 || r.right > s.right + 0.5 || r.bottom > s.bottom + 0.5;
        if (hitsCorner(r)) found.set(el, { at: +t.toFixed(2), what: describe(el), problem: "in a corner zone" });
        else if (isText(el) && outOfSafe) found.set(el, { at: +t.toFixed(2), what: describe(el), problem: "text outside the safe box" });
      }
    }
    await seek(0);
    return Array.from(found.values());
  }

  function showSafeArea() {
    if (!canvasInfo) return;
    const s = canvasInfo.safe;
    const box = document.createElement("div");
    box.style.cssText =
      "position:absolute;left:" + s.left + "px;top:" + s.top + "px;width:" + s.width + "px;height:" + s.height +
      "px;outline:3px dashed #ff2d55;pointer-events:none;z-index:99999";
    document.body.appendChild(box);
    [
      [0, 0],
      [canvasInfo.width - s.left, 0],
      [0, canvasInfo.height - s.top],
      [canvasInfo.width - s.left, canvasInfo.height - s.top],
    ].forEach(([x, y]) => {
      const c = document.createElement("div");
      c.style.cssText =
        "position:absolute;left:" + x + "px;top:" + y + "px;width:" + s.left + "px;height:" + s.top +
        "px;background:rgba(255,45,85,.35);pointer-events:none;z-index:99999";
      document.body.appendChild(c);
    });
  }

  window.Wrenn = {
    SIZES,
    VIBES,
    vibe,
    clamp,
    canvas,
    timing,
    loadImage,
    loadImages,
    loadVideo,
    fontsReady,
    syncVideo,
    install,
    fail,
    device,
    mockup,
    split,
    reveal,
    hide,
    hexToRgb,
    rgbToHex,
    mix,
    shade,
    luminance,
    contrast,
    readableOn,
    alpha,
    random,
    hit,
    sound,
    kit,
    checkSafeArea,
    showSafeArea,
  };
})();
