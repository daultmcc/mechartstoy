# Quick-resolve calibration points

Real battles that quick-resolve's numbers (`src/campaign/quick.ts`) were fitted to, gzipped JSON as base64 (what `npm run calibrate -- --b64` prints).

- `battles-1.b64`: 200 battles, 100 as Strait campaigns asked for them and 100 rolled provinces (sims scenarios `campaign` and `province`).
- `strait-campaigns-2.b64`: the 979 battles of 24 whole Strait campaigns fought for real (`npm run campaign -- --resolve real --count 24 --prefix r --json`).

Refit with `npm run calibrate -- --data calibration/battles-1.b64,calibration/strait-campaigns-2.b64`. Add new runs here after a balance pass that changes how province battles go.
