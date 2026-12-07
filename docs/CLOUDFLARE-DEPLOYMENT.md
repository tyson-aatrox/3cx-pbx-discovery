# Cloudflare deployment notes

The standalone Discovery utility includes a Cloudflare Worker entry point at `src/index.ts` and static assets in `public/`.

The current Wrangler configuration deliberately disables both `workers.dev` and preview URLs. Do not enable a public route until the hostname is configured behind the approved Cloudflare Access / Entra ID policy.

## Current constraints

- Project drafts use browser-local storage, matching the accepted Discovery preview.
- There is no production multi-user D1 persistence layer in this baseline.
- Discovery does not connect to a PBX and does not perform PBX writes.
- The exported Discovery JSON remains the handover contract consumed by PBX Builder.
- Do not put PBX credentials, provisioning credentials, or 3CX backup contents into Discovery project JSON.

## Before production routing

1. Confirm the intended Worker route and DNS hostname.
2. Apply Cloudflare Access and Entra ID policies.
3. Verify the Access identity boundary and application-side session handling.
4. Decide and implement shared project persistence separately; do not silently change the JSON export contract.
5. Run the complete Discovery test suite and PBX Builder import regression tests.
6. Keep preview and production environments isolated.
