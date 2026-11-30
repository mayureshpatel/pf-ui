# E2E Tests (Playwright)

## Prerequisites

1. **Backend running** at the URL `E2E_API_URL` points to (default `http://localhost:8080/api/v1`).
   `playwright.config.ts` only auto-starts the frontend (`npm run start`) via its `webServer`
   option — the backend is a separate service with its own database and env vars (see
   `pf-data-service/CLAUDE.md`) and isn't started automatically here.
2. **A test user must already exist** against that backend, with a known username/password.
   `global-setup.ts` logs in as this user once before the suite runs and caches the resulting
   session for every test — it does not create the account.

   There's no self-service registration to do this with: `POST /auth/register` requires
   `ROLE_ADMIN` (see `AuthenticationController`), and no seed/bootstrap data creates a default
   user anywhere in this repo. Create one directly, e.g. against your local Postgres:

   ```sql
   -- password hash below is bcrypt for a password of your choosing; generate your own with
   -- `htpasswd -nbB <username> <password>` (ships with macOS) or any bcrypt tool -- Spring
   -- Security's BCryptPasswordEncoder accepts the $2a$/$2b$/$2y$ variants interchangeably.
   INSERT INTO users (username, password_hash, email, last_updated_by, role)
   VALUES ('<username>', '<bcrypt-hash>', '<username>@example.com', 'system', 'USER');
   ```

## Running

```bash
E2E_USERNAME=<username> E2E_PASSWORD=<password> npm run e2e
```

Or put them in `e2e/.env` (gitignored), which `playwright.config.ts` loads when it exists, and
run plain `npm run e2e`. Variables set in the shell take precedence over the file.

```
E2E_USERNAME=<username>
E2E_PASSWORD=<password>
```

Optional env vars:
- `E2E_API_URL` — backend base URL (default `http://localhost:8080/api/v1`).
- `CI` — when set, disables reusing an already-running dev server and enables retries.

`npm run e2e:ui` opens Playwright's UI mode for interactive debugging.

## Auth rate limits and parallel runs
The backend rate-limits `/api/v1/auth/*` per client IP per minute: 10 `authenticate`, 5 `register` and
60 `refresh` calls (`RateLimitingFilter` in `pf-data-service`). Every Playwright worker runs on the same
machine, so all workers share those three budgets, and the app itself calls `refresh` each time a page
loads. A busy parallel run can therefore get `429 Too many authentication attempts`.

The helpers absorb this: `getAuthToken` reuses a cached access token instead of refreshing on every call,
and the token fetch (including the one cleanup uses) and `registerTestUser` wait out a 429 and retry for
up to 70 seconds before failing with an error that names the rate limit. The app's own page-load refreshes
and the sign-up form are not retried: a 429 there sends the test to the sign-in page or shows
"Registration failed", and the test then times out waiting for a page it never reaches. With the default
limits, a run on the default worker count trips them (PF-1011).

For a parallel run, start the backend you test against with higher limits. The three limits are read from
environment variables, and the defaults above apply when they are unset, so this changes nothing for any
other run:

```bash
RATE_LIMIT_REFRESH_PER_MINUTE=600 RATE_LIMIT_REGISTER_PER_MINUTE=60 RATE_LIMIT_AUTH_PER_MINUTE=60 ./mvnw spring-boot:run
```

Only use raised limits on a local backend. Without them, run serially instead:

```bash
npx playwright test --workers=1
```

The backend logs every rejected request as a `WARN` line starting `Rate limit of`, so a 429 is visible in
its console even though the request never reaches the request logger.

## Layout
- `global-setup.ts` — logs in once, caches the session to `e2e/.auth/user.json` (gitignored).
  Every test starts already authenticated via `playwright.config.ts`'s `use.storageState`.
  The cached session is the HttpOnly `pf_refresh` cookie (the app keeps its access token in memory
  and restores the session from that cookie on startup, PF-899), not a token in localStorage. After
  upgrading to this version, re-run once with `E2E_USERNAME`/`E2E_PASSWORD` set to refresh the cache
  (an older `user.json` holds the old token format and no longer authenticates). `getAuthToken(page)`
  in `helpers/api.ts` exchanges the cookie for an access token through `/auth/refresh`, via
  `helpers/auth.ts`, which caches the token per browser context until a minute before it expires or
  until the `pf_refresh` cookie changes (a new login, a registration or a rotation by the app).
- `harness.smoke.spec.ts` — proves the harness itself works (auth caching + route guards).
  Business-flow coverage lives in other spec files, not here.

## Cleaning up after tests
Specs import `test` and `expect` from `./fixtures/test`, not `@playwright/test`. That `test` deletes whatever
a test created after it ends, pass or fail: every `createTestX` helper in `helpers/api.ts` records what it
creates, and rows made through the UI are recorded with `trackByName(page, 'account' | 'merchant' | 'tag', name)`
right after the UI step. Deletion order is transactions (everything on a tracked account), budgets, tags,
categories (newest first), merchants, accounts. Users made with `registerTestUser` are not cleaned up (they are
separate users). Cleanup fails the test, naming every row it left behind, when it cannot get a token or a delete
fails (a 404 or 403 counts as removed: the backend answers 403 for a row that no longer exists, such as one the test deleted itself), so a leak is never silent.

`python3 e2e/leftovers.py` prints the E2E user's account/category/tag/merchant/transaction counts; run it before
and after a suite and the numbers must match. `--dry-run` lists the rows whose names start with `E2E` and
`--apply` deletes them (the one-time cleanup of leftovers from before this fixture existed).
