<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/assets/brand/insight-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./public/assets/brand/insight-logo-light.png">
    <img src="./public/assets/brand/insight-logo-light.png" alt="Insight" width="180">
  </picture>
</p>

<h1 align="center">Insight</h1>

<p align="center">
  Visual project maps from structured YAML.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> |
  <a href="#screenshots">Screenshots</a> |
  <a href="#insight-configs">Insight configs</a> |
  <a href="#repo-scans">Repo scans</a>
</p>

## Overview

Insight renders a structured YAML config as a browsable project map. It is built for fast orientation in unfamiliar codebases:

- services, apps, workers, databases, caches, queues, and external APIs
- open ports and service frameworks
- public and internal endpoints
- frontend-to-backend communication
- backend-to-database, queue, cache, worker, and external API communication
- environment variables and runtime configuration
- source references for the files and lines behind each claim

## Screenshots

### Project Map

The project map shows services, communication paths, and details for the selected item.

<img src="./docs/screenshots/project-map.png" alt="Insight project map" width="100%">

### Public Surface

The public surface view is a searchable inventory of detected endpoints and entry points.

<img src="./docs/screenshots/public-surface.png" alt="Insight public surface view" width="100%">

### Environment

The environment view lists runtime variables, where they are used, whether they are required, and their sources.

<img src="./docs/screenshots/environment.png" alt="Insight environment view" width="100%">

## Quick Start

Run the app with Docker:

```bash
docker compose up --build
```

Open:

```text
http://localhost:4173
```

## Local Development

Install dependencies:

```bash
npm ci
```

Start the dev server:

```bash
npm run dev
```

Build the static app:

```bash
npm run build
```

## Insight Configs

Insight discovers YAML files from the `configs/` directory:

```text
configs/
`-- insight.example.yml
```

By default, project-specific config files in `configs/` are ignored by Git. The tracked example is `configs/insight.example.yml`. Add local `.yml` or `.yaml` files to the directory and they will appear in the app without editing a manifest.

The supported top-level shape is:

```yaml
schema_version: "0.1"

project:
  name: Example Project
  root: "."
  description: "Short project description."
  sources: []

scan:
  generated_at: "2026-04-26T00:00:00+02:00"
  generated_by: "prompts/repo-insight-scan.md"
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

### Primary Sections

| Section | Purpose |
| --- | --- |
| `project` | Project name, root, description, and project-level sources. |
| `scan` | Metadata about when and how the config was generated. |
| `services` | Runnable apps, workers, data stores, queues, caches, external boundaries, CLIs, jobs, and libraries. |
| `endpoints` | Public, internal, HTTP, queue, CLI, webhook, or other entry points. |
| `communications` | Directed relationships between services, databases, queues, caches, workers, and external APIs. |
| `external_dependencies` | Third-party APIs and managed services used by the project. |
| `environment` | Environment variable names, usage, required status, purpose, and sources. |
| `unknowns` | Questions or gaps the scan could not resolve safely. |
| `notes` | Short project-level observations. |

## Repo Scans

Use the scan prompt when creating an Insight config from another repository:

```text
prompts/repo-insight-scan.md
```

Example:

```text
Use prompts/repo-insight-scan.md to scan ../my-project and create configs/my-project.yml.
```

Copy or mount the generated YAML file into `configs/`.

## Project Structure

```text
.
|-- Dockerfile
|-- LICENSE
|-- README.md
|-- configs/
|   `-- insight.example.yml
|-- docker-compose.yml
|-- docs/
|   `-- screenshots/
|       |-- environment.png
|       |-- project-map.png
|       `-- public-surface.png
|-- index.html
|-- package-lock.json
|-- package.json
|-- prompts/
|   `-- repo-insight-scan.md
|-- public/
|   `-- assets/
|       `-- brand/
|           |-- insight-logo-dark.png
|           `-- insight-logo-light.png
|-- src/
|   |-- data.js
|   |-- model.js
|   |-- styles/
|   |   `-- tailwind.css
|   |-- utils.js
|   `-- vue/
|       |-- InsightApp.vue
|       `-- main.js
`-- vite.config.js
```

## Status

Insight is an early prototype. It supports multiple config files, browser-side YAML parsing, light and dark mode, a project map, public surface inventory, environment inventory, and source display.

Next useful work:

- graph layout and routing for larger projects
- endpoint grouping and filtering
- source navigation
- schema validation and readable config errors
- import/export flows

## License

Insight is licensed under the Apache License 2.0. See [LICENSE](./LICENSE).
