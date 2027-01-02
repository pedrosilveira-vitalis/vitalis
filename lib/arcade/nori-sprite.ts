/**
 * Nori as a standalone SVG, for drawing onto a canvas.
 *
 * Canvas cannot render a React component, so the game rasterises this string
 * into an Image once and blits it. The geometry is copied from
 * components/Nori.tsx deliberately rather than abstracted out of it: that
 * component is used across the whole site and is not worth destabilising for
 * a game. A test reads both files and fails if the body path drifts apart, so
 * the copy cannot quietly stop being Nori.
 *
 * The ground shadow from the component is left out — the game draws its own,
 * which moves with the hop.
 */

/** The body outline, checked against the component by a test. */
export const NORI_BODY =
  "M101 76c-12 15-51 22-54 57-5 54 100 64 107 8 4-32-25-48-53-65Z";

export function noriSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 210" fill="none">
<defs><linearGradient id="n" x1="75" y1="75" x2="148" y2="180" gradientUnits="userSpaceOnUse">
<stop stop-color="#ffe3c8"/><stop offset=".46" stop-color="#f6b99f"/><stop offset="1" stop-color="#df847e"/>
</linearGradient></defs>
<g stroke="#223d54" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
<path d="M73 93 58 68 52 38M58 68 33 60 28 49M101 87 104 49 118 30 119 17M104 49 88 35 85 22M131 91 149 65 155 39M149 65 172 62 181 51"/>
<path d="M153 147c39-32 44 6 18 15l-18 5" stroke-width="6"/>
<path d="m78 168-5 20h-10m63-20 8 20h10"/>
<path d="${NORI_BODY}" fill="url(#n)"/>
<path d="M51 145c-24-9-24 22-12 19m0-10v10m7-11v9m105-18c19-6 27 18 17 21m-1-10 1 10m-9-10 1 8" fill="#f8c4a6" stroke-width="5"/>
</g>
<path d="M67 113c4-10 13-13 20-17" stroke="#fff4e1" stroke-width="7" stroke-linecap="round" opacity=".75"/>
<g fill="#223d54"><ellipse cx="80" cy="131" rx="5.5" ry="8"/><ellipse cx="120" cy="131" rx="5.5" ry="8"/></g>
<ellipse cx="65" cy="145" rx="9" ry="5" fill="#e98286"/><ellipse cx="136" cy="145" rx="9" ry="5" fill="#e98286"/>
<path d="M91 145q9 13 19 0" stroke="#223d54" stroke-width="4.5" stroke-linecap="round"/>
<circle cx="78" cy="128" r="1.7" fill="white"/><circle cx="118" cy="128" r="1.7" fill="white"/>
</svg>`;
}

/** A data URL the browser can load straight into an Image. */
export function noriDataUrl(): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(noriSvg())}`;
}
