// Reading the logo, fonts and colors from the page.

export type PageBrand = {
  logo: { kind: 'url'; url: string } | { kind: 'svg'; svg: string } | null
  colors: string[]
  fonts: string[]
  fontFiles: { url: string; family: string; weight: string }[]
}

// Runs inside the page. Plain JavaScript in a string, so nothing from Node goes in there.
export const READ_BRAND = `(() => {
  const out = { logo: null, colors: [], fonts: [], fontFiles: [] }
  const hex = (c) => {
    const m = /rgba?\\(([^)]+)\\)/.exec(c || '')
    if (!m) return ''
    const p = m[1].split(/[\\s,/]+/).filter(Boolean).map(Number)
    if (p.length < 3 || (p.length > 3 && p[3] < 0.5)) return ''
    return '#' + p.slice(0, 3).map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase()
  }
  const style = (el) => (el ? getComputedStyle(el) : null)
  const addColor = (c) => { const h = hex(c); if (h && !out.colors.includes(h)) out.colors.push(h) }
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 }

  // Colors: page background, text, header, headings, buttons and links
  const body = document.body
  addColor(style(body)?.backgroundColor)
  addColor(style(document.documentElement)?.backgroundColor)
  addColor(style(body)?.color)
  const header = document.querySelector('header, [role="banner"], nav')
  addColor(style(header)?.backgroundColor)
  const h1 = document.querySelector('h1') || document.querySelector('h2')
  addColor(style(h1)?.color)
  const buttons = Array.from(document.querySelectorAll('button, a[class*="btn"], a[class*="button"], [role="button"], input[type="submit"]')).filter(visible).slice(0, 8)
  for (const b of buttons) { addColor(style(b).backgroundColor); addColor(style(b).color) }
  const link = Array.from(document.querySelectorAll('main a, a')).find(visible)
  addColor(style(link)?.color)
  out.colors = out.colors.slice(0, 8)

  // Fonts: the headline's and the body text's, by name
  const generic = ['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', '-apple-system', 'blinkmacsystemfont', 'inherit', 'initial']
  for (const el of [h1, body]) {
    const first = (style(el)?.fontFamily || '').split(',')[0].trim().replace(/^["']|["']$/g, '')
    if (first && !generic.includes(first.toLowerCase()) && !out.fonts.includes(first)) out.fonts.push(first)
  }
  // Font files from @font-face, only from this site, only for the fonts above
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules
      try { rules = sheet.cssRules } catch { continue }
      for (const rule of Array.from(rules || [])) {
        if (!(rule instanceof CSSFontFaceRule)) continue
        const family = rule.style.getPropertyValue('font-family').trim().replace(/^["']|["']$/g, '')
        if (!out.fonts.includes(family)) continue
        const src = rule.style.getPropertyValue('src')
        const m = /url\\(\\s*["']?([^"')]+)["']?\\s*\\)/.exec(src)
        if (!m) continue
        const url = new URL(m[1], sheet.href || location.href)
        if (url.origin !== location.origin) continue
        out.fontFiles.push({ url: url.href, family, weight: rule.style.getPropertyValue('font-weight').trim() || '400' })
      }
    }
  } catch {}

  // Logo: a picture in the header, or anything called "logo"
  const isLogo = (el) => /logo/i.test([el.id, el.getAttribute('class'), el.getAttribute('alt'), el.getAttribute('aria-label'), el.getAttribute('src')].join(' '))
  const inHeader = header ? Array.from(header.querySelectorAll('img, svg')) : []
  const all = Array.from(document.querySelectorAll('img, svg'))
  const logoEl =
    inHeader.find((el) => visible(el) && (isLogo(el) || isLogo(el.parentElement || el))) ||
    all.find((el) => visible(el) && isLogo(el)) ||
    inHeader.find((el) => visible(el) && el.closest('a[href="/"], a[href="' + location.origin + '/"]'))
  if (logoEl && logoEl.tagName.toLowerCase() === 'img' && (logoEl.currentSrc || logoEl.src)) {
    out.logo = { kind: 'url', url: logoEl.currentSrc || logoEl.src }
  } else if (logoEl) {
    const svg = logoEl.cloneNode(true)
    if (!svg.getAttribute('xmlns')) svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    out.logo = { kind: 'svg', svg: svg.outerHTML }
  } else {
    const touch = document.querySelector('link[rel~="apple-touch-icon"]')
    const og = document.querySelector('meta[property="og:image"]')
    if (touch && touch.href) out.logo = { kind: 'url', url: touch.href }
    else if (og && og.content) out.logo = { kind: 'url', url: new URL(og.content, location.href).href }
  }
  return out
})()`

// Keeps only real hex colors and plain font names, whatever the page sent back
export function cleanBrand(raw: unknown): PageBrand {
  const r = (raw ?? {}) as Record<string, unknown>
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
  const colors = list(r.colors).filter((c): c is string => typeof c === 'string' && /^#[0-9A-F]{6}$/.test(c)).slice(0, 8)
  const fonts = list(r.fonts)
    .filter((f): f is string => typeof f === 'string')
    .map((f) => f.replace(/[^\w .-]/g, '').trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 3)
  const fontFiles = list(r.fontFiles)
    .filter((f): f is PageBrand['fontFiles'][number] => {
      const o = f as Record<string, unknown>
      return !!o && typeof o.url === 'string' && typeof o.family === 'string' && typeof o.weight === 'string'
    })
    .slice(0, 20)
  let logo: PageBrand['logo'] = null
  const l = r.logo as Record<string, unknown> | null
  if (l && l.kind === 'url' && typeof l.url === 'string') logo = { kind: 'url', url: l.url }
  if (l && l.kind === 'svg' && typeof l.svg === 'string' && /^<svg[\s>]/i.test(l.svg)) logo = { kind: 'svg', svg: l.svg }
  return { logo, colors, fonts, fontFiles }
}
