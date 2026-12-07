# Discovery → PBX Builder handover contract

Discovery is the consultation source of truth. PBX Builder is a separate deployment application and consumes the exported Discovery project JSON.

## Current envelope

- Format identifier: `aatrox.pbx-project`
- Current schema version: 16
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
