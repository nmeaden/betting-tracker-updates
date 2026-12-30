# Slip reader

Reads the text in a slip photo on the phone itself. Nothing here is changed from the originals, apart from a removed source map comment.
All of it is under the Apache 2.0 licence in `LICENSE.txt`.

| File | From (npm) |
|---|---|
| `tesseract.esm.min.js`, `worker.min.js` | tesseract.js 7.0.0 |
| `tesseract-core-simd-lstm.wasm.js` | tesseract.js-core 7.0.0 |
| `eng.traineddata.gz` | @tesseract.js-data/eng, `4.0.0_best_int` |

After replacing any of them, raise the number in `READER` in `sw.js`, so phones fetch the new ones.
