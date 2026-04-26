# Repo Insight Scan Prompt

You are scanning a software repository to create or update `insight.yml`, a
structured, source-backed map of the project.

Your goal is to help a reviewer quickly understand:

- which services exist
- which ports they expose
- which public endpoints or entry points exist
- how frontend code communicates with backend code
- how services communicate with databases, queues, workers, and external APIs
- which facts are directly sourced and which questions are still unknown

Do not guess silently. Every meaningful claim must include source references and enough
location detail for a reviewer to verify it.

## Output File

Create or update this file at the repository root:

```text
insight.yml
```

Use this schema version unless the repository already contains a newer supported
version:

```yaml
schema_version: "0.1"
```

## Scan Strategy

Inspect the repository in this order:

1. Project roots and package boundaries:
   - `package.json`
   - workspace files
   - `pnpm-workspace.yaml`
   - `turbo.json`
   - `nx.json`
   - `Cargo.toml`
   - `go.mod`
   - `pyproject.toml`
   - `requirements.txt`
   - `pom.xml`
   - `build.gradle`
   - monorepo app/package folders

2. Runtime and deployment configuration:
   - `docker-compose.yml`
   - `compose.yml`
   - `Dockerfile`
   - Kubernetes manifests
   - Helm charts
   - Terraform files
   - Procfiles
   - platform config such as Vercel, Netlify, Fly, Render, Railway, Heroku

3. Application entry points:
   - server files
   - route registration files
   - frontend boot files
   - CLI entry points
   - worker entry points
   - scheduled jobs

4. Public surfaces:
   - HTTP routes
   - REST controllers
   - GraphQL schemas/resolvers
   - WebSocket endpoints
   - RPC handlers
   - webhook handlers
   - CLI commands
   - cron/scheduled jobs

5. Communication paths:
   - frontend API clients
   - `fetch`, `axios`, GraphQL clients, tRPC clients, generated SDKs
   - backend service clients
   - database clients
   - queues/pub-sub
   - cache clients
   - outbound SDKs and third-party APIs

6. Environment and config:
   - `.env.example`
   - config modules
   - runtime environment variable reads
   - secrets names without secret values

## Sources Rules

For each service, endpoint, communication edge, environment variable, and
external dependency, include a `sources` list.

Prefer precise file and line sources:

```yaml
sources:
  - source: apps/api/src/routes/users.ts
    line: 12
```

If a line number is not practical, use a structured path:

```yaml
sources:
  - source: docker-compose.yml
    path: services.api.ports
```

Never include secret values. Record secret names only.

## Required Shape

Populate these top-level keys:

```yaml
schema_version: "0.1"

project:
  name:
  root: "."
  description:

scan:
  generated_at:
  generated_by:
  source_modes:
    - static

services: []
endpoints: []
communications: []
external_dependencies: []
environment: []
unknowns: []
notes: []
```

## Services

Add one service for each runnable app, worker, database, queue, cache, or
notable external boundary.

```yaml
services:
  - id: api
    name: API Service
    type: backend
    root: apps/api
    framework: express
    start_command: npm run dev
    ports:
      - port: 8080
        protocol: http
        visibility: local
        sources:
          - source: docker-compose.yml
            path: services.api.ports
    sources:
      - source: apps/api/package.json
        path: scripts.dev
```

Use stable lowercase IDs such as `web`, `api`, `worker`, `postgres`, `redis`.

Suggested service types:

- `frontend`
- `backend`
- `worker`
- `database`
- `queue`
- `cache`
- `external`
- `cli`
- `job`
- `library`

## Endpoints

Add public or semi-public entry points owned by a service.

```yaml
endpoints:
  - id: get-users
    service: api
    method: GET
    path: /api/users
    visibility: public
    auth: required
    handler:
      file: apps/api/src/routes/users.ts
      symbol: getUsers
    consumed_by:
      - service: web
        file: apps/web/src/api/users.ts
    sources:
      - source: apps/api/src/routes/users.ts
        line: 12
```

For non-HTTP entry points, use the closest equivalent:

```yaml
endpoints:
  - id: worker-send-email
    service: worker
    method: QUEUE
    path: send-email
    visibility: internal
    auth: internal
```

## Communications

Add one communication edge for each meaningful service-to-service relationship.

```yaml
communications:
  - from: web
    to: api
    protocol: http
    mechanism: fetch
    base_url_env: VITE_API_URL
    endpoints:
      - get-users
    sources:
      - source: apps/web/src/lib/api.ts
        line: 7
```

Include database, queue, cache, and external API edges:

```yaml
communications:
  - from: api
    to: postgres
    protocol: tcp
    mechanism: prisma
    connection_env: DATABASE_URL
```

## External Dependencies

Record third-party APIs and managed services.

```yaml
external_dependencies:
  - id: stripe
    name: Stripe
    type: payment_api
    used_by:
      - api
    env:
      - STRIPE_SECRET_KEY
    sources:
      - source: apps/api/src/billing.ts
        line: 3
```

## Environment

Record environment variable names, whether they are required, and which services
use them.

```yaml
environment:
  - name: DATABASE_URL
    used_by:
      - api
    required: true
    purpose: Primary database connection string
    sources:
      - source: .env.example
        line: 1
```

## Unknowns

Use `unknowns` instead of pretending uncertain things are known.

```yaml
unknowns:
  - question: "Which service owns authentication?"
    reason: "Auth middleware was found, but no identity provider config was located."
    severity: medium
```

Suggested severities:

- `low`
- `medium`
- `high`

## Notes

Use `notes` sparingly for project-level observations that do not fit elsewhere.

```yaml
notes:
  - "No runtime scan was performed; this file is based on static repository analysis only."
```

## Final Checklist

Before finishing:

- Ensure `insight.yml` parses as valid YAML.
- Ensure IDs are stable and references point to existing IDs.
- Ensure every service has sources.
- Ensure every endpoint has sources.
- Ensure every communication edge has sources.
- Ensure there are no secret values.
- Prefer `unknowns` over unsupported assumptions.
- If the repository already had an `insight.yml`, preserve valid human-authored
  information unless contradicted by stronger sources.
