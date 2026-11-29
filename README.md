# RadView - Advanced Medical Imaging Workstation

**RadView is an independent software project, developed by Abdelrahman Osama (عبدالرحمن أسامة).** It is not affiliated with, endorsed by, or derived from any commercial medical-imaging vendor. It contains no code, logos, trademarks, names or assets of any such vendor; all icons, layout and branding are original. The UI follows general, common PACS/workstation conventions (dark theme, workflow steps, viewport layouts).

> Research and education software. **Not for clinical diagnosis.** Use only de-identified, public or synthetic data. RadView never produces automatic diagnoses.

A browser-based CT viewing and post-processing workstation built with React + TypeScript + Vite, Cornerstone3D (2D/MPR/tools), vtk.js (3D), Lucide icons, jsPDF and JSZip. Everything runs locally in the browser (local mode, IndexedDB). No server, no upload.

## What is new in v1.1
- **RadView is a CT-only workstation.** Non-CT files (MR, X-ray, mammography, PET...) are skipped on import with a clear message.
- **15 real public CT studies are preloaded** and open ready in the Patient Browser on first start: head (2), neck, chest (3, one CT angiography), lung, abdomen (2), chest-abdomen-pelvis, bladder, stomach, thyroid, and two studies of the same patient at different dates (HCC_018, liver, usable for Follow-up compare). Real de-identified clinical CT from The Cancer Imaging Archive (TCIA), CC BY 3.0 / 4.0 only. See `DATA_SOURCES.md` for collections, DOIs and licenses, and cite them if you use the data. All series are stored as JPEG 2000 Lossless (pixel-identical), so the app also exercises compressed transfer syntaxes. Size: about 93 MB of data, all in `dist/samples/radview-real-cases.zip`.
- Fixed CT display bug for pre-rescaled pixel data (preview/thumbnails/line profile).
- New layouts: Stack 3x2 and 4x4, Follow-up 2TP (compare), Vessel shortcut. "MPR Compare" is marked planned.
- New Favorite tools panel in Image Viewing (distance, circle ROI, parallel ranges, snapshot, export, ROI HU threshold, hide graphics, reference lines, full text, remove bones, define vessels, region growing). Diameter (long/short axis), Remove table, Neuro subtraction angiography, Endoscopic view and Visual alignment are shown disabled and marked **planned**.
- Credit: developed by Abdelrahman Osama.

## Run it

Requirements: Node.js 18+ (20/22 recommended).

```bash
npm install          # (.npmrc already sets legacy-peer-deps)
npm run build
npm start            # serves dist/ at http://localhost:5174
```

The ZIP already contains a ready `dist/` folder, so you can skip install/build: just `node serve.mjs` (needs only Node.js). Open it over http (not by double-clicking index.html: browsers block WebAssembly and workers on file://).

Note: the real-case data ZIP is in `dist/samples/` (not duplicated in `public/`). Before running `npm run dev` or rebuilding, copy it back: `mkdir -p public/samples && cp dist/samples/*.zip public/samples/`.

Development mode: `npm run dev` (http://localhost:5173).

First steps: the 15 CT studies are already in the **Patient Browser**; double-click one (or select it and press **Open**). Or drag and drop your own de-identified CT DICOM files / folder / ZIP anywhere in the window.

## Features and status

| Area | Status |
|---|---|
| Patient Browser: import files / folder / ZIP, search, date + modality + status filters, group by patient, series list, instance preview, delete with confirmation | Working |
| Worklist (list of local studies with status) | Working (local only, no DICOM worklist server) |
| Viewer: zoom, pan, window/level + presets, scroll, rotate 90, free rotate, flip H/V, invert, reset, fit, actual size, cine, screenshot (PNG), orientation labels, overlays | Working |
| Configurable mouse bindings (left / right / middle / wheel) | Working (Settings) |
| Layouts: 1x1, 2x1, 2x2 stacks, compare (two studies, synced scroll + zoom), MPR + VRT, MPR MIP | Working |
| MPR: axial / coronal / sagittal, synced crosshairs, reference lines, 3D VRT (presets, opacity, colour, view buttons), fullscreen viewport, layout reset | Working |
| Thick MPR / MIP / MinIP / AvgIP | Working (MPR slab modes) |
| Measurements: distance, angle, Cobb angle, rect/ellipse/circle/polygon ROI, area, HU probe, line profile; ROI mean/min/max/SD/area; edit, delete, save with study, CSV/JSON export | Working |
| Annotations: text, arrow, marker, freehand | Working |
| Segmentation: HU threshold with slice range, region growing, brush/eraser, dilate/erode, keep largest, volume + HU stats, 3D view | Working (semi-automatic) |
| Bone removal (CTA) | Working, semi-automatic: threshold + margin + vessel seeds. Weak where vessels touch bone. Review the result. |
| Curved MPR + vessel analysis: centerline from clicked points (+ snap to lumen), straightened CPR with rotation, cross-sections, area / diameter profile, stenosis % vs proximal/distal reference, CSV | Working on contrast CT; **basic geometric tool**, threshold-based lumen, sensitive to partial-volume and calcification. Not a certified quantification tool. |
| Parallel ranges (slab series at a given interval, ZIP of PNG) | Working |
| Reporting: templates (built-in + custom), auto patient/study info, measurements table, draft/final, PDF export | Working (no auto-diagnosis, text is user-written) |
| Export: PNG/JPEG (+ manifest.json), screenshots, report PDF, original DICOM files, measurements CSV/JSON | Working |
| Derived DICOM objects (SR / SC / segmentation), DICOM tag editing | **Unavailable (planned)** |
| PACS / DICOMweb query/send, e-mail / cloud distribution | **Unavailable (planned)** |
| Supabase cloud persistence | **Planned.** Schema is in `supabase/schema.sql`; app runs in local mode. |
| Multi-frame / compressed transfer syntaxes | Supported through Cornerstone codecs (tested mainly with uncompressed CT) |
| Non-CT modalities (MR, X-ray, PET, US) | Not supported by design (CT only); skipped on import |

## Reference workflow
Curved MPR and vessel analysis follow the general workflow of centerline definition -> curved reformat -> cross-sectional lumen measurement (length, diameter, area, stenosis).

## Licensing and data
- Project code: MIT-style, original. Third-party libraries: see `THIRD_PARTY_LICENSES.txt` (generated by `npm run licenses`; all permissive: MIT, ISC, BSD, Apache-2.0, MPL/MIT dual, BSL-1.0).
- Real cases: TCIA public CT collections, see `DATA_SOURCES.md` (CC BY, de-identified, attribution required).
- Never load identifiable patient data.

## Limits
- Volume processing runs in the browser on the main thread: large series (>500 slices) may be slow.
- Series must be a regular, single-orientation CT stack for MPR/3D/processing; otherwise the app explains why the tool is unavailable.

## Project layout
`src/core` (DICOM import, DB, viewer control, processing algorithms) · `src/workspaces` (Patient Browser, Image Viewing, MPR, Processing, Reporting, Export) · `src/ui` · `public/samples` · `tools/make_phantom.py` · `supabase/schema.sql` · `serve.mjs`

---
## ملخص بالعربي
RadView مشروع مستقل ومش تابع لأي شركة. بيشتغل كله على جهازك من غير سيرفر. شغّله بـ `node serve.mjs` وافتح http://localhost:5174 ، وبعدين Patient Browser ثم "Load demo phantoms". أي ميزة مش متنفذة مكتوب عليها "unavailable / planned". للاستخدام البحثي والتعليمي فقط، مش للتشخيص الطبي، وببيانات مجهولة الهوية فقط.


## Credits
Developed by **Abdelrahman Osama** (عبدالرحمن أسامة). RadView is an independent project, not affiliated with or endorsed by Siemens Healthineers or any other vendor.


## v1.2: 50 bundled cases

On first start RadView loads the core 15 cases, then loads 7 case packs (35 more cases) in the background (status shown bottom-left). All 50 end up in the Patient Browser and are stored locally in the browser (IndexedDB). Images are read from storage only when opened, so memory use stays low. "Load real CT cases" re-imports everything. Packs are plain ZIPs in `dist/samples/`; they can also be imported manually with Import files / ZIP. Needs a few GB free disk for browser storage.


## Case data is NOT in this code ZIP

This code-only package has no case data (the 50 CT cases are about 1.2 GB). Everything builds and runs without them; the app just starts empty and you can import any CT DICOM with "Import files / ZIP".
To get the 50 real public CT cases (TCIA, CC BY, see DATA_SOURCES.md) put these files in a folder `public/samples/` before `npm run build` (or in `dist/samples/` after it): `radview-real-cases.zip` (core, 15 cases), `index.json` and `radview-pack-A..G*.zip`. On first start the app loads the core set, then each pack in the background.
Hosting the data elsewhere: build with `VITE_DATA_BASE=https://your-host/folder/ npm run build` (the folder must serve CORS), or in the browser console run `localStorage.setItem('rvDataBase','https://your-host/folder/')`. You can also just download a pack ZIP and use Import files / ZIP in the Patient Browser, no hosting needed.

Run: `npm install && npm run build && node serve.mjs` then open http://localhost:5174 .
