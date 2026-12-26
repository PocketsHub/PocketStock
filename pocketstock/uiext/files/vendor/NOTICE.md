# Third-party code in this folder

Both script files are copied unchanged from their npm packages, so the dashboard can scan and draw
barcodes without loading anything from another site (the dashboard's CSP only allows its own files).

| File | Package | License |
| --- | --- | --- |
| `zxing.min.js` | [@zxing/library](https://github.com/zxing-js/library) 0.23.0 (`umd/index.min.js`) | Apache License 2.0 |
| `qrcode.mjs` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 (`dist/qrcode.mjs`) | MIT, Copyright (c) 2009 Kazuhiko Arase |

`zxing.min.js` is only loaded on phones and browsers without a built-in barcode reader
(`BarcodeDetector`), the first time the camera scanner opens.

## Fonts (`../fonts`)

| File | Font | License |
| --- | --- | --- |
| `geist-latin.woff2`, `geist-latin-ext.woff2`, `geist-mono-latin.woff2` | [Geist and Geist Mono](https://github.com/vercel/geist-font) | SIL Open Font License 1.1, Copyright (c) 2023 Vercel, in collaboration with basement.studio |
| `plex-arabic-400.woff2`, `plex-arabic-500.woff2`, `plex-arabic-600.woff2` | [IBM Plex Sans Arabic](https://github.com/IBM/plex) | SIL Open Font License 1.1, Copyright (c) 2017 IBM Corp. |

The license text is at <https://openfontlicense.org>.
