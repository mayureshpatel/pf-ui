## Ticket
<!-- PF-XXX: one-line description. Write "None" for work without a ticket. -->

## Companion PR
<!-- Link the matching pf-data-service PR when the change spans both repos, otherwise "None". -->

## What changed
<!-- Short bullets a reviewer needs: the changes, not a file list. -->

## Why
<!-- The problem, the approach chosen, and alternatives rejected. -->

## Verification
<!-- Tick what you ran and add the evidence: test counts, CI run, live check. Mark items that don't apply "N/A" instead of ticking them. -->
- [ ] `./scripts/verify.sh` passes locally
- [ ] Acceptance criteria from the ticket are met

### Frontend checks
- [ ] `npm run lint` passes (ESLint plus the no-comments check)
- [ ] `npm run check:design` passes
- [ ] Contract: `src/app/generated/` was regenerated with `npm run generate:api`, never hand-edited
- [ ] UI changes were checked live in the browser on the personal test account, at phone width and in dark mode

## Policy
- [ ] No comments in code (only tool directives are allowed)
- [ ] No co-author trailers in any commit
- [ ] No mention of AI tools or models in commits, the title or this description
