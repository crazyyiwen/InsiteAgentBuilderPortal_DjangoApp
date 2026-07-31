# InSite Agent Workflow Builder

A visual, browser-based orchestration editor for building and managing multi-agent AI workflows. Built with Django, PostgreSQL, jQuery, Bootstrap 5, and jQuery UI.

---

## Project Purpose

This application allows InSite teams to:

- Design multi-agent workflows as visual node-and-edge canvases.
- Configure each node (LLM, Agent, Rule, Sub Flow, Script, HTTP, Human Input, and more) through a dynamic schema-driven properties panel.
- Import and export agent packages (`agent.json` + `sub_agents.json`).
- Inspect parent-to-child agent relationships visually.
- Validate workflow structure before publishing.
- Run a client-side mock execution to trace the workflow logic without calling real LLMs or tools.

---

## Tech Stack

| Layer         | Technology                              |
|---------------|-----------------------------------------|
| Backend       | Django 6.x, Python 3.14                 |
| Database      | PostgreSQL (psycopg2-binary)            |
| ORM fields    | `JSONField` for nodes, edges, raw_json  |
| Frontend      | jQuery 3.7, Bootstrap 5, jQuery UI 1.13 |
| Icons         | Bootstrap Icons 1.11                    |
| Config        | python-dotenv (`.env` file)             |

---

## Database Configuration

### SQLite (temporary, no setup required)

Set `USE_SQLITE=true` in `.env` to use Django's built-in SQLite backend. The database file is created at `db.sqlite3` in the project root automatically on first migration. No PostgreSQL installation is required.

```env
USE_SQLITE=true
DJANGO_SECRET_KEY=replace-with-a-secure-secret-key
DJANGO_DEBUG=True
```

### Switching to PostgreSQL

When PostgreSQL is ready, set `USE_SQLITE=false` (or remove the line) and supply the connection details:

```env
USE_SQLITE=false
DB_NAME=agentbuilder_db
DB_USER=postgres
DB_PASSWORD=yourpassword
DB_HOST=localhost
DB_PORT=5432
DJANGO_SECRET_KEY=replace-with-a-secure-secret-key
DJANGO_DEBUG=True
```

Then create the database in PostgreSQL:

```sql
CREATE DATABASE agentbuilder_db;
CREATE USER postgres WITH PASSWORD 'yourpassword';
GRANT ALL PRIVILEGES ON DATABASE agentbuilder_db TO postgres;
```

Run migrations after switching to populate the PostgreSQL schema:

```bash
python manage.py migrate
```

---

## Installation

```bash
cd insiteagentsbuildportal_djangoapp
python -m venv venv
venv\Scripts\activate          # Windows
# source venv/bin/activate     # Mac/Linux
pip install -r requirements.txt
```

---

## Migration Commands

```bash
python manage.py makemigrations agentBuilder
python manage.py migrate
```

---

## Seed the Node Registry

Populate the `NodeTypeDefinition` table from the in-memory registry:

```bash
python manage.py seed_node_registry
```

This is optional — the application falls back to the in-memory registry when the DB table is empty.

---

## Run the Development Server

```bash
python manage.py runserver
```

Then open `http://127.0.0.1:8000/` in your browser.

---

## Importing `agent.json` and `sub_agents.json`

1. Click **Import** in the top toolbar.
2. Select your `agent.json` file (the root agent workflow JSON).
3. Optionally select a `sub_agents.json` file (an array of child agent workflow JSONs).
4. Click **Import**.

The import endpoint is `POST /api/agents/import-package/`.

On success, the root agent canvas loads automatically. Any unresolved child references are shown as warnings.

---

## How Relationships Work

### agenticWorkflowId

Every agent has a unique `agenticWorkflowId` (UUID). This is the primary key used to link parent and child agents.

### Sub Flow Nodes

A node with `type == "workflow"` represents a Sub Flow. Its `config.agenticWorkflowId` references the child agent. When the child is imported, the relationship is resolved automatically.

```json
{
  "type": "workflow",
  "config": {
    "agenticWorkflowId": "11111111-2222-3333-4444-555555555555"
  }
}
```

### sub_agents.json

The `sub_agents.json` file is an array of child agent JSONs. Each child must have its own `agenticWorkflowId`. The importer matches Sub Flow nodes to children by that ID and creates `AgentRelationship` records.

---

## How AgentWorkflow Stores Workflow Data

| Field          | Type       | Purpose                                      |
|----------------|------------|----------------------------------------------|
| `nodes`        | JSONField  | First-class list of canvas nodes             |
| `edges`        | JSONField  | First-class list of canvas edges             |
| `raw_json`     | JSONField  | Full original JSON — preserves unknown fields |
| `variables`    | JSONField  | Extracted agent variables                    |
| `interface`    | JSONField  | Agent interface definition                   |
| `skills`       | JSONField  | Agent skills list                            |

**Import flow:**
- `raw_json["nodes"]` is copied into `AgentWorkflow.nodes`
- `raw_json["edges"]` is copied into `AgentWorkflow.edges`

**Save flow (from the UI):**
- PUT `/api/agents/<id>/` writes the updated `nodes` and `edges` back to their first-class columns and syncs `raw_json`.

**Export flow:**
- `export_single()` builds the export dict starting from `raw_json`, then overwrites `nodes` and `edges` with the current first-class field values. This guarantees the export always reflects the latest canvas state, never stale `raw_json` data.

---

## Opening Root and Sub-Agent Canvases

- The **Agent Explorer** (left sidebar) lists all loaded agents with their node and edge counts.
- Click any agent row to load it onto the canvas.
- Double-click a **Sub Flow** node on the canvas to jump directly to its child agent (if resolved).
- The header breadcrumb shows the navigation path: `Root > Child`.

---

## Using the Right Properties Panel

- The panel opens on the right side of the canvas when you select a node.
- **Not fixed-position** — it is part of the flex layout and resizes the canvas as it grows or shrinks.
- **Resizable from right to left** — drag the left edge of the panel to resize. Width is saved in `localStorage`.
- **Vertically scrollable** — long forms scroll independently from the canvas.
- The **Collapse** button in the panel header collapses all accordion sections at once.
- When the agent is in read-only mode, all form inputs are dimmed and non-interactive.

---

## Import / Export JSON

| Action            | UI Button               | API Endpoint                                |
|-------------------|-------------------------|---------------------------------------------|
| Import package    | Import button (toolbar) | `POST /api/agents/import-package/`          |
| Export agent      | Export Agent icon       | `GET /api/agents/<id>/export/`              |
| Export package    | Export Package icon     | `GET /api/agents/<id>/export-package/`      |
| Export debug pkg  | Debug icon              | `GET /api/agents/<id>/export-debug/`        |
| View JSON         | `{}` icon               | (client-side, 5 tabs)                       |

The **JSON Viewer** (`{}` button) has five tabs:
- **Current Agent** — full serialized agent JSON with current nodes and edges
- **Nodes** — current `nodes` array only
- **Edges** — current `edges` array only
- **Package** — placeholder (use Export Package to download)
- **Rel Map** — current relationship map from the backend

---

## Workflow Validation

Click the **shield** icon in the toolbar. The validator checks:

- All edge source/target nodes exist in `nodes`
- No duplicate node IDs
- Rule nodes have at least one branch with a `ruleId`
- Rule node edges reference valid `ruleId` values via `sourceHandle`
- LLM / Agent nodes have a model configured
- Sub Flow nodes have a `config.agenticWorkflowId`
- Output nodes have at least one mapping
- Variable update entries have a path field

Results are grouped into: **Current Agent Errors**, **Current Agent Warnings**, **Package Relationship Warnings**, **Missing Sub Agents**, **Unreferenced Sub Agents**.

---

## Mock Runtime

Click the **play** icon in the toolbar. The client-side mock engine:

1. Prompts for a `system.userQuery` input.
2. Traverses the node graph starting from the `start` node.
3. Resolves `{{dot.path}}` variable tokens against the execution context.
4. Executes all 15 node types with mock responses (no real LLMs or tools are called).
5. Pauses at Human Input nodes and shows a modal for user input.
6. Shows a full execution trace with per-node status and output.

---

## Running Tests

```bash
python manage.py test --settings=core.test_settings agentBuilder
```

Tests use SQLite in-memory via `core/test_settings.py` and do not require a live PostgreSQL connection.
To run against your production PostgreSQL instance, omit `--settings=core.test_settings`. Covered cases:

1. Node registry contains all required node types
2. Import creates root `AgentWorkflow` row
3. Import creates child `AgentWorkflow` rows from `sub_agents.json`
4. Import saves root nodes into `AgentWorkflow.nodes`
5. Import saves root edges into `AgentWorkflow.edges`
6. Import saves each child agent's nodes and edges
7. Resolved relationship links workflow node to child agent
8. Missing child creates unresolved relationship with warning
9. Validator detects bad edge source/target
10. Validator detects duplicate node IDs
11. Valid workflow returns `valid=True`
12. Export package returns `agent` + `sub_agents`
13. Export uses current `AgentWorkflow.nodes`, not stale `raw_json` nodes
14. Save/load preserves extra `raw_json` keys (e.g. `originalBpc`, `freezeRelease`)

---

## Known Limitations

- **Runtime is mock only.** No real LLM or tool calls are made. All node executors return placeholder responses.
- **Script execution is demo only.** The script node does not actually execute code in the browser.
- **Missing child agents block full recursion.** If a Sub Flow node references a child that has not been imported, the mock runner returns a placeholder output for that branch.
- **No real authentication.** The app has no login layer. Deploy behind an authenticated gateway for production use.
- **Single-user canvas.** There is no real-time collaboration or locking.
