# Prompt 2 — UI layout with agent/sub-agent navigation

Continue the same Django project.

Now implement the main workflow builder UI in `templates/main.html` and static files.

## Tech stack

Use:

- Bootstrap 5
- Bootstrap Icons
- jQuery
- jQuery UI for drag/drop
- Plain JavaScript/jQuery modules
- Custom SVG layer for edges/connections
- No React
- No TypeScript

## Files to create

Create static files:

```text
agentBuilder/static/agentBuilder/css/workflow_builder.css

agentBuilder/static/agentBuilder/js/workflow_api.js
agentBuilder/static/agentBuilder/js/workflow_store.js
agentBuilder/static/agentBuilder/js/node_registry_client.js
agentBuilder/static/agentBuilder/js/agent_relationships.js
agentBuilder/static/agentBuilder/js/canvas.js
agentBuilder/static/agentBuilder/js/properties_panel.js
agentBuilder/static/agentBuilder/js/dynamic_fields.js
agentBuilder/static/agentBuilder/js/variable_picker.js
agentBuilder/static/agentBuilder/js/validation.js
agentBuilder/static/agentBuilder/js/runtime_mock.js
agentBuilder/static/agentBuilder/js/main.js
```

## Important data model rule

- The backend `AgentWorkflow` model stores nodes and edges as first-class fields:
  - `AgentWorkflow.nodes`
  - `AgentWorkflow.edges`
- The frontend canvas must read from and write to `currentAgent.nodes` and `currentAgent.edges`.
- Do not use `raw_json.nodes` or `raw_json.edges` as the live editing source.
- `raw_json` is only the full JSON preservation/export container.
- On save/export, the backend will sync:
  - `raw_json["nodes"] = nodes`
  - `raw_json["edges"] = edges`
  - `raw_json["variables"] = variables`
  - `raw_json["interface"] = interface`
  - `raw_json["skills"] = skills`
  - `raw_json["publishChannels"] = publish_channels`
  - `raw_json["security"] = security`

## UI goal

The app should look like the uploaded screenshots and support parent-agent/sub-agent navigation.

## Main screen layout

### 1. Header

- Left:
  - Current agent displayName, e.g. `"Intelligent Buying Orchestrator"`
  - Subtitle: `"Orchestration Editor"`
  - Show current `agenticWorkflowId` as small muted text or copyable badge.
  - Show node count and edge count from `currentAgent.nodes.length` and `currentAgent.edges.length`.
- Breadcrumb:
  - `Root Agent > Current Sub Agent` if user opened a sub-agent.
- Yellow read-only/editing banner:
  - `"This module is published (read-only). Create a draft to enable editing."`
  - Button: `"Enable Editing"`
- Right toolbar:
  - View JSON
  - Relationship Map
  - Validate
  - Run Mock
  - Save
  - Import Package
  - Export Agent
  - Export Package

### 2. Left sidebar

The left side should have two vertical areas.

#### A. Agent Explorer

- Shows imported root agent and child agents.
- Root agent should be highlighted.
- Child agents should be listed under root using relationships resolved by `agenticWorkflowId`.
- Each agent item shows:
  - `displayName`
  - `name`
  - shortened `agenticWorkflowId`
  - node count
  - edge count
  - badge: Root / Sub Agent / Missing / Unreferenced
- Clicking an agent loads that agent's `AgentWorkflow.nodes` and `AgentWorkflow.edges` onto the canvas.
- If a parent workflow node references a missing child `agenticWorkflowId`, show it under `"Missing References"`.

#### B. Node Palette

- Tabs: Nodes / Tools
- Search input
- Node list generated from `/api/node-types/`
- Required labels:
  - LLM
  - Agent
  - External Agent
  - Script
  - HTTP Request
  - Guardrail
  - Rule
  - Sub Flow
  - Variable Update
  - Output
  - Approval
  - Human Input
- Items are draggable onto the canvas.
- Do not hard-code node list in HTML; render from registry response.

### 3. Center canvas

- Full available space.
- Light dotted grid background.
- SVG edge layer behind nodes.
- Nodes are rendered from `currentAgent.nodes`.
- Edges are rendered from `currentAgent.edges`.
- Nodes are draggable.
- Node position updates:
  - `currentAgent.nodes[index].position`
  - `currentAgent.nodes[index].positionAbsolute`
- Creating/deleting connections updates `currentAgent.edges`.
- Zoom controls bottom left.
- Minimap bottom right.
- Node card style:
  - white rounded card
  - colored square icon
  - uppercase node name
  - small type subtitle
  - optional model/tag/status pill
  - selected node has blue border
- For workflow/Sub Flow nodes:
  - show child agent displayName if `config.agenticWorkflowId` resolves
  - show unresolved red badge if no matching child agent exists
  - double-click opens the child agent canvas if resolved
- Add/delete node.
- Selecting node opens the right properties panel.

### 4. Right properties panel

- The right properties panel should not be fixed-position.
- It should be part of the main builder layout, aligned on the right side of the canvas.
- It should look like the wide drawer shown in the screenshots.
- It should be resizable horizontally from right to left:
  - User can drag the left edge of the panel to increase/decrease width.
  - Set a reasonable minimum width, for example `360px`.
  - Set a reasonable maximum width, for example `720px` or `50%` of the screen width.
  - Store the last selected width in `localStorage` if easy.
- It should be scrollable from top to bottom:
  - The panel header should remain visible if practical.
  - The form content area should scroll vertically.
  - Long forms such as Agent, Script, Rule, and Output nodes must remain usable.
- It opens when a node is selected.
- It closes or switches to the Agent Settings panel when no node is selected.

The panel shows:

- Icon
- Node name
- Description input
- Node type
- Node ID

If `node.type == "workflow"`, show relationship status:

- `agenticWorkflowId`
- child agent name/displayName
- resolved/unresolved badge
- button `"Open Child Agent"` if resolved

Then show:

- Dynamic sections generated from selected node `form_schema`
- Advanced section collapsed by default

Editing behavior:

- Editing a node in the panel must update `currentAgent.nodes`.
- Do not update `raw_json.nodes` directly.
- Mark the workflow as dirty after edits.
- Re-render the canvas node card after edits to fields such as name, description, model, rules, or workflow relationship.

### 5. Relationship Map modal

Create a Bootstrap modal that shows:

- Root agent
- Child agents grouped by workflow node
- For each relationship:
  - source node ID
  - source node name
  - child `agenticWorkflowId`
  - child displayName/name
  - resolved yes/no
- Missing references in red
- Unreferenced sub_agents in yellow
- Node count and edge count for each resolved agent

### 6. Import Package modal

Allow user to upload:

- `agent.json`
- `sub_agents.json`

Then call:

```text
POST /api/agents/import-package/
```

After import:

- Load root agent onto canvas.
- Populate Agent Explorer.
- Use response `nodes` and `edges` as `currentAgent.nodes` and `currentAgent.edges`.
- Show relationship summary toast/modal.
- Show warning if any workflow node `config.agenticWorkflowId` cannot be resolved.

### 7. Export

Buttons:

- Export Agent: downloads current agent JSON.
- Export Package: downloads package with root agent and sub_agents.
- Export should include current nodes and edges from `AgentWorkflow.nodes` and `AgentWorkflow.edges`.

### 8. Frontend store

`workflow_store.js` should hold:

- `currentAgent`
- `currentAgenticWorkflowId`
- `rootAgenticWorkflowId`
- `allAgentsById`
- `relationshipMap`
- `nodeRegistry`
- `selectedNodeId`
- `selectedEdgeId`
- `zoom`
- `isReadOnly`
- dirty flag

`currentAgent` shape should include:

```json
{
  "agenticWorkflowId": "",
  "name": "",
  "displayName": "",
  "description": "",
  "nodes": [],
  "edges": [],
  "variables": {},
  "interface": {},
  "skills": [],
  "publishChannels": [],
  "security": {},
  "rawJson": {}
}
```

Important:

- `currentAgent.nodes` is the live node array.
- `currentAgent.edges` is the live edge array.
- `rawJson` is not the live editing object.
- When serializing, merge `currentAgent.nodes` and `currentAgent.edges` into `rawJson`.

Implement methods:

- `loadAgentPackage(importResponse)`
- `loadAgent(agenticWorkflowId)`
- `getCurrentAgent()`
- `getRootAgent()`
- `getChildAgents(parentAgenticWorkflowId)`
- `getRelationshipForWorkflowNode(nodeId)`
- `initEmptyAgentWorkflow()`
- `addNode(type, x, y)`
  - add to `currentAgent.nodes`
- `updateNode(nodeId, patch)`
  - update `currentAgent.nodes`
- `deleteNode(nodeId)`
  - remove from `currentAgent.nodes`
  - also remove connected edges from `currentAgent.edges`
- `addEdge(sourceId, sourceHandle, targetId, targetHandle)`
  - add to `currentAgent.edges`
- `updateEdge(edgeId, patch)`
  - update `currentAgent.edges`
- `deleteEdge(edgeId)`
  - remove from `currentAgent.edges`
- `selectNode(nodeId)`
- `selectEdge(edgeId)`
- `getSelectedNode()`
- `getSelectedEdge()`
- `toCurrentAgentJson()`
  - merge nodes/edges and other edited top-level fields back into `rawJson`
- `toPackageJson()`
- `validateCurrentAgent()`
- `validatePackageRelationships()`

### 9. API client

`workflow_api.js`:

- `getNodeTypes()`
- `getTools()`
- `importAgentPackage(agentFile, subAgentsFile)`
- `listAgents()`
- `loadAgent(agenticWorkflowId)`
  - expects response with nodes and edges first-class
- `saveAgent(agenticWorkflowId, agentJson)`
  - sends current agent JSON containing current nodes and edges
- `getRelationships(agenticWorkflowId)`
- `exportAgent(agenticWorkflowId)`
- `exportPackage(rootAgenticWorkflowId)`
- `validateWorkflow(agentJson)`
- `runMockWorkflow(agenticWorkflowId, payload)`

## Acceptance criteria

- Opening `/` shows header/sidebar/canvas/right panel.
- User can import `agent.json` + `sub_agents.json`.
- Agent Explorer shows root and child agents.
- Agent Explorer shows node count and edge count.
- Clicking an agent loads its `AgentWorkflow.nodes` and `AgentWorkflow.edges` onto the canvas.
- Workflow/Sub Flow nodes display resolved child agent names.
- Missing child references are visible.
- User can drag a node from palette to canvas.
- Adding a node updates `currentAgent.nodes`.
- Connecting nodes updates `currentAgent.edges`.
- Selecting a node opens dynamic panel.
- Right properties panel is not fixed-position.
- Right properties panel is resizable from right to left.
- Right properties panel scrolls from top to bottom.
- Save button saves current agent JSON with current nodes and edges.
- Export Agent and Export Package use the latest nodes and edges.
