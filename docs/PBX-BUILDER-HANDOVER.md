# Discovery → PBX Builder handover contract

Discovery is the consultation source of truth. PBX Builder is a separate deployment application and consumes the exported Discovery project JSON.

## Current envelope

- Format identifier: `aatrox.pbx-project`
- Current schema version: 19
- Project identity and revision: `projectId`, `revision`, `createdAt`, `updatedAt`
- Consultation content: `requirements` (customer, sections, records, telephony and call flows)
- Deployment mapping area: `configuration`
- Handover state: `handoff`
- Accepted blocker exceptions: `review.overrides`

## Compatibility rules

1. Preserve the JSON export/import contract while the applications are split into separate repositories and Workers.
2. PBX Builder must validate the file and run supported schema migrations before mapping consultation data into deployment configuration.
3. Never infer a missing customer requirement, DID route, handset, user, department or porting detail.
4. Keep unresolved blockers and accepted exceptions visible to the engineering review process.
5. A Discovery export is a consultation handover, not deployment authorisation. The current project envelope explicitly records `deploymentPermitted: false`.
6. Do not put PBX credentials, internal service keys, provisioning passwords or live session tokens in the project file.
7. Keep round-trip and import regression fixtures synthetic and run them in both Offline and Live workflows.

Any future schema change must be versioned and covered by migration tests in Discovery and import compatibility tests in PBX Builder.

## Schema 18: BLF consultation

The requirements.blf object contains templates and user-owned assignments. No assignment means no requested BLF change; a blank assigned template is explicit. Template keys are logical ordered positions, not validated provisioning indexes. Templates may be previewed against different handset models. Before consuming schema 18, both builders must implement and test the schema migration and target mapping; never silently discard BLF requirements.

## Schema 19: typed BLF key settings

BLF template keys are now discriminated by key type. Supported types are None, Line, BLF, Speed Dial, Custom Speed Dial, Shared Park, Agent Login/Logout and Change Status. The key object contains only fields supported by that type; it has no customer-editable label. BLF and Speed Dial reference a Discovery user. Custom Speed Dial stores number, first name and last name. Shared Park stores a parking slot; Change Status stores a presence profile. Display labels are derived from these values.

Schema 18 BLF keys migrate to schema 19. Existing custom speed-dial labels are retained in the first-name field because schema 18 did not capture first and last name separately. Queue Login and Queue Logout migrate to the combined Agent Login/Logout key type.

Verified Yealink DSS preview layouts currently cover T53W, T54W, T46U and T73W. T73W uses eight keys per page across five pages (40 total). Other supported handset models display a generic logical key layout and remain marked unverified until model-specific capacity is confirmed. This consultation data is not a PBX provisioning payload; both PBX Builders must implement and test schema 19 mapping before deployment use.

## Preview 5.1.30: BLF editor refinement

The BLF template editor now uses flat, consistent button styling and a compact page selector. The selected handset layout remains the source of truth for key count and pagination. Key type and type-specific settings share a compact responsive row; Custom Speed Dial uses three aligned fields. Empty keys no longer display redundant "Not required" text. BLF and Speed Dial previews show the user's name with the extension beneath it, while Shared Park and Change Status show their configured destination separately. The dialog uses tighter spacing and a smaller maximum width/height without changing the schema 19 data contract.

## Preview 5.1.31: BLF editor typography and key removal

Restored one point of type size across the BLF editor controls, fields, labels, pagination and key descriptions. Explicit grid placement keeps key numbers, names and destinations aligned and prevents the Unassigned label from truncating. Added a distinct Remove key action alongside Clear key: clearing leaves the selected physical position empty; removing shifts later assignments forward and leaves the final physical position empty, preserving fixed handset capacity. Logical softclient/unverified key lists shrink on removal and retain one empty entry when the last key is removed. Pagination remains unchanged.

## Preview 5.1.32: BLF key type labels and theme shadow reset

BLF preview tiles now show the actual 3CX key type as the single-line primary label (for example BLF, Speed Dial, Shared Park or Change Status), with the assigned user/extension, number, park slot or status on a separate secondary line. The full text is retained in the tile title and accessible label. A higher-specificity dialog-scoped button reset removes native appearance, box shadows, filters and text shadows from default, hover, active and focus states without removing keyboard focus-visible outlines. Existing pagination, key removal and template schema remain unchanged.

## Discovery workflow simplification (schema 19 compatibility)

Sites are planning records only. Department office hours and timezone are independent of sites. A user's or DID's explicit site and department references are independent. Consumers must not derive site from department, infer department from site, or enforce matching sites. The legacy department `siteId` field stays in the schema 19 file for round-trip compatibility; it has no active meaning. New departments leave it empty.

Phone numbers are requirements inventory. Port / Retain / New is a requirement, not a porting workflow. The legacy `telephony.ports` array remains in the project file for older drafts; do not create, require, schedule, or execute a port from it. It is not shown in discovery or handover reports. Editing an existing DID to a non-Port requirement or deleting it detaches its obsolete port reference while retaining other legacy port metadata. Export the original file before making such edits if the historical membership is needed. Existing original files are not rewritten by import. Both PBX Builders must verify schema 19 semantic compatibility before release; no PBX writes are authorised.

The legacy workbook Departments Site column is ignored. A replacement workbook should remove that column and related instructions; independent user site and department columns remain.
