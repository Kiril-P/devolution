# Definition of Done

> Draft. The team confirms it at the next planning (write the date and attendees in the sprint file).

A backlog item is **Done** only when **all** of these are true:

1. **Merged to `main` through a pull request reviewed and approved by another team member** (no direct pushes; branch protection enforces it).
2. **CI is green** on the PR: lint, format check, tests, coverage ≥70% on the core logic of each service, image build.
3. **Deployed**: the CD run for the merge commit succeeded and `/health` returned 200 on Azure.
4. **Acceptance criteria** of the user story were checked on the deployed URL (or locally, if the story has no visible effect, and the PR says so).
5. **Tests** cover new core logic (`app/domain/`) and new endpoints.
6. **No secrets** were added; new config goes through env vars and is documented in `.env.example` / README.
7. **Docs updated** where the change touches them: `docs/spec.md` (contracts), `docs/data-model.md` (migrations), README (run/deploy), `AI_USAGE.md` (AI-assisted work).
8. The issue is closed and moved to **Done** on the GitHub Project.
