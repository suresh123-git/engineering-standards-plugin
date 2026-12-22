# Example: `/pr-review` output

> Illustrative output for `/pr-review 482`, a fictional PR titled "Add coupon codes to checkout" (React frontend, Node API, 9 files, +340/−22).

## Verdict: Request changes
The feature matches the linked issue and is well structured, but the discount is calculated from a client-supplied value, so anyone can set their own price. That must be fixed before merge. The other comments are optional.

## PR understanding
- **Intent:** let customers apply one coupon code at checkout (issue #470).
- **Scope:** new `POST /checkout/coupon` endpoint, a `coupons` table migration, a coupon input on the checkout page.
- **Risk areas:** money (price calculation), a new public endpoint, a migration.
- **Scope check:** the PR also renames `cartTotal` to `subtotal` in 3 files; that's harmless but unrelated, so mention it in the description.

## Blocking findings

### [Critical] Discount amount is trusted from the client
- Location: `api/src/checkout/coupon.controller.ts:31`
- Category: security
- Problem: the handler applies `req.body.discountPercent` instead of reading the coupon's percentage from the database; the code lookup only checks that the coupon exists.
- Why it matters: any user can send `discountPercent: 100` with any valid code and check out for free.
- Recommendation: load the coupon by code and use its stored `percent`; ignore client discount fields entirely.

### [High] A coupon can be redeemed more than its limit under concurrency
- Location: `api/src/checkout/coupon.service.ts:54-61`
- Category: correctness
- Problem: `usesLeft` is read, checked and decremented in separate queries without a transaction or row lock.
- Why it matters: two simultaneous checkouts can both pass the check when one use is left.
- Recommendation: `UPDATE coupons SET uses_left = uses_left - 1 WHERE code = $1 AND uses_left > 0 RETURNING *` and treat zero rows as "coupon exhausted".

## Non-blocking suggestions & questions
- `suggestion:` normalise codes to uppercase on both save and lookup (`coupon.service.ts:20`); right now `save10` and `SAVE10` differ.
- `question:` should an expired coupon show "expired" or the generic "invalid code"? The issue doesn't say.

## Test and compatibility assessment
- Tests cover a valid code and an unknown code; add one for the client-supplied discount (expect it ignored) and one concurrent-redemption test.
- The migration only adds a new table: safe to run before the deploy, no lock risk.
- No public API changes besides the new endpoint; the OpenAPI spec is updated.

## What's good
Clear separation between controller and service, and the checkout UI handles the error states (invalid, expired, exhausted) without a page reload.

## Suggested follow-ups
- Rate-limit `POST /checkout/coupon` to stop code guessing (separate issue).

## Inline comments (paste-ready)
- `api/src/checkout/coupon.controller.ts:31` — Blocking: please read the discount from the stored coupon, not from `req.body`. As written, a client can send `discountPercent: 100`.
- `api/src/checkout/coupon.service.ts:54` — Blocking: this check-then-decrement can over-redeem under concurrency; a conditional `UPDATE ... WHERE uses_left > 0 RETURNING *` makes it atomic.
