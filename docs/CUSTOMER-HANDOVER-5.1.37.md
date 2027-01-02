# Customer handover 5.1.37

The customer report now uses its own script-free HTML renderer, independent of the engineering handover. The customer review document contains only department names and grouped hours, staff with assigned handsets (no extensions), three time-period route diagrams per flow, and call answering group members. Project name and reference remain for identification. Internal notes, site details, prompt scripts/audio references, carrier details, BLF keys and deployment findings remain excluded.

## Route diagrams

- The report derives layout from saved, reachable edges and refreshes linked user/department names. It does not alter saved canvas coordinates or project schema.
- Simple graphs use a top-down tree. Parallel edges with the same destination share a branch and retain all condition labels.
- Large, deeply nested, shared non-terminal or cyclic graphs fall back to connected step cards; continuation references preserve graph structure without shrinking the text.
- Business, after-hours, break and holiday routes are filtered separately. Identical closed/break routes are combined; different documented break paths are shown separately under after hours.
- Missing starting points or explicitly configured but unconnected menu options are reported as needing confirmation; no deployment behaviour is inferred from an absent route. The diagrams represent documented requirements, not a simulation of 3CX runtime precedence/defaults.
- Named objects retain their configured names even if the operator has used technical wording.

## Verification

- 281 automated tests passed (no failures or skips); JavaScript checks, React production build, Worker dry-run passed. The existing engineering handover HTML was byte-for-byte equal before and after the change for the same three synthetic projects.
- Chrome verified the customer handover modal, condensed schedule, 10-user phone list, three diagrams and answering group cards with a synthetic example. The medium and complex standalone examples displayed 15 and 60 time-period headings respectively, including the 300th user in the complex sample.
- Print / Save PDF generated the report's separate print window. Actual paginated PDF output was not accessible in this browser, so final A4 print/page-break acceptance remains outstanding. The report includes dedicated A4 margins, repeatable table headers, and print-safe route/member blocks; there is no server-side PDF renderer.
- Tests cover grouped hours, distinct and shared break routing, maximum-key cyclic graphs, long escaped labels, privacy and the original engineering report. No real customer data or PBX changes. Preview-only synthetic files are excluded from deployment.
