# Pixlu

[![Live Demo](https://img.shields.io/badge/demo-live-ff3b1d?style=flat-square)](https://aizayano.github.io/pixlu/)
[![Follow @captainfinite](https://img.shields.io/badge/X-%40captainfinite-050506?style=flat-square&logo=x)](https://x.com/captainfinite)
[![GitHub stars](https://img.shields.io/github/stars/aizayano/pixlu?style=flat-square&color=f4f4f6)](https://github.com/aizayano/pixlu/stargazers)
[![License: MIT](https://img.shields.io/badge/license-MIT-1a1a20?style=flat-square)](LICENSE)

A pure client-side pixel art studio that converts any image into pixel art directly in your browser—no servers, no uploads, and zero dependencies.

**[Try Pixlu Live](https://aizayano.github.io/pixlu/)** · If you like Pixlu, please **★ Star** this repo!

[![Pixlu — Browser Pixel Art Studio](og-image.png)](https://aizayano.github.io/pixlu/)

## Features

- **100% Local Processing**: Everything runs in-browser using HTML5 Canvas and JavaScript.
- **K-Means Color Quantization**: Extracts an adaptive palette (4–128 colors) with perceptual color weighting.
- **Dithering Modes**: Choose between **None**, **Ordered** (8×8 Bayer matrix), and **Floyd-Steinberg** error diffusion.
- **Pixel Styles**: Render as **Classic Square**, **Square + Grid Lines**, **Rounded Pixels**, or **Circle Dots**.
- **Tone & Grid Controls**: Adjust pixel size (`3px–24px`), output width (`128px–1024px`), contrast, and saturation, with optional **Auto-update on change**.
- **Quick Presets**: One-click presets for **8-Bit Retro**, **Lo-Fi 8 Colors**, **Crisp 16-Bit**, and **Vibrant Poster**.
- **Viewport & Comparison**:
  - **Split Compare** slider and **Hold: Original** peek mode.
  - **Fit / 1× / 2×** zoom on a transparency checkerboard stage.
- **Convenient Input & Export**:
  - Drag & drop, file picker, clipboard paste (`Ctrl+V`), or a built-in synthwave sample image.
  - Click any swatch in the extracted palette to copy its `#HEX` code.
  - Download native **PNG**, **4× upscaled PNG**, or copy the result directly to your clipboard.

## Usage

Open `index.html` in any modern web browser, or serve the folder locally:

```bash
npx serve .
```

## Privacy & FAQ

- **Are my images uploaded anywhere?** No. All resizing, K-means quantization, dithering, and PNG exports run 100% locally in your browser via HTML5 Canvas.
- **Do you track users or use cookies?** No cookies or personal tracking. Basic, aggregate page-view counts are measured with cookie-free Cloudflare Web Analytics.
- **Can I run it offline?** Yes—clone the repo and open `index.html` directly in your browser.

## License

[MIT](LICENSE) © 2026 Aazim Quadiri

## Links

- X: [@captainfinite](https://x.com/captainfinite)
- GitHub: [aizayano/pixlu](https://github.com/aizayano/pixlu)
