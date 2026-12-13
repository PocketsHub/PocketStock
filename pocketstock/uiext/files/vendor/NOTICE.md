# Third-party code in this folder

Both files are copied unchanged from their npm packages, so the dashboard can scan and draw
barcodes without loading anything from another site (the dashboard's CSP only allows its own files).

| File | Package | License |
| --- | --- | --- |
| `zxing.min.js` | [@zxing/library](https://github.com/zxing-js/library) 0.23.0 (`umd/index.min.js`) | Apache License 2.0 |
| `qrcode.mjs` | [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 (`dist/qrcode.mjs`) | MIT, Copyright (c) 2009 Kazuhiko Arase |

`zxing.min.js` is only loaded on phones and browsers without a built-in barcode reader
(`BarcodeDetector`), the first time the camera scanner opens.
