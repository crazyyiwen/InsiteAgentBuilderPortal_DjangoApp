# Prompt 1 — Backend setup, agent package import, relationships, models, APIs

You are Claude Code. I want to build an Agent Workflow Builder project.

## Tech stack

- Python Django
- PostgreSQL
- jQuery
- Bootstrap 5
- HTML/CSS/JavaScript
- No React
- No TypeScript
- No React Flow

## Existing project constraints

- Follow the current Django project organization shown in the screenshot.
- Current root project name: `insiteagentsbuildportal_djangoapp`
- Existing Django app: `agentBuilder`
- Existing Django project package: `core`
- Existing template: `templates/main.html`
- Existing module requirements folder: `moduleREQ/requirements.txt`
- Do not delete the existing structure.
- Extend it cleanly.

## Critical uploaded JSON relationship requirement

- `agent.json` contains the root/main agent workflow package.
- `sub_agents.json` contains child/sub-agent workflow packages.
- `agenticWorkflowId` is the unique key for every agent workflow package.
- Every agent workflow JSON has its own top-level `nodes` and `edges`.
- A parent node with `type == "workflow"` or UI label `"Sub Flow"` references a child agent by `node.config.agenticWorkflowId`.
- The referenced child agent should be resolved from `sub_agents.json` by `sub_agent.agenticWorkflowId == parent_node.config.agenticWorkflowId`.
- If a referenced child `agenticWorkflowId` is missing from `sub_agents.json`, the system must not fail silently. Store it as unresolved and show a validation warning.

## Observed relationship examples

Root agent:

- `agenticWorkflowId`: `935e5116-b512-4434-82b9-bba32de3d3f8`
- `name`: `intelligent-buying-orchestrator`
- `displayName`: `Intelligent Buying Orchestrator`

Known child workflow references from root agent workflow nodes:

- `catalogue_assistant` -> `04d070d9-32f7-4399-b588-88db4d6565f4` -> `catalogue-assistant`
- `exec_supplier_recommendation` -> `26e4be91-6ac5-4b8c-ae9c-ec346c51f3e4` -> `supplier-recommendation-assistant`
- `fasttrack_poc` -> `c42a2e9c-741b-4536-b758-a948aa374098` -> `fast-track-questionnaire-assistant`
- `invoke_buying_channel` -> `22e8152d-ec9d-4bc4-9451-ed24d382c434` -> `buying-channel-assistant`
- `gifts_and_hospitality` -> `5247ddfb-dcfa-4927-a3c8-a10db982b96d` -> `gifts-hospitality-onboarding-buying`
- `onboarding_payee` -> `fabcb880-dfd7-4519-bca9-d437a55a9036` -> `other-payee-onboarding-assitant`
- `quick_pay` -> `7e406737-bded-4021-857b-e7e949915048` -> `quick-pay-assistant`
- `exec_category_specific` -> `a2c39851-bcd9-43c8-82ef-f6108c7c7817` -> `v3-category-specific-questionnaire`
- `exec_category_agnostic` -> `025421e9-551a-4034-aea5-7ebce5fc9d50` -> `v3-category-agnostic-questionnaire`

Important: the referenced ID `025421e9-551a-4034-aea5-7ebce5fc9d50` may be missing from the uploaded `sub_agents.json`. Validate and report it as unresolved if not found.

## Goal

Build a browser-based visual workflow builder similar to the screenshots. The app should allow users to:

- Import `agent.json` and `sub_agents.json` together.
- View the root agent and its child agents.
- Open any agent workflow by `agenticWorkflowId`.
- Visually create/edit nodes and edges.
- Configure nodes from a dynamic right-side properties panel.
- Save/export final workflow JSON.
- Export either one agent or a full package with root agent + sub_agents.
- Preserve the original JSON shape as much as possible.

## Final JSON compatibility

The app must preserve and round-trip these top-level agent fields:

- `agenticWorkflowId`, `bpc`, `name`, `displayName`, `description`
- `isDisabled`, `isAvailableForMigration`, `editAs`, `enableForAutoInvoke`, `includeThoughts`, `invocationType`
- `publishChannels`, `security`, `skills`, `variables`, `interface`, `nodes`, `edges`
- `originalBpc`, `originalEnvironment`, `freezeRelease`, `overwriteOnNextRelease`
- `fromModuleVersion`, `lastModifiedVersion`, `rebasedFromVersion`
- `createdBy`, `createdOn`, `updatedBy`, `updatedOn`
- `environment`, `appId`, `moduleId`, `version`

Each workflow node should preserve:

- `id`, `type`, `name`, `description`, `position`, `positionAbsolute`
- `deletable`, `selected`, `dragging`, `data`, `properties`, `config`, `variableUpdates`
- `width`, `height`, `style`

Each workflow edge should preserve:

- `id`, `source`, `target`, `sourceHandle`, `targetHandle`, `type`, `data`, `style`, `selected`

## Backend requirements

### 1. Update dependencies

Update `moduleREQ/requirements.txt` with:

- Django
- psycopg2-binary
- python-dotenv
- django-widget-tweaks if needed
- pytest
- pytest-django

### 2. Configure PostgreSQL

Use environment variables in `.env`:

- `DB_NAME`
- `DB_USER`
- `DB_PASSWORD`
- `DB_HOST`
- `DB_PORT`
- `DJANGO_SECRET_KEY`
- `DJANGO_DEBUG`

Update `core/settings.py`:

- Use PostgreSQL from env.
- Keep static files configured.
- Configure templates directory.
- Add `agentBuilder` to `INSTALLED_APPS`.

### 3. Create or update Django models in `agentBuilder/models.py`

Create `AgentWorkflow` model:

- `id`: UUID primary key
- `agentic_workflow_id`: UUID unique, indexed
- `bpc`: CharField blank
- `name`: CharField
- `display_name`: CharField blank
- `description`: TextField blank
- `edit_as`: CharField blank
- `invocation_type`: CharField blank
- `is_disabled`: BooleanField default false
- `is_available_for_migration`: BooleanField default false
- `enable_for_auto_invoke`: BooleanField default false
- `include_thoughts`: BooleanField default false
- `app_id`: CharField blank
- `module_id`: CharField blank
- `environment`: CharField blank
- `version_label`: CharField blank
- `is_root`: BooleanField default false
- `parent_package_id`: UUID nullable, indexed

Important first-class workflow canvas fields:

- `nodes`: JSONField default list
  - Store the current editable canvas nodes from `raw_json["nodes"]`.
  - Use this field for canvas rendering, node editing, node validation, and save operations.
- `edges`: JSONField default list
  - Store the current editable canvas edges from `raw_json["edges"]`.
  - Use this field for canvas rendering, edge editing, edge validation, and save operations.

Other top-level agent JSON fields:

- `variables`: JSONField default dict
- `interface`: JSONField default dict
- `skills`: JSONField default list
- `publish_channels`: JSONField default list
- `security`: JSONField default dict

Full JSON preservation:

- `raw_json`: JSONField default dict
  - Preserve the full original/current agent JSON for round-trip export.
  - Unknown fields from the imported JSON must not be lost.
  - On import, `raw_json` stores the full JSON object.
  - On save/export, update:
    - `raw_json["nodes"] = nodes`
    - `raw_json["edges"] = edges`
    - `raw_json["variables"] = variables`
    - `raw_json["interface"] = interface`
    - `raw_json["skills"] = skills`
    - `raw_json["publishChannels"] = publish_channels`
    - `raw_json["security"] = security`

Timestamps:

- `created_at`
- `updated_at`

Expected Django model structure:

```python
import uuid
from django.db import models


class AgentWorkflow(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    agentic_workflow_id = models.UUIDField(unique=True, db_index=True)

    bpc = models.CharField(max_length=100, blank=True)
    name = models.CharField(max_length=255)
    display_name = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    edit_as = models.CharField(max_length=100, blank=True)
    invocation_type = models.CharField(max_length=100, blank=True)

    is_disabled = models.BooleanField(default=False)
    is_available_for_migration = models.BooleanField(default=False)
    enable_for_auto_invoke = models.BooleanField(default=False)
    include_thoughts = models.BooleanField(default=False)

    app_id = models.CharField(max_length=255, blank=True)
    module_id = models.CharField(max_length=255, blank=True)
    environment = models.CharField(max_length=100, blank=True)
    version_label = models.CharField(max_length=100, blank=True)

    is_root = models.BooleanField(default=False)
    parent_package_id = models.UUIDField(null=True, blank=True, db_index=True)

    nodes = models.JSONField(default=list, blank=True)
    edges = models.JSONField(default=list, blank=True)

    variables = models.JSONField(default=dict, blank=True)
    interface = models.JSONField(default=dict, blank=True)
    skills = models.JSONField(default=list, blank=True)
    publish_channels = models.JSONField(default=list, blank=True)
    security = models.JSONField(default=dict, blank=True)

    raw_json = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
```

Create `AgentRelationship` model:

- `id`: UUID primary key
- `parent_agent`: ForeignKey AgentWorkflow related_name=`child_relationships`
- `child_agent`: ForeignKey AgentWorkflow null=True blank=True related_name=`parent_relationships`
- `parent_agentic_workflow_id`: UUID
- `child_agentic_workflow_id`: UUID
- `source_node_id`: CharField
- `source_node_name`: CharField blank
- `source_node_type`: CharField default `"workflow"`
- `relationship_type`: CharField default `"sub_flow"`
- `config_inputs`: JSONField default dict
- `agent_info`: JSONField default dict
- `app_info`: JSONField default dict
- `module_info`: JSONField default dict
- `is_resolved`: BooleanField default false
- `validation_message`: TextField blank
- `created_at`
- `updated_at`

Create `WorkflowSnapshot` model:

- `id`: UUID primary key
- `agent_workflow`: ForeignKey AgentWorkflow
- `snapshot_json`: JSONField
- `comment`: TextField blank
- `created_at`

Create `NodeTypeDefinition` model:

- `id`: UUID primary key
- `type`: CharField unique
- `label`: CharField
- `icon`: CharField
- `color`: CharField
- `description`: TextField
- `default_name_prefix`: CharField
- `default_config`: JSONField
- `handles`: JSONField
- `form_schema`: JSONField
- `output_schema`: JSONField
- `validation_schema`: JSONField
- `sort_order`: IntegerField
- `is_active`: BooleanField

Create `ToolDefinition` model:

- `id`: UUID primary key
- `name`: CharField
- `title`: CharField blank
- `description`: TextField blank
- `tool_type`: function / handoff / ui_view / mcp
- `schema`: JSONField
- `default_config`: JSONField
- `is_active`: BooleanField
- `created_at`
- `updated_at`

### 4. Create services

Create:

- `agentBuilder/services/node_registry.py`
- `agentBuilder/services/agent_importer.py`
- `agentBuilder/services/agent_exporter.py`
- `agentBuilder/services/relationship_resolver.py`
- `agentBuilder/services/workflow_validator.py`

`agent_importer.py` must:

- Accept root agent JSON.
- Accept optional sub_agents JSON array.
- Store every agent by `agenticWorkflowId`.
- Mark root agent `is_root=True`.
- Preserve `raw_json` exactly.
- Extract and save `nodes`, `edges`, `variables`, `interface`, `skills`, `publish_channels`, and `security` from `raw_json`.
- Extract relationships from `root_agent.nodes` where `node.type == "workflow"`.
- For each workflow node, read `node.config.agenticWorkflowId`, create `AgentRelationship`, link `child_agent` if found, and mark unresolved if missing.
- Also support importing a single agent without sub_agents.

`relationship_resolver.py` must:

- Build a relationship map by root/child `agenticWorkflowId`.
- Resolve relationships using `AgentWorkflow.agentic_workflow_id`.
- Detect missing child workflows.
- Detect duplicate `agenticWorkflowId`.
- Detect child agents not referenced by root.

`agent_exporter.py` must:

- Export a single agent as the original JSON shape.
- Before export, rebuild `raw_json` from first-class fields.
- Export a package:

```json
{
  "agent": "<root raw_json/current json>",
  "sub_agents": ["<child agent json list>"],
  "relationshipMap": []
}
```

- Preserve current edited nodes/edges.

### 5. Create default node registry

`agentBuilder/services/node_registry.py` should define node types:

- `start`
- `llm`
- `agent`
- `external_agent`
- `script`
- `http_request`
- `guardrail`
- `rule`
- `workflow`, displayed as `"Sub Flow"`
- `variable`, displayed as `"Variable Update"`
- `output`
- `approval`
- `human_input`
- `tool`
- `note`

Every node type definition must include:

- `type`
- `label`
- `icon`
- `color`
- `defaultNamePrefix`
- `defaultData`
- `defaultConfig`
- `handles`
- `formSections`
- `outputSchema`
- `validationRules`

The frontend must be generated from this registry. Do not hard-code node forms in HTML.

### 6. Create seed command

Create:

```text
agentBuilder/management/commands/seed_node_registry.py
```

This command should populate `NodeTypeDefinition` from the default registry.

### 7. Create API endpoints

Agent package APIs:

- `GET /api/agents/`: list imported AgentWorkflow rows, including `agenticWorkflowId`, name, displayName, isRoot, nodeCount, edgeCount.
- `GET /api/agents/<uuid:agentic_workflow_id>/`: return full current agent JSON with nodes and edges from first-class fields.
- `GET /api/agents/<uuid:agentic_workflow_id>/relationships/`: return parent/child relationship map.
- `POST /api/agents/import-package/`: import root agent JSON and optional sub_agents JSON; save nodes and edges into first-class fields; resolve relationships.
- `GET /api/agents/<uuid:agentic_workflow_id>/export/`: export one agent JSON.
- `GET /api/agents/<uuid:agentic_workflow_id>/export-package/`: export root agent + resolved sub_agents.
- `PUT /api/agents/<uuid:agentic_workflow_id>/`: save edited workflow JSON back to AgentWorkflow, updating nodes, edges, variables, interface, skills, publish_channels, security, and raw_json.
- `POST /api/agents/<uuid:agentic_workflow_id>/snapshot/`: save snapshot.

Builder APIs:

- `GET /api/node-types/`: return active node type registry ordered by `sort_order`.
- `GET /api/tools/`: return active tools.
- `POST /api/workflows/validate/`: validate an agent workflow JSON and relationship integrity.
- `POST /api/workflows/run-mock/`: mock runtime execution. Do not call real LLMs or external tools yet.

### 8. Create URLs

- `core/urls.py` should include `agentBuilder.urls`.
- `agentBuilder/urls.py` should map page and APIs.

### 9. Create main page view

In `agentBuilder/views.py`:

- `index(request)` renders `templates/main.html`.

### 10. Admin

Register:

- `AgentWorkflow`
- `AgentRelationship`
- `WorkflowSnapshot`
- `NodeTypeDefinition`
- `ToolDefinition`

In `AgentWorkflow` admin list display, include:

- `agentic_workflow_id`
- `name`
- `display_name`
- `is_root`
- node count
- edge count
- `updated_at`

### 11. Migrations

Generate migrations and ensure the app can run.

## Acceptance criteria

- Django starts successfully.
- `/` opens `main.html`.
- `/api/node-types/` returns registry JSON.
- `/api/agents/import-package/` can import `agent.json` + `sub_agents.json`.
- Imported agents save their top-level nodes and edges into `AgentWorkflow.nodes` and `AgentWorkflow.edges`.
- The importer links workflow nodes to child agents by `agenticWorkflowId`.
- Missing child `agenticWorkflowId` references are stored and returned as warnings.
- `/api/agents/<agenticWorkflowId>/relationships/` returns the relationship map.
- `/api/agents/<agenticWorkflowId>/` returns current agent JSON with nodes and edges.
- `PUT /api/agents/<agenticWorkflowId>/` updates nodes and edges.
- Export package returns root agent + sub_agents with current nodes and edges.
- `seed_node_registry` command works.
- PostgreSQL configuration is ready.
