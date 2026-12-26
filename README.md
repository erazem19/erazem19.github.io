# Krvavec 3D

A browser-based winter map of RTC Krvavec, Slovenia, built with Three.js, native scrolling, and Vite. WebGL 2 is required for the interactive terrain. All terrain, fonts and route data are local.

## Open offline

Open `Krvavec-3D.html` in Chrome or Edge. It contains the map and all its assets, so it works without an account or web server. If using the ZIP, extract it first.

To regenerate the standalone file after editing the project, run `npm ci` and `npm run standalone`.

## Run

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

For static hosting, run `npm run build` and serve the contents of `dist/` at the site root.

## Explore

Scroll or select a chapter to fly between views. Drag to orbit and use the + and − controls or pinch to zoom. Click a numbered slope, lift, summit or lodge to see details. Use Map layers and the legend to adjust visible features.

This is an illustrative map. The model exaggerates relief by 1.4×, and route profiles report estimates without that exaggeration. See [data sources and rebuild instructions](DATA.md).

## Browser check

With a local server running on port 3000, Python Playwright and Chromium installed at `/usr/bin/chromium`, run `python3 scripts/smoke.py`.
