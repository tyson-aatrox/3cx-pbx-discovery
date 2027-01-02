# Discovery 5.1.36 regression report

Baseline: Aatrox-Communications/3cx-pbx-discovery main at 6258d5dec9af773e8ead5a415d89adcfa718d036.

## Results

- 276 automated tests passed; no failures or skips. Syntax checks, React production build and Cloudflare Wrangler dry-run passed (no Cloudflare deployment performed).
- Synthetic project acceptance fixtures:

| Project | Sites | Departments | Users | Assigned handsets | Call flows | BLF templates | Customer diagrams |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Simple | 1 | 1 | 10 | 8 | 1 | 1 | 3 |
| Medium | 3 | 5 | 50 | 40 | 5 | 3 | 15 |
| Complex | 15 | 20 | 300 | 240 | 20 | 10 | 60 |

All three pass model validation, consultation completion, JSON round-trip, engineering review and customer/engineering HTML handover tests. In local Chrome, all three dashboards displayed the expected counts, 9/9 sections complete and zero blockers (two non-blocking review items). Confirmed department list and add modal have no site selector, user pagination advances on the 300-user project, and customer report previews show the requested headings (all 60 period-specific headings on the complex project). No customer or live PBX data used.

## Corrected defects

- Sites are physical planning entities; departments are independent call-routing entities. Do not reject cross-site user/DID assignments or inherit location from department. Historical department site IDs are retained as inert metadata for older schema-19 JSON files. Workbook v1.3's deprecated department site column is ignored with a warning; ambiguous duplicate department names are rejected with a clear message.
- Customer queue/ring-group member lists preserve distinct groups even if names and extensions are identical; genuinely shared objects are listed once. Customer diagram captions no longer refer to internal route tables.
- Version identifiers, imports and health endpoints align to 5.1.36. Porting workflow kept intact; call-flow editor UI conversion deferred.

## Remaining verification

- Accessible Builder source baseline: tyson-aatrox/3cx-pbx-builder main a573000f5fe6c96432f21a94e2f91519bd2f3fe8 (Offline 0.28.10, Live 0.29.1-preview9.3c4). 107 Live web tests passed and Offline syntax checks passed. No dedicated schema-19 Discovery JSON importer was found. Implement and verify Discovery-to-Builder mapping on a lab PBX separately; no live writes tested or authorised here.
- Actual downloaded/printed A4 PDF pages, all browser file-picker import/export paths, real handset BLF physical layouts, and production authentication, access control, rollback and customer-data handling need acceptance. Local browser draft storage is not shared persistent project storage.
- The old standalone stage1-dom manual harness is not part of this automated suite and was not executed; it needs migration to the current UI. Workbook template column cleanup and the final call-flow editor React migration are separate changes.
