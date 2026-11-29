# Example: `/security` output (Express API)

> Illustrative output. The project, code and findings are fictional.

## Summary
Read-only assessment of the whole repository (Express 4 API, 31 routes, PostgreSQL via `pg`). **2 High, 1 Medium, 1 Low.** No live secrets were found. Highest risk: password-reset tokens and file downloads.

## Attack surface
| Entry point | Auth | Sensitive data |
|---|---|---|
| `POST /auth/login`, `/auth/reset` | none | credentials, reset tokens |
| `GET /files/:name` | session | customer uploads |
| `/admin/*` (6 routes) | session + `isAdmin` | all users |
| `POST /webhooks/stripe` | signature | payment events |

## Findings

### [High] Password-reset tokens are predictable
- Location: `src/auth/reset.js:18`
- Category: security · OWASP A02 Cryptographic Failures
- Problem: the token is `Math.random().toString(36).slice(2)`, which is not cryptographically secure, and tokens never expire.
- Attack scenario: an attacker requests a reset for a victim's email, then guesses or brute-forces the short token on `/auth/reset/confirm` (no rate limit) and sets a new password. Impact: account takeover.
- Recommendation: `crypto.randomBytes(32).toString('hex')`, store only its SHA-256 hash, expire after 30 minutes, and rate-limit the confirm route.
- Verification: unit test that two tokens differ and an expired token is rejected.

### [High] Path traversal in file download
- Location: `src/files/routes.js:27`
- Category: security · OWASP A01 Broken Access Control
- Problem: `res.sendFile(path.join(UPLOAD_DIR, req.params.name))` uses the name unchecked, and nothing verifies that the file belongs to the caller.
- Attack scenario: a signed-in user requests `/files/..%2F..%2F.env` to read server configuration, or another user's upload by name.
- Recommendation: look files up by id in the database scoped to `req.user.id`, then send the stored path; reject names containing path separators.
- Verification: e2e test requesting `../package.json` and another user's file expects 404.

### [Medium] Admin routes rely on a client-supplied flag
- Location: `src/admin/middleware.js:9`
- Category: security · OWASP A01
- Problem: `isAdmin` reads `req.session.role`, which is set from the login request body in `src/auth/login.js:44`.
- Attack scenario: send `role=admin` in the login request to get admin access.
- Recommendation: load the role from the `users` table on login; never trust it from the request.

### [Low] Missing security headers
- Location: `src/app.js`
- Category: security · OWASP A05 Security Misconfiguration
- Problem: no `helmet()` and `x-powered-by` is enabled.
- Recommendation: add `helmet()` with the project's CSP; disable `x-powered-by`.

## Secure by default
Parameterised queries are used everywhere (`pg` placeholders), and the Stripe webhook verifies its signature before parsing.

## Remediation order
1. Admin role (Medium, but trivial to exploit) and reset tokens.
2. File download scoping.
3. Headers.

## Residual risk
Dependencies were not audited: `npm audit` was not run in this read-only pass. Run it, or `/dependencies`, next.
