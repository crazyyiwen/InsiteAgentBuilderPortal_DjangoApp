# Prompt 5 — UI polish, relationship map, tests, README

Continue the same Django project.

Now polish the UI to match the uploaded screenshots and complete QA.

## Screenshot style references

Screenshots show:

- Dotted light canvas background
- Compact left sidebar with node icons
- White node cards with rounded corners
- Selected node blue outline
- Right properties panel with large width
- Bootstrap-like clean form controls
- Advanced section collapsed by default
- Variable chips displayed as blue pills
- Tool modal with two-column tool cards
- Rule node with CASE handles
- Script node with code editor layout
- Output node with mapping rows
- Human Input node with question and save-response-as field
- Sub Flow node with application/module/orchestration selectors
- Variable Update node with Add State row

## Additional relationship UI requirement

Because `agent.json` and `sub_agents.json` represent a parent/child agent package:

- The UI must clearly show the current `agenticWorkflowId`.
- The UI must clearly show current node count and edge count from `AgentWorkflow.nodes` and `AgentWorkflow.edges`.
- The left Agent Explorer must show root and sub-agents.
- Workflow/Sub Flow nodes must show resolved child agent name.
- Missing child agents must show red warning badges.
- Relationship Map modal must help users understand:

```text
parent agent -> source workflow node -> child agenticWorkflowId -> child agent
```

## Important data model polish requirement

- Anywhere the UI displays or edits canvas data, use `currentAgent.nodes` and `currentAgent.edges`.
- Anywhere the backend validates/runs/exports canvas data, use `AgentWorkflow.nodes` and `AgentWorkflow.edges`.
- `raw_json` is only for preserving unknown top-level fields and round-trip export.
- Before export, `raw_json` must be refreshed from `AgentWorkflow.nodes` and `AgentWorkflow.edges`.

## Polish tasks

### 1. CSS

Improve:

- header
- breadcrumb
- current agent badge
- node count / edge count badges
- yellow read-only banner
- toolbar buttons
- left Agent Explorer
- left node palette
- canvas grid
- node cards
- workflow/Sub Flow resolved/unresolved badges
- node handles
- SVG edges
- right properties panel
- right panel resize handle
- modals
- variable chips
- form sections
- minimap
- zoom controls

Right properties panel polish:

- The right properties panel must not be fixed-position.
- It must be part of the main layout on the right side of the canvas.
- It must be wide like the screenshot.
- It must be resizable from right to left by dragging its left edge.
- It must have min/max width constraints.
- It must be vertically scrollable from top to bottom.
- Long forms must remain usable.

### 2. Responsive behavior

- Main app should fit full browser height.
- Agent Explorer and Node Palette should scroll independently.
- Right panel scrolls independently from top to bottom.
- Canvas should resize when the right panel width changes.
- Canvas should not overflow page unexpectedly.
- Sidebar remains stable.

### 3. UX

- Add Bootstrap toasts:
  - Package imported successfully
  - Saved successfully
  - Export completed
  - Validation failed
  - Run completed
  - Missing sub-agent references found
- Add confirm before deleting node with connected edges.
- Auto-rename duplicate newly created node names inside `currentAgent.nodes`:
  - `llm_1`
  - `llm_2`
  - `agent_1`
  - `workflow_1`
- Add search filter in node palette.
- Add search filter in agent explorer.
- Add search filter in tool modal.
- Add collapse/expand all sections in right panel if easy.
- Double-click Workflow/Sub Flow node opens child agent if resolved.
- Show `"Unsaved changes"` indicator when `currentAgent.nodes` or `currentAgent.edges` changes.
- Save right panel width preference in localStorage if easy.

### 4. JSON preview

Add `"View JSON"` button with tabs:

- Current Agent JSON tab
  - Must show serialized current agent JSON with `currentAgent.nodes` and `currentAgent.edges` merged in.
- Current Agent Nodes tab
  - Pretty print `currentAgent.nodes` only.
- Current Agent Edges tab
  - Pretty print `currentAgent.edges` only.
- Package JSON tab
- Relationship Map tab
- Pretty print JSON
- Copy to clipboard

### 5. Read-only mode

If current agent is read-only:

- disable dragging
- disable editing
- disable Save
- disable edge creation/deletion
- disable right panel form inputs
- show Enable Editing button
- Enable Editing creates draft mode locally by setting `isReadOnly = false`

### 6. Compatibility cleanup

Ensure exported current agent JSON keeps:

- `agenticWorkflowId`
- `bpc`
- `name`
- `displayName`
- `description`
- `isDisabled`
- `isAvailableForMigration`
- `editAs`
- `enableForAutoInvoke`
- `includeThoughts`
- `invocationType`
- `publishChannels`
- `security`
- `skills`
- `variables`
- `interface`
- `nodes`
- `edges`
- `originalBpc`
- `originalEnvironment`
- `freezeRelease`
- `overwriteOnNextRelease`
- `fromModuleVersion`
- `lastModifiedVersion`
- `rebasedFromVersion`
- `createdBy`
- `createdOn`
- `updatedBy`
- `updatedOn`
- `environment`
- `appId`
- `moduleId`
- `version`

Ensure exported nodes keep:

- `id`
- `type`
- `name`
- `description`
- `position`
- `positionAbsolute`
- `data`
- `properties`
- `config`
- `variableUpdates`
- `width`
- `height`
- `style`
- `deletable`
- `selected`
- `dragging`

Ensure exported edges keep:

- `id`
- `source`
- `target`
- `sourceHandle`
- `targetHandle`
- `type`
- `data`
- `style`
- `selected`
- `deletable`

### 7. Tests

Add backend tests:

- node registry returns required node types.
- import package creates root `AgentWorkflow`.
- import package creates child `AgentWorkflow` rows from `sub_agents.json`.
- import package saves root nodes into `AgentWorkflow.nodes`.
- import package saves root edges into `AgentWorkflow.edges`.
- import package saves each child agent's nodes and edges into that child `AgentWorkflow`.
- relationship resolver links workflow node `config.agenticWorkflowId` to child agent.
- missing child `agenticWorkflowId` creates unresolved relationship warning.
- workflow validation detects bad edge source/target using `AgentWorkflow.edges` and `AgentWorkflow.nodes`.
- workflow validation detects duplicate node IDs in `AgentWorkflow.nodes`.
- package export returns agent + sub_agents.
- package export uses current `AgentWorkflow.nodes` and `AgentWorkflow.edges`, not stale raw_json nodes/edges.
- current agent save/load preserves raw_json keys.
- current agent save/load updates nodes and edges correctly.

Add frontend/manual QA checklist in README:

- Import `agent.json` + `sub_agents.json`.
- Confirm root agent opens.
- Confirm root node count and edge count display correctly.
- Confirm child agents appear.
- Confirm child agent node count and edge count display correctly.
- Confirm clicking child agent loads its canvas from that child agent's nodes and edges.
- Confirm workflow nodes show resolved child agent names.
- Confirm missing child agent shows red badge.
- Add a node and confirm `currentAgent.nodes` changes.
- Connect two nodes and confirm `currentAgent.edges` changes.
- Delete a node and confirm connected edges are removed.
- Open a node and confirm right properties panel opens.
- Resize the right properties panel from right to left.
- Confirm long right panel forms scroll from top to bottom.
- Edit a node and save.
- Export package and verify JSON shape.
- Confirm exported JSON contains latest nodes and edges.

### 8. README

Update `README.md` with:

- project purpose
- tech stack
- PostgreSQL setup
- `.env` example
- migration commands
- seed command
- runserver command
- how to import `agent.json` and `sub_agents.json`
- how relationships work:
  - `agenticWorkflowId` is the unique key
  - `node.type == "workflow"` references child by `config.agenticWorkflowId`
  - `sub_agents.json` provides child workflow packages
- how `AgentWorkflow` stores workflow data:
  - nodes and edges are first-class `JSONField` columns
  - `raw_json` preserves the full original JSON and unknown fields
  - import copies `raw_json["nodes"]` into `AgentWorkflow.nodes`
  - import copies `raw_json["edges"]` into `AgentWorkflow.edges`
  - save/export syncs `AgentWorkflow.nodes` and `AgentWorkflow.edges` back into `raw_json`
- how to open root/sub-agent canvases
- how to use the right properties panel:
  - opens when a node is selected
  - not fixed-position
  - resizable from right to left
  - vertically scrollable
- how to import/export JSON
- how to run mock runtime
- known limitations:
  - runtime is mock only
  - script execution is demo only
  - real LLM/tool execution not implemented yet
  - missing child-agent JSON must be imported before full recursive execution can work

## Acceptance criteria

- UI visually resembles screenshots.
- Agent Explorer shows root and sub-agents.
- Agent Explorer shows node count and edge count.
- Header shows current agent node count and edge count.
- Relationship Map modal works.
- Workflow/Sub Flow nodes resolve child agents by `agenticWorkflowId`.
- Missing references are visible and validated.
- Workflow builder is usable end-to-end.
- Right properties panel is not fixed-position.
- Right properties panel is resizable from right to left.
- Right properties panel scrolls from top to bottom.
- Import/save/export package works.
- Nodes and edges are stored as first-class `AgentWorkflow` fields.
- Export always includes latest nodes and edges.
- Node configuration is dynamic from registry.
- Adding a new node type should mainly require updating `node_registry.py`, not creating a new custom form.
- The app remains Django + jQuery + Bootstrap only.
- Do not switch this project to React.
