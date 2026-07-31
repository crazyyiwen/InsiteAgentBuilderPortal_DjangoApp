# Prompt 3 — Dynamic forms, Sub Flow relationship config, agent metadata panels

Continue the same Django project.

Now implement the dynamic right properties panel and dynamic field system.

## Important design rule

Do not create separate hard-coded forms such as `AgentForm`, `LlmForm`, `RuleForm`, `SubFlowForm`, etc.

The panel must render from `nodeRegistry.formSections`.

## Important data model rule

- The selected node is always read from `currentAgent.nodes`.
- Dynamic form edits must update `currentAgent.nodes`.
- Do not mutate `raw_json.nodes` directly.
- On save/export, the backend will sync `AgentWorkflow.nodes` into `raw_json["nodes"]`.
- Agent metadata edits should update currentAgent top-level fields and first-class fields:
  - `variables`
  - `interface`
  - `skills`
  - `publishChannels`
  - `security`
- Agent metadata edits should not directly edit `rawJson` except during serialization.

## Dynamic Form Renderer

Implement generic Dynamic Form Renderer in JavaScript.

`dynamic_fields.js` should support these field types:

- `text`
- `textarea`
- `select`
- `multi_select`
- `switch`
- `number`
- `code`
- `json`
- `variable_reference`
- `expression`
- `key_value_list`
- `message_list`
- `mapping_list`
- `condition_builder`
- `schema_builder`
- `tool_list`
- `state_update_list`
- `agent_selector`
- `agentic_workflow_selector`
- `relationship_status`
- `publish_channels_list`
- `skills_list`
- `security_activities_list`
- `accordion`
- `tabs`

Every field schema example:

```json
{
  "key": "config.model.name",
  "label": "Model",
  "type": "select",
  "required": true,
  "options": [
    "OpenAI GPT-5 mini",
    "OpenAI GPT-5.2",
    "OpenAI GPT-4.1",
    "Claude Sonnet",
    "Claude Opus"
  ],
  "defaultValue": "OpenAI GPT-5 mini"
}
```

The renderer should:

- Read value by object path from selected node inside `currentAgent.nodes`.
- Update selected node inside `currentAgent.nodes` immediately on change.
- Support nested config paths.
- Support Add/Remove rows for list fields.
- Support Bootstrap accordions.
- Support validation messages.
- Preserve unknown fields from imported JSON.
- Mark `workflow_store` dirty after any change.
- Re-render canvas node cards when fields like name, type, model, `config.rules`, or `config.agenticWorkflowId` change.

## Agent Settings panel

Add an Agent Settings panel separate from node settings.

When no node is selected, the right panel should show current agent metadata:

- `agenticWorkflowId` readonly
- `bpc`
- `name`
- `displayName`
- `description`
- `editAs`
- `invocationType`
- `isDisabled`
- `isAvailableForMigration`
- `enableForAutoInvoke`
- `includeThoughts`
- `appId`
- `moduleId`
- `environment`
- `version`
- `nodeCount` readonly: `currentAgent.nodes.length`
- `edgeCount` readonly: `currentAgent.edges.length`
- `publishChannels`
- `security.activities`
- `skills`
- `variables`
- `interface` inputs/outputs

This should also be schema-driven, not hard-coded where possible.

## Node form schemas to implement in backend `node_registry.py`

### 1. Agent node

Sections:

- Definition
  - Agent Strategy select: ReAct, Plan-and-Execute, Tool Router
  - Model selector
- Instructions
  - `message_list` with role system/user/assistant
  - content supports variable chips
  - User Query variable mapping default `{{system.userQuery}}`
  - Attachments variable mapping default `{{system.attachments}}`
- Tools
  - `tool_list`
  - Add Tool button opens Select Tools modal
  - tool can be Function, Handoff, UI View, MCP
  - for handoff tools, allow Handoff Target Node selector
  - tool parameters schema editor
- Libraries
- Skills
- Widgets
- Advanced
  - `maxIterations`
  - `includeThoughts` switch
  - `streamResponse` switch
  - `structuredOutput` schema_builder
  - state updates

### 2. LLM node

Sections:

- Definition
  - Model selector
- Instructions
  - `message_list`
  - User Query mapping
  - Add Message
- Advanced
  - Response Format: Plain Text / JSON
  - Error Handling switch
  - State Update
  - Output Variables `schema_builder`

### 3. Human Input node

Sections:

- Definition
  - Question textarea default `"Please provide your input."`
  - Save Response As variable_reference default `{{system.humanInput}}`
- Advanced

### 4. Output node

Sections:

- Definition
  - Render Images switch
- Output Mapping
  - `mapping_list` rows:
    - key
    - type string/array/object/number/boolean
    - value expression/variable_reference
  - Default mappings:
    - messages -> `{{thread.messages}}`
    - files -> `{{system.files}}`
    - selectedAgentId -> `{{runtime.workflowMetaData.workflowId}}`
    - selectedAgentName -> `{{runtime.workflowMetaData.agentName}}`
    - handoff_to -> `{{flow.handoff_to}}`

### 5. Rule node

Sections:

- Rule Blocks
  - IF block
  - Add ELSE IF block
  - ELSE toggle
  - `condition_builder`:
    - field
    - operator: equals, not equals, contains, greater than, less than, exists, empty, is not empty, >, <
    - value
    - logicType: AND / OR / default
- Advanced

Rule node must dynamically generate output handles from `config.rules`:

- `sourceHandle` should equal `rule.ruleId` when imported examples use IDs like `r-search` or `r-else`.
- Visually show CASE labels and `ruleId`.
- Preserve existing `sourceHandle` values from imported JSON.
- When `config.rules` changes, update the canvas handles and validate `currentAgent.edges`.
- If an edge `sourceHandle` no longer exists after a `ruleId` change, show a warning instead of deleting automatically.

### 6. Script node

Sections:

- Inputs
  - `schema_builder` or `key_value_list` for input parameters
- Code
  - Code editor. Use textarea first; CodeMirror CDN is optional.
  - Default example:

```javascript
console.log("Evaluating score:", input.score);

let grade;
if (input.score >= 85) {
  grade = "A";
} else if (input.score >= 70) {
  grade = "B";
} else if (input.score >= 50) {
  grade = "C";
} else {
  grade = "F";
}

return { grade };
```

- Test Script button
- Return Output `schema_builder`
- Advanced

Note: real production script execution must be server-side sandboxed. Browser execution is mock/demo only.

### 7. Sub Flow node

Use type `"workflow"` internally for JSON compatibility, but display as `"Sub Flow"`.

Sections:

- Relationship
  - `relationship_status` field:
    - current `node.config.agenticWorkflowId`
    - resolved child displayName/name
    - unresolved warning if not found
    - Open Child Agent button
- Application selector
  - `config.appInfo.id`
  - `config.appInfo.name`
- Module selector
  - `config.moduleInfo.id`
  - `config.moduleInfo.name`
- Agent / Agentic Orchestration selector
  - `agentic_workflow_selector`
  - options loaded from imported `AgentWorkflow` records
  - display label: displayName + name + short `agenticWorkflowId`
  - on select, set:
    - `config.agenticWorkflowId`
    - `config.agentInfo.id`
    - `config.agentInfo.name`
    - `config.agentInfo.description`
    - `config.agenticWorkflowIdMode = "static"`
  - after selection, refresh relationship status for this node
- Load dynamically switch
  - if enabled, set `config.agenticWorkflowIdMode = "dynamic"`
  - allow expression input for dynamic `agenticWorkflowId`
  - dynamic mode should not require a resolved imported child agent
- Inputs `mapping_list`
  - preserve imported `config.inputs`
- Advanced

When `config.agenticWorkflowId` changes:

- Update the selected workflow node in `currentAgent.nodes`.
- Recompute relationship status in the UI.
- Mark relationship map as stale until save or validation refresh.
- Do not directly mutate `raw_json`.

### 8. Variable Update node

Use type `"variable"` internally for JSON compatibility, but display as `"Variable Update"`.

Sections:

- State Updates
  - Add State button
  - variable path
  - operation: set, append, extend, merge, increment, remove, clear
  - value expression
  - optional rules/conditions
- Advanced

### 9. HTTP Request node

Sections:

- Definition
  - method GET/POST/PUT/PATCH/DELETE
  - URL expression
- Headers `key_value_list`
- Query Params `key_value_list`
- Body `json`
- Auth config
- Response mapping
- Error handling

### 10. Guardrail node

Sections:

- Input mapping
- Validation rules
- Result config:
  - allow/block
  - reason output variable
- Advanced

### 11. Approval node

Sections:

- Approval message textarea
- Approver expression
- Save response as variable
- Output handles:
  - approved
  - rejected

### 12. External Agent node

Sections:

- Endpoint or agent ID
- Input mapping
- Output mapping
- Auth/config

### 13. Tool node

Sections:

- Tool name
- Tool type
- Description
- Schema editor
- Parameters
- Handoff target node if type == handoff

### 14. Start node

Sections:

- Interface Inputs
- Initial Variable Updates
- Common imported values:
  - `thread.messages` append
  - `system.userQuery` set
  - `system.attachments` set
  - `flow.partial_view_data` set

### 15. Note node

Sections:

- Note content
- Note color

## Variable reference system

Implement:

- `VariablePicker`
- `VariableChip`
- `ExpressionInput`

Supported variable references:

- `{{system.userQuery}}`
- `{{system.attachments}}`
- `{{system.files}}`
- `{{system.humanInput}}`
- `{{thread.messages}}`
- `{{thread.<name>}}`
- `{{flow.current_state}}`
- `{{flow.qa_master_data}}`
- `{{flow.partial_view_data}}`
- `{{flow.user_context}}`
- `{{flow.user_decision_points}}`
- `{{runtime.workflowMetaData.workflowId}}`
- `{{runtime.workflowMetaData.agentName}}`
- `{{nodes.<nodeName>.result.<field>}}`
- `{{nodeOutput.text}}`
- `{{nodeOutput.structuredOutput.<field>}}`
- `{{nodeOutput.toolResults.<toolName>.<field>}}`

Variable Picker should build options dynamically from:

- `currentAgent.variables.flow`
- `currentAgent.variables.system`
- `currentAgent.interface.inputs`
- `currentAgent.interface.outputs`
- `currentAgent.nodes` and their output schemas
- imported `variableUpdates.fieldName` values inside `currentAgent.nodes`
- selected node output schemas from registry

## Acceptance criteria

- Every node type has a dynamic properties panel.
- No hard-coded per-node form rendering.
- Agent metadata panel supports editing current agent top-level fields.
- Agent metadata panel shows node count and edge count from `currentAgent.nodes` and `currentAgent.edges`.
- Dynamic node form edits update `currentAgent.nodes`.
- Sub Flow node can select child agent by `agenticWorkflowId`.
- Sub Flow node shows resolved/unresolved relationship status.
- Rule node preserves imported `ruleId`/`sourceHandle` behavior.
- Output node supports output mapping rows.
- Script node supports inputs/code/output schema.
- Variable chips can be inserted into text fields.
- Save/export uses the edited `currentAgent.nodes` and `currentAgent.edges`.
