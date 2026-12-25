# Backends

Where each backend keeps its files, how its routes are protected, and its database commands. Read
the section for the project's backend: `adapter.backend` in the config file, or the `--backend`
the developer chose.

In a project with a frontend, every server path below is under `server/`.

## Every backend

The config file has the same keys in TypeScript and JSON. In `selfauth.config.json`:

```json
"permissions": ["orders.view", "orders.view_any", "orders.create"],
"roles": { "user": ["orders.view", "orders.create"], "admin": ["orders.view_any"] },
```

The rules don't change from one backend to another:
- Change behaviour in the config file only. The generated core stays as generated (rule 9).
- Declare each permission under `authorization.permissions` and grant it to roles. A guard that
  names an undeclared permission fails when the route is defined (AUTHZ-PERM-004).
- Load a resource on the server, through a registered ownership policy. Never take an owner ID
  from the client (AUTHZ-RES-003).
- A protected group refuses a route that has no guard (AUTHZ-CORE-001).
- After changing roles or permissions, run the seed. The server reads roles from the database,
  and refuses to start without them.

On the in-memory store there is no seed, no create-admin and no migrations.

| Backend | Config file | Generated core, left as generated | Your routes | Mailer |
| --- | --- | --- | --- | --- |
| `express` | `src/config/selfauth.config.ts` | `src/auth/**` | `src/routes/` | `createMailer()` in `src/email/mailer.ts` |
| `fastify` | `src/config/selfauth.config.ts` | `src/auth/**` | `src/routes/` | `createMailer()` in `src/email/mailer.ts` |
| `next` | `src/config/selfauth.config.ts` | `src/auth/**` | `src/app/api/<name>/route.ts` | `createMailer()` in `src/email/mailer.ts` |
| `gin` | `selfauth.config.json` | `internal/auth/`, `internal/ginauth/` | `internal/routes/routes.go` | `NewMailer` in `internal/email/mailer.go` |
| `flask` | `selfauth.config.json` | `app/auth/`, `app/flask_auth.py` | `app/routes.py` | `create_mailer` in `app/mailer.py` |

`selfauth add` puts the Express and Fastify files under `<src>/selfauth/` instead, for example
`src/selfauth/auth/**` and `src/selfauth/config/selfauth.config.ts`.

| Backend | Apply migrations | Seed the roles | First administrator |
| --- | --- | --- | --- |
| `express`, `fastify`, `next` | `selfauth db migrate` (or `npm run db:migrate`) | `npm run db:seed` | `npm run db:create-admin <email>` |
| `gin` | `selfauth db migrate` (or `go run ./cmd/migrate up`) | `go run ./cmd/seed` | `go run ./cmd/create-admin <email>` |
| `flask` | `selfauth db migrate` (or `python -m app.cmd.migrate up`) | `python -m app.cmd.seed` | `python -m app.cmd.create_admin <email>` |

In the `add` layout, the seed is `node --env-file=.env src/selfauth/scripts/seed.ts`, and the
first administrator is `node --env-file=.env src/selfauth/scripts/create-admin.ts <email>`. The
account must be registered and verified first. [Migration rules](migration-rules.md) cover
reviewing a migration before it is applied.

## Express

[architecture](architecture.md#integrating-with-application-code) has the full example, and
[guides/api/server.md](guides/api/server.md) the API.

- **Wiring, `init`:** `src/app.ts` is already wired. Add your routes in `src/routes/`.
- **Wiring, `add`:** `const selfauth = await setupSelfAuth(app)` goes before the app's routes, and
  `app.use(selfauth.errorHandler)` after them.
- **Guards:**
  - `auth.requireAuth`;
  - `auth.requirePermission("orders.view")`;
  - `auth.authorizeResource("orders.view", (req) => ({ type: "order", id: req.params.id }))`;
  - `auth.protectedRoutes()` for a deny-by-default router.
- **Ownership:** `auth.policies.register("order", ownershipPolicy(load))`. For lists, filter in
  the query with `ownerFilter`.

## Fastify

The same core as Express. Its guards are async `preHandler` hooks: put them in a route's
`preHandler`, or use them as the guards of `protectedRoutes`. See the Fastify section of
[guides/api/server.md](guides/api/server.md#fastify).

## Next.js

Build every handler in `src/app/api/<name>/route.ts` with `withAuth` (from `src/lib/auth.ts`):

```ts
export const GET = withAuth((auth, db) =>
  auth.protect(auth.requirePermission("orders.view"), async (_req, call) => Response.json({ user: call.auth.user.email })),
);
export const OPTIONS = withAuth((auth) => auth.preflight);
```

- `auth.protect(guard, handler)` is for a protected route, and `auth.route(handler)` for a public
  one. A public route still gets the session, the CSRF check and the error envelope.
- A handler that no guard allows is refused.
- Route handlers can't see the connection's address, so set `http.trustProxy` to the number of
  proxies in front of the app.

See the Next.js section of [guides/api/server.md](guides/api/server.md#nextjs).

## Gin

`Register(r, a, db)` in `internal/routes/routes.go` mounts your routes.

- **`a`** is the `*ginauth.Auth`.
- **`db`** is your database: `db.SQL` on PostgreSQL, MySQL and SQLite, and `db.Mongo` on MongoDB.
  Both are `nil` on the in-memory store.

```go
api := r.Group("/api")
api.POST("/orders", a.RequirePermission("orders.create"), createOrder)

a.Policies().Register("order", auth.OwnershipPolicy(func(ctx context.Context, id string) (*auth.Resource, error) {
	// load the row from db.SQL; return nil, nil when it doesn't exist
	return &auth.Resource{Type: "order", ID: id, OwnerID: ownerID}, nil
}))
orderID := func(c *gin.Context) (string, string) { return "order", c.Param("id") }
api.GET("/orders/:id", a.AuthorizeResource("orders.view", orderID), getOrder)
```

- **Guards:** `a.RequireAuth()`, `a.RequirePermission("x.y")` and `a.AuthorizeResource(...)`.
  `a.ProtectedRoutes(group)` gives a group that refuses unguarded routes.
- **In a handler:** `a.Context(c)` gives the session (`UserID`, `User`).
- **For lists:** `auth.OwnerFilter(subject, "orders.view")` returns the owner to filter on, or
  `all` with the `_any` permission.
- **Missing config keys:** the server refuses to start when a key is missing from the config file
  (`authentication.password.rejectCommon is required`).
- **Generated routes:** `routes.go` starts with a plain `r.Group("/api")`, with a guard on each
  route. Switch to `a.ProtectedRoutes(group)` when you want unguarded routes refused.

## Flask

`register(app, auth, db)` in `app/routes.py` mounts your routes.

- **`db.sql`** is your database on PostgreSQL, MySQL and SQLite, and **`db.mongo`** on MongoDB.
  Both are `None` on the in-memory store.

```python
api = auth.protected(app, "/api")  # refuses a route without a guard

@api.post("/orders", auth.require_permission("orders.create"))
def create_order(): ...

def load(order_id: str) -> Resource | None:  # Resource, ownership_policy from .auth.authz
    row = db.sql.query_one("SELECT owner_id FROM orders WHERE id = ?", [order_id])
    return None if row is None else Resource("order", order_id, str(row[0]))

auth.policies.register("order", ownership_policy(load))
@api.get("/orders/<order_id>", auth.authorize_resource("orders.view", "order", "order_id"))
def one_order(order_id: str): ...
```

- **Guards:** `@auth.require_auth`, `auth.require_permission("x.y")` and
  `auth.authorize_resource(permission, resource_type, resource_id)`. `resource_id` names the URL
  parameter that holds the ID.
- **In a view:** `auth.context()` gives the session.
- **For lists:** `owner_filter(subject, "orders.view")` returns the owner to filter on, or `all`
  with the `_any` permission.
- **Missing config keys:** the server refuses to start when a key is missing from the config file.
