# Prompt 4 — Import/export package, relationship validation, edges, runtime mock

Continue the same Django project.

Now implement canvas edge connections, JSON import/export compatibility, relationship validation, and mock runtime.

## Important data model rule

- `AgentWorkflow.nodes` and `AgentWorkflow.edges` are first-class fields.
- Frontend `currentAgent.nodes` and `currentAgent.edges` are the live canvas state.
- Backend import must populate `AgentWorkflow.nodes` and `AgentWorkflow.edges` from `raw_json`.
- Backend save must update `AgentWorkflow.nodes` and `AgentWorkflow.edges` from the request.
- Backend export must rebuild `raw_json["nodes"]` and `raw_json["edges"]` from first-class fields before returning JSON.

## 1. Canvas edge connection behavior

Implement custom connector behavior:

- Each node has input handle(s) and output handle(s).
- Handles are rendered based on registry handles and dynamic node data.
- User can start dragging from an output handle and connect to an input handle.
- Create edge in `currentAgent.edges`:

```json
{
  "id": "reactflow__edge-source-target",
  "source": "sourceNodeId",
  "target": "targetNodeId",
  "sourceHandle": "out",
  "targetHandle": "in",
  "style": {
    "strokeWidth": 3
  },
  "data": {
    "sourceType": "agent",
    "targetType": "rule"
  }
}
```

- Use an SVG layer behind nodes to draw lines.
- Update line positions when nodes move.
- Selecting an edge allows delete.
- Deleting a node removes connected edges from `currentAgent.edges`.
- Rule branch handles should preserve imported `sourceHandle` values like:
  - `r-search`
  - `r-shop_more`
  - `r-else`
  - generated UUID-like rule IDs
- Handoff edges should support type `"handoff"`.
- All canvas edge operations must update `currentAgent.edges`, not `raw_json.edges` directly.

## 2. Import package

Implement import compatibility for:

- `agent.json`
- `sub_agents.json`
- `IBO.json`
- `supplier-recommendation.json`

Package import behavior:

- User uploads `agent.json` as the root agent.
- User optionally uploads `sub_agents.json` as an array.
- Store every agent by `agenticWorkflowId`.
- Root is marked `is_root=True`.
- Every sub-agent is stored as `is_root=False`.
- Preserve `raw_json` and metadata.
- Extract and store:
  - `AgentWorkflow.nodes = raw_json.get("nodes", [])`
  - `AgentWorkflow.edges = raw_json.get("edges", [])`
  - `AgentWorkflow.variables = raw_json.get("variables", {})`
  - `AgentWorkflow.interface = raw_json.get("interface", {})`
  - `AgentWorkflow.skills = raw_json.get("skills", [])`
  - `AgentWorkflow.publish_channels = raw_json.get("publishChannels", [])`
  - `AgentWorkflow.security = raw_json.get("security", {})`
- Build relationship map from root `AgentWorkflow.nodes` where `node.type == "workflow"`.
- Relationship key:

```text
parent_node.config.agenticWorkflowId == child_agent.agenticWorkflowId
```

- If a parent workflow node references a child not found in sub_agents:
  - create `AgentRelationship` with `child_agent = null`
  - `is_resolved = false`
  - `validation_message = "Missing sub-agent for agenticWorkflowId <id>"`
  - show warning in UI
- If `sub_agents.json` contains agents not referenced by root:
  - store them
  - show `"Unreferenced sub-agent"` warning, but do not block import

Single agent import behavior:

- If user imports only one JSON with nodes/edges but no top-level `agenticWorkflowId`, create a generated `agenticWorkflowId`.
- If JSON has no top-level metadata and only nodes/edges, wrap it into an `AgentWorkflow.raw_json`.
- Always populate `AgentWorkflow.nodes` and `AgentWorkflow.edges`.

## 3. Export

Implement three export modes.

### A. Export Current Agent

- Download current `AgentWorkflow` as JSON.
- Before export:
  - `raw_json["nodes"] = AgentWorkflow.nodes`
  - `raw_json["edges"] = AgentWorkflow.edges`
  - `raw_json["variables"] = AgentWorkflow.variables`
  - `raw_json["interface"] = AgentWorkflow.interface`
  - `raw_json["skills"] = AgentWorkflow.skills`
  - `raw_json["publishChannels"] = AgentWorkflow.publish_channels`
  - `raw_json["security"] = AgentWorkflow.security`

### B. Export Root Package

Return:

```json
{
  "agent": "<root agent json with current nodes and edges>",
  "sub_agents": ["<all resolved child agent jsons with current nodes and edges>"]
}
```

### C. Export Debug Package

Return:

```json
{
  "agent": "<root agent json with current nodes and edges>",
  "sub_agents": ["<all imported child agent jsons with current nodes and edges>"],
  "relationshipMap": [
    {
      "parentAgenticWorkflowId": "...",
      "sourceNodeId": "...",
      "sourceNodeName": "...",
      "childAgenticWorkflowId": "...",
      "childAgentName": "...",
      "resolved": true
    }
  ],
  "warnings": []
}
```

Do not export frontend-only temporary fields.

## 4. Validation

Implement frontend and backend validation.

Workflow validation rules:

- Agent must have `agenticWorkflowId`.
- `agenticWorkflowId` must be unique.
- Workflow must have at least one node in `AgentWorkflow.nodes`.
- Node IDs must be unique inside `AgentWorkflow.nodes`.
- Node names should be unique inside `AgentWorkflow.nodes`, or auto-renamed for newly created nodes.
- Every edge in `AgentWorkflow.edges` must have source and target nodes that exist in `AgentWorkflow.nodes`.
- Every edge `sourceHandle` on Rule node should match one `rule.ruleId` or allowed handle.
- Required config fields must be present according to node registry validation rules.
- Rule node must have at least one enabled IF/default rule.
- Output node should have at least one mapping.
- Agent/LLM nodes should have model configured.
- Handoff tool must have target node.
- Workflow/Sub Flow node must have:
  - `config.agenticWorkflowId` if static mode
  - OR dynamic expression if dynamic mode
- Variable update must have variable path and operation.
- No invalid JSON in json/code/schema fields.

Relationship validation rules:

- Every workflow/Sub Flow node in `AgentWorkflow.nodes` with static `config.agenticWorkflowId` should resolve to an imported `AgentWorkflow`, unless intentionally marked external.
- Missing child agent references are warnings, not fatal errors.
- Duplicate child agent IDs are errors.
- Unreferenced sub_agents are warnings.
- Circular references should be detected if future sub-agents reference other agents.
- A child agent should preserve its own variables/interface/nodes/edges.

Show validation warnings in a Bootstrap modal grouped by:

- Current Agent Errors
- Current Agent Warnings
- Package Relationship Warnings
- Missing Sub Agents
- Unreferenced Sub Agents

## 5. Save/load

Implement:

- Save button:
  - validate current agent first
  - PUT current agent JSON to backend
  - request must include current nodes and edges
  - backend updates `AgentWorkflow.nodes` and `AgentWorkflow.edges`
  - backend refreshes `raw_json` from first-class fields
  - refresh relationship map if workflow node `agenticWorkflowId` changed
  - show toast
- Load:
  - load root package if present in URL
  - otherwise show empty builder
  - load canvas from response `nodes` and `edges`
- Unsaved changes warning before page unload

## 6. Runtime mock

Implement mock run for current agent and package.

Runtime input:

```json
{
  "message": "user query",
  "attachments": [],
  "partialViewData": "",
  "parameters": {}
}
```

Runtime state:

- `system.userQuery`
- `system.attachments`
- flow variables from current agent `variables.flow`
- `thread.messages`
- `runtime.workflowMetaData.workflowId`
- `runtime.workflowMetaData.agentName`
- `nodes.<nodeName>.result`

Execution:

- Find start node from `currentAgent.nodes` if exists; otherwise first node.
- Traverse `currentAgent.edges` in order.
- For each node, call mock executor by type.
- Store outputs under `runtimeState.nodes[node.name].result`.
- Resolve variable references like `{{system.userQuery}}` and `{{nodes.llm_1.result.answer}}`.

Node executors:

- `start`:
  - initialize `system.userQuery` and attachments
  - apply `variableUpdates`
- `llm`:
  - return mocked text or mocked JSON based on response format
- `agent`:
  - return mocked assistant response
  - if tools configured, include fake `toolResults` object
  - apply `variableUpdates`
- `rule`:
  - evaluate conditions and choose matching `sourceHandle`
  - next node should be selected from `currentAgent.edges` where `source == rule node id` and `sourceHandle == matched ruleId`
- `script`:
  - demo only: optionally execute using Function constructor with input object
  - catch errors
- `human_input`:
  - pause and show Bootstrap modal
  - save response to configured variable
- `variable`:
  - apply `variableUpdates`
- `workflow` / Sub Flow:
  - if static `config.agenticWorkflowId` resolves:
    - recursively run the child `AgentWorkflow.nodes` and `AgentWorkflow.edges` mock
    - pass `config.inputs` as child runtime input
    - return child output as `nodeOutput`
  - if unresolved:
    - return mock warning result
- `http_request`:
  - do not call real external API yet
  - return mocked response
- `output`:
  - build final JSON using output mappings
  - show final output in Run Result modal

## 7. Tool selection modal

Implement Select Tools modal similar screenshot:

- Tabs:
  - System
  - Shared
  - MCP
  - Connectors
  - Quantum MCP
- Search input
- Tool cards
- Select checkbox
- Add tools button
- Tool types:
  - Function
  - Handoff
  - UI View
- After adding tools to Agent node, they appear in Agent Tools section.
- For Handoff tool, allow choosing Handoff Target Node from `currentAgent.nodes`.
- Tool config should be stored inside the selected node in `currentAgent.nodes`:
  - `node.config.tools`

## Acceptance criteria

- User can connect nodes visually.
- Edges are stored in `currentAgent.edges`.
- Edges are exported in JSON.
- Imported `agent.json` renders root canvas from `AgentWorkflow.nodes` and `AgentWorkflow.edges`.
- Imported `sub_agents.json` populates Agent Explorer.
- Workflow/Sub Flow nodes are linked to child agents by `agenticWorkflowId`.
- Missing sub-agent references are visible.
- Save/load works with first-class nodes and edges.
- Export Current Agent works with current nodes and edges.
- Export Root Package works with current nodes and edges for root and child agents.
- Run mock can enter a child agent and execute that child agent's nodes and edges when Sub Flow node is resolved.
- Validation catches node, edge, and relationship issues.
