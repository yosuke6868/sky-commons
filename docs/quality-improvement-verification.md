# Seven-tower quality improvement, 2026-12-18 JST

Release stages (main and production assets checked separately):
- PR #27, f9075e8: dynamic render resolution. 75 tests, build, dry-run; automatic ratio 1.00→0.85 on software WebGL, explicit low fixed at 1.00; PC/portrait/landscape seven-map cycle passed.
- PR #28, 0b109c0: dispose old scene before construction, restore previous position after failed transition, entry pointer guard. 77 tests, build, dry-run, PC seven-map cycle with no full-detail wait passed.
- PR #29, 8a7f797: bounded fetch retry, obsolete Osaka terrain cancellation, real daytime fallback mosaic. 79 tests, build, dry-run; offline day/night ground visuals checked. Cached outer building visibility depends on view; offline geometry remains sparse. See osaka-day-overview.md.
- PR #30, 6a175ad: regional architecture batching, glazing and night facade changes. All seven night screenshots checked; a software-renderer tour initially observed two timeouts. Cleaned up header timer after response and added regression; 82 tests and subsequent seven-map PC cycle passed with no page errors (detail loading not awaited in the repeated cycle).
- PR #31, 9c57e24: articulated low-cost avatar details/gait, indoor window-side ambience, mobile credits/control layout. 83 tests, build, dry-run; two local clients, remote peer movement, running AudioContext, 360×640/640×360 and artificially constrained 240×160 layout checked.
- Final resource lifetime pass: dispose retired scene PBR and late GLTF assets, including resources that were not attached to the current scene at disposal.

## Limits
The visual checks used Chromium SwiftShader, and deterministic browser regressions blocked external city services. This does not constitute measured physical GPU performance, real mobile device thermal/battery tests, audible quality assessment or full-detail cross-device photo-equivalence. Seoul has the existing OSM and 10m-class satellite source rather than licensed fine aerial imagery; the exterior night lights and original virtual interiors are approximations. No gameplay, chat, account or map selection feature was introduced.
