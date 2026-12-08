# A2-1 — Photo to PDF targeted regression

From the repository root, with Node and Playwright installed:

```sh
python3 -m venv /tmp/a2-1-oracle
/tmp/a2-1-oracle/bin/python -m pip install Pillow==12.3.0 PyMuPDF==1.26.7
VITE_YM_ID=99999999 npm run build
/tmp/a2-1-oracle/bin/python qa/a2-1-photo-fixtures.py
node qa/a2-1-photo-unit.mjs
node qa/a2-1-photo-browser.mjs
/tmp/a2-1-oracle/bin/python qa/a2-1-photo-verify.py
```

All fixtures are synthetic or existing repository fixtures. The independent
oracle opens downloaded PDF files with MuPDF, decodes JPEG streams with
Pillow/libjpeg, verifies pixel equality for direct JPEGs, checks rendered
orientation/color/alpha, page order, geometry, margins and metadata removal.
The browser test runs the production build, not a mocked PDF generator.

The original 20-file, 50 MiB/file, 24 MP source and 8192-side limits remain.
The existing 128 MiB working budget now also bounds cumulative input sizes,
estimated decoded/encoding buffers and retained PDF objects. Final saving
charges the retained graph plus two output copies, so the effective maximum
output is approximately 42 MiB or less depending on page overhead. This is
a conservative accounting model, not an actual RSS guarantee. Large valid
images/batches may be refused; no hidden downsampling is performed. Main
thread fallback is limited to the existing 4 MP fallback budget.

Direct 8-bit Huffman DCT JPEGs retain the coding data (including progressive
scans); orientation is represented by PDF geometry. All source APP/COM
markers and trailing bytes are removed. A native decoder also opens the exact
sanitized bytes. Color-profile/Adobe-marked JPEGs and CMYK use color-managed
sRGB PNG conversion, as do WebP and PNG needing normalization. Original ICC
bytes are not retained, and colors outside sRGB may change. Rare unsupported
JPEG coding modes/multi-picture images are rejected rather than silently
modified. A valid entropy stream with bit changes that still constitute a
valid JPEG cannot in general be distinguished from an intended image without
an original checksum.

No runtime dependency or SW architecture change. The independent PDF decoder
is a CI oracle, not another runtime engine loaded in the private workspace.
The Python dependencies are QA-only.
