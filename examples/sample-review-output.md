# Example: `/review` output (NestJS project)

> Illustrative output showing the structure required by `standards/global/review-findings.md`. The project and code are fictional.

## Summary
Reviewed the uncommitted changes to `src/orders/**` (4 files, +212/−38) that add order lookup and listing endpoints. Verdict: **Request changes** — 1 High, 1 Medium, 1 Low.

## Project context
TypeScript 5.4 · NestJS 10 · PostgreSQL via TypeORM · Jest + Supertest · feature modules with controller → service → repository layering. ESLint and Prettier enforce formatting, so style is not reviewed.

## Findings

### [High] Any signed-in user can read any order
- Location: `src/orders/orders.controller.ts:42`
- Category: security
- Problem: `GET /orders/:id` uses `JwtAuthGuard` only. `OrdersService.findOne(id)` loads by primary key without checking the caller, so authentication is enforced but ownership is not.
- Why it matters: a customer who changes the id in the URL sees another customer's address, items and payment status (OWASP A01, broken object-level authorization).
- Recommendation: pass the user to the service and scope the query, so a missing or foreign order both return 404.
- Example:
  ```ts
  findOne(id: string, user: AuthUser) {
    return this.repo.findOneByOrFail({ id, customerId: user.id });
  }
  ```

### [Medium] Listing endpoint accepts an unbounded page size
- Location: `src/orders/dto/list-orders.dto.ts:8`
- Category: performance
- Problem: `limit` is `@IsInt()` with no maximum and no default; `?limit=1000000` loads every order into memory.
- Why it matters: one request can exhaust the API's memory and hold a long-running query on the orders table.
- Recommendation: `@IsInt() @Min(1) @Max(100)` with a default of 20, matching `ListProductsDto`.

### [Low] New service branch has no test
- Location: `src/orders/orders.service.ts:71-80`
- Category: testing
- Problem: the `status === 'cancelled'` branch added in this change is not covered; `orders.service.spec.ts` only tests the happy path.
- Why it matters: the refund flag set in this branch is easy to break silently in a later refactor.
- Recommendation: add a case asserting a cancelled order returns `refundable: true`.

## What is done well
DTOs are validated with the global `ValidationPipe`, and the repository is injected through the module rather than instantiated, which keeps the service testable.

## Coverage
Reviewed: `src/orders/**`, the existing `ListProductsDto` for conventions, and `orders.service.spec.ts`. Not reviewed: migrations (none in this change) and e2e tests (not run).

## Recommended next steps
1. Fix the High finding and add an e2e test that requests another user's order and expects 404.
2. Bound `limit`, then re-run `/review`.
3. I can apply these fixes with `/refactor` if you want; nothing has been changed.
