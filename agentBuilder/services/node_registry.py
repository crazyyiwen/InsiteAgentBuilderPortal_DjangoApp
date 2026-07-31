# Default node type registry.
# The frontend derives its node palette and property forms entirely from this registry.
# Do not hard-code node forms in HTML templates.
# Field keys use dot-paths (e.g. "config.model") relative to the node object root.

_MODELS = [
    {"value": "claude-opus-4-8",  "label": "claude-opus-4-8"},
    {"value": "claude-sonnet-4-6","label": "claude-sonnet-4-6"},
    {"value": "claude-haiku-4-5", "label": "claude-haiku-4-5"},
]

_STATE_OPS = [
    {"value": "set",       "label": "Set"},
    {"value": "append",    "label": "Append"},
    {"value": "extend",    "label": "Extend"},
    {"value": "merge",     "label": "Merge"},
    {"value": "increment", "label": "Increment"},
    {"value": "remove",    "label": "Remove"},
    {"value": "clear",     "label": "Clear"},
]

_MAPPING_TYPES = [
    {"value": "string",  "label": "String"},
    {"value": "number",  "label": "Number"},
    {"value": "boolean", "label": "Boolean"},
    {"value": "array",   "label": "Array"},
    {"value": "object",  "label": "Object"},
    {"value": "variable","label": "Variable Ref"},
]

_SCHEMA_TYPES = [
    {"value": "string",  "label": "string"},
    {"value": "number",  "label": "number"},
    {"value": "integer", "label": "integer"},
    {"value": "boolean", "label": "boolean"},
    {"value": "array",   "label": "array"},
    {"value": "object",  "label": "object"},
]

# Shared "Variable Updates" section — added to every executing node so users
# can update workflow variables as part of that node's completion.
_VAR_UPDATES = {
    "title": "Variable Updates",
    "fields": [
        {
            "key": "config.variableUpdates",
            "label": "Updates",
            "type": "state_update_list",
            "description": "Update workflow variables when this node completes.",
        }
    ],
}

# Shared "Output Structure" section — lets users define named output fields
# and map them from the node's response (LLM output, HTTP body, script return, etc.).
# Downstream nodes reference fields as {{nodes.NODE_NAME.output.FIELD_NAME}}.
_OUTPUT_STRUCT = {
    "title": "Output Structure",
    "fields": [
        {
            "key": "config.outputStructure",
            "label": "Fields",
            "type": "key_value_list",
            "addLabel": "Add Field",
            "placeholderKey": "fieldName",
            "placeholderVal": "Value or {{path}}",
            "showType": True,
            "description": "Map named output fields from this node's response. Reference downstream as {{nodes.NODE_NAME.output.FIELD_NAME}}.",
        }
    ],
}

# Shared "Output Structure" accordion — added to every executing node so users
# can declare named output fields accessible from downstream nodes.
# Reference path from another node: {{nodes.NODE_NAME.outputs.FIELD_NAME}}
_OUTPUT_SCHEMA = {
    "type": "accordion",
    "label": "Output Structure",
    "defaultOpen": False,
    "fields": [
        {
            "key": "config.outputSchema",
            "label": "Output Fields",
            "type": "schema_builder",
            "description": "Declare named fields this node exposes. Reference them downstream as {{nodes.NODE_NAME.outputs.FIELD_NAME}}.",
        }
    ],
}

NODE_REGISTRY = {
    "start": {
        "type": "start",
        "label": "Start",
        "icon": "bi-play-circle-fill",
        "color": "#22c55e",
        "description": "Entry point of the workflow.",
        "defaultNamePrefix": "Start",
        "defaultData": {"label": "Start"},
        "defaultConfig": {"interfaceInputs": [], "variableUpdates": []},
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Interface Inputs",
                    "fields": [
                        {
                            "key": "config.interfaceInputs",
                            "label": "Interface Inputs",
                            "type": "schema_builder",
                            "description": "Variables passed in when this workflow is invoked.",
                        }
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
            ]
        },
        "outputSchema": {},
        "validationRules": [],
        "sortOrder": 1,
    },

    "llm": {
        "type": "llm",
        "label": "LLM",
        "icon": "bi-cpu-fill",
        "color": "#3b82f6",
        "description": "Calls a large language model with a prompt.",
        "defaultNamePrefix": "LLM",
        "defaultData": {"label": "LLM"},
        "defaultConfig": {
            "model": "claude-sonnet-4-6",
            "messages": [],
            "tools": [],
            "responseFormat": "text",
            "temperature": 0.7,
            "maxTokens": 1024,
            "errorHandling": False,
            "stateUpdates": [],
            "outputSchema": [],
            "variableUpdates": [],
        },
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Definition",
                    "fields": [
                        {
                            "key": "config.model",
                            "label": "Model",
                            "type": "select",
                            "required": True,
                            "options": _MODELS,
                            "defaultValue": "claude-sonnet-4-6",
                        }
                    ],
                },
                {
                    "title": "Instructions",
                    "fields": [
                        {
                            "key": "config.messages",
                            "label": "Messages",
                            "type": "message_list",
                        },
                    ],
                },
                {
                    "title": "Tools",
                    "fields": [
                        {
                            "key": "config.tools",
                            "label": "Tools",
                            "type": "tool_list",
                        }
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
                {
                    "type": "accordion",
                    "label": "Advanced",
                    "defaultOpen": False,
                    "fields": [
                        {
                            "key": "config.responseFormat",
                            "label": "Response Format",
                            "type": "select",
                            "options": [
                                {"value": "text", "label": "Plain Text"},
                                {"value": "json", "label": "JSON Object"},
                            ],
                            "defaultValue": "text",
                        },
                        {
                            "key": "config.temperature",
                            "label": "Temperature",
                            "type": "number",
                            "min": 0, "max": 2, "step": 0.1,
                            "defaultValue": 0.7,
                        },
                        {
                            "key": "config.maxTokens",
                            "label": "Max Tokens",
                            "type": "number",
                            "defaultValue": 1024,
                        },
                        {
                            "key": "config.errorHandling",
                            "label": "Enable Error Handling",
                            "type": "switch",
                            "defaultValue": False,
                        },
                    ],
                },
            ]
        },
        "outputSchema": {"type": "object", "properties": {"text": {"type": "string"}}},
        "validationRules": ["required_name"],
        "sortOrder": 2,
    },

    "agent": {
        "type": "agent",
        "label": "Agent",
        "icon": "bi-robot",
        "color": "#6366f1",
        "description": "Invokes an agentic loop with tools and a model.",
        "defaultNamePrefix": "Agent",
        "defaultData": {"label": "Agent"},
        "defaultConfig": {
            "model": "claude-sonnet-4-6",
            "strategy": "react",
            "systemPrompt": "",
            "tools": [],
            "maxIterations": 10,
            "includeThoughts": False,
            "stateUpdates": [],
            "outputSchema": [],
            "handoffTarget": [],
            "variableUpdates": [],
        },
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Definition",
                    "fields": [
                        {
                            "key": "config.model",
                            "label": "Model",
                            "type": "select",
                            "required": True,
                            "options": _MODELS,
                            "defaultValue": "claude-sonnet-4-6",
                        },
                        {
                            "key": "config.strategy",
                            "label": "Agent Strategy",
                            "type": "select",
                            "options": [
                                {"value": "react",     "label": "ReAct"},
                                {"value": "plan_exec", "label": "Plan + Execute"},
                                {"value": "custom",    "label": "Custom"},
                            ],
                            "defaultValue": "react",
                        },
                    ],
                },
                {
                    "title": "Instructions",
                    "fields": [
                        {
                            "key": "config.systemPrompt",
                            "label": "System Prompt",
                            "type": "markdown",
                        },
                    ],
                },
                {
                    "title": "Tools",
                    "fields": [
                        {
                            "key": "config.tools",
                            "label": "Tools",
                            "type": "tool_list",
                        }
                    ],
                },
                {
                    "title": "Handoff",
                    "fields": [
                        {
                            "key": "config.handoffTarget",
                            "label": "Handoff Targets",
                            "type": "node_multiselect",
                            "description": "When this agent completes, hand off execution to each selected node.",
                        },
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
                {
                    "type": "accordion",
                    "label": "Advanced",
                    "defaultOpen": False,
                    "fields": [
                        {
                            "key": "config.maxIterations",
                            "label": "Max Iterations",
                            "type": "number",
                            "defaultValue": 10,
                        },
                        {
                            "key": "config.includeThoughts",
                            "label": "Include Thoughts",
                            "type": "switch",
                            "defaultValue": False,
                        },
                    ],
                },
            ]
        },
        "outputSchema": {"type": "object"},
        "validationRules": ["required_name"],
        "sortOrder": 3,
    },

    "external_agent": {
        "type": "external_agent",
        "label": "External Agent",
        "icon": "bi-box-arrow-up-right",
        "color": "#a855f7",
        "description": "Calls an agent hosted externally via HTTP.",
        "defaultNamePrefix": "ExtAgent",
        "defaultData": {"label": "External Agent"},
        "defaultConfig": {
            "endpoint": "",
            "authType": "none",
            "apiKey": "",
            "inputMapping": [],
            "outputSchema": [],
            "timeoutSeconds": 30,
            "retries": 0,
            "stateUpdates": [],
            "variableUpdates": [],
        },
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Connection",
                    "fields": [
                        {
                            "key": "config.endpoint",
                            "label": "Endpoint URL",
                            "type": "expression",
                            "required": True,
                            "description": "Full URL of the external agent endpoint.",
                        },
                        {
                            "key": "config.authType",
                            "label": "Auth Type",
                            "type": "select",
                            "options": [
                                {"value": "none",   "label": "None"},
                                {"value": "bearer", "label": "Bearer Token"},
                                {"value": "apikey", "label": "API Key Header"},
                                {"value": "basic",  "label": "Basic Auth"},
                            ],
                            "defaultValue": "none",
                        },
                        {
                            "key": "config.apiKey",
                            "label": "API Key / Token",
                            "type": "expression",
                            "description": "Supports variable references, e.g. {{secrets.myKey}}",
                        },
                    ],
                },
                {
                    "title": "Input Mapping",
                    "fields": [
                        {
                            "key": "config.inputMapping",
                            "label": "Input Fields",
                            "type": "mapping_list",
                        }
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
                {
                    "type": "accordion",
                    "label": "Advanced",
                    "defaultOpen": False,
                    "fields": [
                        {
                            "key": "config.timeoutSeconds",
                            "label": "Timeout (seconds)",
                            "type": "number",
                            "defaultValue": 30,
                        },
                        {
                            "key": "config.retries",
                            "label": "Retries",
                            "type": "number",
                            "defaultValue": 0,
                        },
                    ],
                },
            ]
        },
        "outputSchema": {"type": "object"},
        "validationRules": ["required_name"],
        "sortOrder": 4,
    },

    "script": {
        "type": "script",
        "label": "Script",
        "icon": "bi-file-code-fill",
        "color": "#eab308",
        "description": "Runs a custom JavaScript or Python snippet.",
        "defaultNamePrefix": "Script",
        "defaultData": {"label": "Script"},
        "defaultConfig": {
            "language": "javascript",
            "code": (
                "/**\n"
                " * Example Script\n"
                " *\n"
                " * Inputs are available on the `input` object.\n"
                " * Example: `input.score` (from Input Variables section).\n"
                " *\n"
                " * Return an object that matches the Output schema.\n"
                " * - In this node, you can read it as `nodeOutput.result`.\n"
                " * - In other nodes, use: `nodes.<nodeName>.result.<field>`\n"
                " */\n"
                "\n"
                "return {};\n"
            ),
            "inputs": [],
            "outputSchema": [],
            "variableUpdates": [],
        },
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Input Variables",
                    "fields": [
                        {
                            "key": "config.inputs",
                            "label": "Input Mapping",
                            "type": "mapping_list",
                            "description": "Mapped variables are accessible in the code as input.key — e.g. input.queryResponse.",
                        }
                    ],
                },
                {
                    "title": "Script",
                    "fields": [
                        {
                            "key": "config.language",
                            "label": "Language",
                            "type": "select",
                            "required": True,
                            "options": [
                                {"value": "javascript",  "label": "JavaScript"},
                                {"value": "python",      "label": "Python"},
                                {"value": "typescript",  "label": "TypeScript"},
                            ],
                            "defaultValue": "javascript",
                        },
                        {
                            "key": "config.code",
                            "label": "Code",
                            "type": "code",
                            "required": True,
                            "rows": 10,
                        },
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
            ]
        },
        "outputSchema": {"type": "object"},
        "validationRules": ["required_name", "required_code"],
        "sortOrder": 5,
    },

    "http_request": {
        "type": "http_request",
        "label": "HTTP Request",
        "icon": "bi-cloud-arrow-up-fill",
        "color": "#06b6d4",
        "description": "Makes an outbound HTTP request.",
        "defaultNamePrefix": "HTTP",
        "defaultData": {"label": "HTTP Request"},
        "defaultConfig": {
            "method": "GET",
            "url": "",
            "headers": [],
            "body": "",
            "outputSchema": [],
            "timeoutSeconds": 30,
            "stateUpdates": [],
            "variableUpdates": [],
        },
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Request",
                    "fields": [
                        {
                            "key": "config.method",
                            "label": "Method",
                            "type": "select",
                            "required": True,
                            "options": [
                                {"value": "GET",    "label": "GET"},
                                {"value": "POST",   "label": "POST"},
                                {"value": "PUT",    "label": "PUT"},
                                {"value": "PATCH",  "label": "PATCH"},
                                {"value": "DELETE", "label": "DELETE"},
                            ],
                            "defaultValue": "GET",
                        },
                        {
                            "key": "config.url",
                            "label": "URL",
                            "type": "expression",
                            "required": True,
                            "description": "Supports variable references in the URL.",
                        },
                    ],
                },
                {
                    "title": "Headers",
                    "fields": [
                        {
                            "key": "config.headers",
                            "label": "Request Headers",
                            "type": "key_value_list",
                        }
                    ],
                },
                {
                    "title": "Body",
                    "fields": [
                        {
                            "key": "config.body",
                            "label": "Request Body",
                            "type": "expression",
                            "rows": 4,
                            "description": "Supports variable references.",
                        }
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
                {
                    "type": "accordion",
                    "label": "Advanced",
                    "defaultOpen": False,
                    "fields": [
                        {
                            "key": "config.timeoutSeconds",
                            "label": "Timeout (seconds)",
                            "type": "number",
                            "defaultValue": 30,
                        },
                    ],
                },
            ]
        },
        "outputSchema": {
            "type": "object",
            "properties": {"status": {"type": "integer"}, "body": {"type": "string"}},
        },
        "validationRules": ["required_name", "required_url"],
        "sortOrder": 6,
    },

    "guardrail": {
        "type": "guardrail",
        "label": "Guardrail",
        "icon": "bi-shield-fill-check",
        "color": "#ef4444",
        "description": "Enforces safety or policy constraints on the flow.",
        "defaultNamePrefix": "Guardrail",
        "defaultData": {"label": "Guardrail"},
        "defaultConfig": {
            "inputMapping": [],
            "policy": "",
            "action": "block",
            "outputSchema": [],
            "stateUpdates": [],
            "variableUpdates": [],
        },
        "handles": {
            "sources": [
                {"id": "pass", "position": "bottom", "label": "Pass"},
                {"id": "fail", "position": "right",  "label": "Fail"},
            ],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Input Mapping",
                    "fields": [
                        {
                            "key": "config.inputMapping",
                            "label": "Input Mapping",
                            "type": "mapping_list",
                        }
                    ],
                },
                {
                    "title": "Policy",
                    "fields": [
                        {
                            "key": "config.policy",
                            "label": "Policy / Rules",
                            "type": "textarea",
                            "required": True,
                            "rows": 4,
                        },
                        {
                            "key": "config.action",
                            "label": "On Fail",
                            "type": "select",
                            "required": True,
                            "options": [
                                {"value": "block",    "label": "Block"},
                                {"value": "warn",     "label": "Warn"},
                                {"value": "redirect", "label": "Redirect"},
                            ],
                            "defaultValue": "block",
                        },
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
            ]
        },
        "outputSchema": {"type": "object", "properties": {"passed": {"type": "boolean"}}},
        "validationRules": ["required_name"],
        "sortOrder": 7,
    },

    "rule": {
        "type": "rule",
        "label": "Rule",
        "icon": "bi-funnel-fill",
        "color": "#f97316",
        "description": "Evaluates conditional branches; each rule generates a canvas handle.",
        "defaultNamePrefix": "Rule",
        "defaultData": {"label": "Rule"},
        "defaultConfig": {
            "rules": [
                {
                    "ruleId": "r_default",
                    "label": "True",
                    "conditions": [],
                    "conditionLogic": "AND",
                },
                {
                    "ruleId": "r_else",
                    "label": "Else",
                    "isDefault": True,
                    "conditions": [],
                    "conditionLogic": "AND",
                },
            ],
            "outputSchema": [],
        },
        "handles": {
            "sources": [
                {"id": "r_default", "position": "bottom", "label": "True"},
                {"id": "r_else",    "position": "bottom", "label": "Else"},
            ],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Rule Branches",
                    "fields": [
                        {
                            "key": "config.rules",
                            "label": "Rules",
                            "type": "condition_builder",
                            "description": "Each rule creates a named output handle on the canvas node.",
                        }
                    ],
                },
            ]
        },
        "outputSchema": {"type": "object", "properties": {"matchedRule": {"type": "string"}}},
        "validationRules": ["required_name"],
        "sortOrder": 8,
    },

    "workflow": {
        "type": "workflow",
        "label": "Sub Flow",
        "icon": "bi-diagram-3-fill",
        "color": "#14b8a6",
        "description": "Executes a child agent workflow as a sub-flow.",
        "defaultNamePrefix": "SubFlow",
        "defaultData": {"label": "Sub Flow"},
        "defaultConfig": {
            "agenticWorkflowId": "",
            "inputs": [],
            "outputSchema": [],
            "stateUpdates": [],
            "variableUpdates": [],
        },
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Sub Flow Reference",
                    "fields": [
                        {
                            "key": "config.agenticWorkflowId",
                            "label": "Child Workflow",
                            "type": "agentic_workflow_selector",
                            "required": True,
                            "description": "Select a loaded agent to reference as a sub-flow.",
                        },
                        {
                            "key": "config.agenticWorkflowId",
                            "label": "Relationship Status",
                            "type": "relationship_status",
                        },
                    ],
                },
                {
                    "title": "Input Mapping",
                    "fields": [
                        {
                            "key": "config.inputs",
                            "label": "Inputs",
                            "type": "mapping_list",
                        }
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
            ]
        },
        "outputSchema": {"type": "object"},
        "validationRules": ["required_name", "required_agentic_workflow_id"],
        "sortOrder": 9,
    },

    "variable": {
        "type": "variable",
        "label": "Variable Update",
        "icon": "bi-sliders",
        "color": "#84cc16",
        "description": "Reads or writes workflow variables.",
        "defaultNamePrefix": "VarUpdate",
        "defaultData": {"label": "Variable Update"},
        "defaultConfig": {"updates": [], "outputSchema": []},
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Variable Updates",
                    "fields": [
                        {
                            "key": "config.updates",
                            "label": "Updates",
                            "type": "state_update_list",
                        }
                    ],
                },
            ]
        },
        "outputSchema": {},
        "validationRules": ["required_name"],
        "sortOrder": 10,
    },

    "output": {
        "type": "output",
        "label": "Output",
        "icon": "bi-box-arrow-right",
        "color": "#10b981",
        "description": "Terminal output node — ends the workflow and returns a result.",
        "defaultNamePrefix": "Output",
        "defaultData": {"label": "Output"},
        "defaultConfig": {
            "variableUpdates": [],
        },
        "handles": {
            "sources": [],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                _VAR_UPDATES,
            ]
        },
        "outputSchema": {},
        "validationRules": ["required_name"],
        "sortOrder": 11,
    },

    "approval": {
        "type": "approval",
        "label": "Approval",
        "icon": "bi-hand-thumbs-up-fill",
        "color": "#f59e0b",
        "description": "Pauses the workflow for a human approval gate.",
        "defaultNamePrefix": "Approval",
        "defaultData": {"label": "Approval"},
        "defaultConfig": {
            "message": "",
            "approvers": [],
            "timeoutHours": 24,
            "responseVariable": "approval.response",
            "outputSchema": [],
            "stateUpdates": [],
            "variableUpdates": [],
        },
        "handles": {
            "sources": [
                {"id": "approved", "position": "bottom", "label": "Approved"},
                {"id": "rejected", "position": "right",  "label": "Rejected"},
            ],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Approval Request",
                    "fields": [
                        {
                            "key": "config.message",
                            "label": "Approval Message",
                            "type": "textarea",
                            "rows": 3,
                        },
                        {
                            "key": "config.approvers",
                            "label": "Approvers",
                            "type": "key_value_list",
                            "description": "List approver identifiers (email, userId, role).",
                        },
                        {
                            "key": "config.timeoutHours",
                            "label": "Timeout (hours)",
                            "type": "number",
                            "defaultValue": 24,
                        },
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
                {
                    "type": "accordion",
                    "label": "Advanced",
                    "defaultOpen": False,
                    "fields": [
                        {
                            "key": "config.responseVariable",
                            "label": "Response Variable Path",
                            "type": "text",
                            "defaultValue": "approval.response",
                            "description": "Variable path to store the approval response.",
                        },
                    ],
                },
            ]
        },
        "outputSchema": {"type": "object", "properties": {"approved": {"type": "boolean"}}},
        "validationRules": ["required_name"],
        "sortOrder": 12,
    },

    "human_input": {
        "type": "human_input",
        "label": "Human Input",
        "icon": "bi-person-fill",
        "color": "#0ea5e9",
        "description": "Pauses the workflow to collect input from a human user.",
        "defaultNamePrefix": "HumanInput",
        "defaultData": {"label": "Human Input"},
        "defaultConfig": {
            "prompt": "",
            "inputType": "text",
            "required": True,
            "responseVariable": "human.response",
            "outputSchema": [],
            "stateUpdates": [],
        },
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Input Configuration",
                    "fields": [
                        {
                            "key": "config.prompt",
                            "label": "Prompt",
                            "type": "textarea",
                            "required": True,
                            "rows": 3,
                        },
                        {
                            "key": "config.inputType",
                            "label": "Input Type",
                            "type": "select",
                            "required": True,
                            "options": [
                                {"value": "text",   "label": "Text"},
                                {"value": "number", "label": "Number"},
                                {"value": "file",   "label": "File"},
                                {"value": "choice", "label": "Multiple Choice"},
                            ],
                            "defaultValue": "text",
                        },
                        {
                            "key": "config.required",
                            "label": "Required",
                            "type": "switch",
                            "defaultValue": True,
                        },
                    ],
                },
                {
                    "type": "accordion",
                    "label": "Advanced",
                    "defaultOpen": False,
                    "fields": [
                        {
                            "key": "config.responseVariable",
                            "label": "Response Variable Path",
                            "type": "text",
                            "defaultValue": "human.response",
                            "description": "Variable path to store the collected input.",
                        },
                        {
                            "key": "config.stateUpdates",
                            "label": "State Updates",
                            "type": "state_update_list",
                        },
                    ],
                },
            ]
        },
        "outputSchema": {"type": "object", "properties": {"value": {"type": "string"}}},
        "validationRules": ["required_name"],
        "sortOrder": 13,
    },

    "tool": {
        "type": "tool",
        "label": "Tool",
        "icon": "bi-tools",
        "color": "#7c3aed",
        "description": "Invokes a registered tool (function, MCP, handoff, or UI view).",
        "defaultNamePrefix": "Tool",
        "defaultData": {"label": "Tool"},
        "defaultConfig": {
            "toolName": "",
            "toolType": "function",
            "inputs": [],
            "outputSchema": [],
            "handoffTarget": "",
            "schema": {},
            "stateUpdates": [],
            "variableUpdates": [],
        },
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Tool Configuration",
                    "fields": [
                        {
                            "key": "config.toolName",
                            "label": "Tool Name",
                            "type": "text",
                            "required": True,
                        },
                        {
                            "key": "config.toolType",
                            "label": "Tool Type",
                            "type": "select",
                            "options": [
                                {"value": "function", "label": "Function"},
                                {"value": "handoff",  "label": "Handoff"},
                                {"value": "ui_view",  "label": "UI View"},
                                {"value": "mcp",      "label": "MCP"},
                            ],
                            "defaultValue": "function",
                        },
                    ],
                },
                {
                    "title": "Input Mapping",
                    "fields": [
                        {
                            "key": "config.inputs",
                            "label": "Inputs",
                            "type": "mapping_list",
                        }
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
                {
                    "type": "accordion",
                    "label": "Advanced",
                    "defaultOpen": False,
                    "fields": [
                        {
                            "key": "config.handoffTarget",
                            "label": "Handoff Target Node ID",
                            "type": "text",
                            "description": "Required when toolType is 'handoff'.",
                        },
                        {
                            "key": "config.schema",
                            "label": "Tool Schema",
                            "type": "json",
                        },
                    ],
                },
            ]
        },
        "outputSchema": {"type": "object"},
        "validationRules": ["required_name", "required_tool_name"],
        "sortOrder": 14,
    },

    "note": {
        "type": "note",
        "label": "Note",
        "icon": "bi-sticky-fill",
        "color": "#6b7280",
        "description": "A non-executing annotation placed on the canvas.",
        "defaultNamePrefix": "Note",
        "defaultData": {"label": "Note"},
        "defaultConfig": {"text": "", "color": "#6b7280"},
        "handles": {"sources": [], "targets": []},
        "formSchema": {
            "sections": [
                {
                    "title": "Note Content",
                    "fields": [
                        {
                            "key": "config.text",
                            "label": "Note Text",
                            "type": "textarea",
                            "rows": 5,
                        },
                        {
                            "key": "config.color",
                            "label": "Color",
                            "type": "select",
                            "options": [
                                {"value": "#6b7280", "label": "Gray"},
                                {"value": "#f9e2af", "label": "Yellow"},
                                {"value": "#89dceb", "label": "Sky Blue"},
                                {"value": "#a6e3a1", "label": "Green"},
                                {"value": "#f38ba8", "label": "Red"},
                            ],
                            "defaultValue": "#6b7280",
                        },
                    ],
                }
            ]
        },
        "outputSchema": {},
        "validationRules": [],
        "sortOrder": 15,
    },

    "view": {
        "type": "view",
        "label": "View",
        "icon": "bi-filetype-html",
        "color": "#ec4899",
        "description": "Prepares an HTML fragment that can embed node results and flow variable data.",
        "defaultNamePrefix": "View",
        "defaultData": {"label": "View"},
        "defaultConfig": {
            "viewMode": "html_template",
            "htmlTemplate": "<div>\n  <!-- Reference variables with {{variable.path}} -->\n</div>",
            "templateConfig": "{\n  \"data\": {},\n  \"html_template\": \"\",\n  \"attached_config\": {}\n}",
            "outputSchema": [],
            "variableUpdates": [],
        },
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "HTML Template",
                    "fields": [
                        {
                            "key": "config.viewMode",
                            "label": "HTML Template",
                            "type": "view_template",
                            "required": True,
                        }
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
            ]
        },
        "outputSchema": {"type": "object", "properties": {"html": {"type": "string"}}},
        "validationRules": ["required_name"],
        "sortOrder": 16,
    },

    "db_query": {
        "type": "db_query",
        "label": "DB Query",
        "icon": "bi-database-fill",
        "color": "#0284c7",
        "description": "Executes a SQL query against a configured database connection.",
        "defaultNamePrefix": "DBQuery",
        "defaultData": {"label": "DB Query"},
        "defaultConfig": {
            "connectionId": "",
            "databaseType": "postgresql",
            "query": "",
            "parameters": [],
            "maxRows": 1000,
            "timeoutSeconds": 30,
            "outputSchema": [],
            "rowSchema": {},
            "variableUpdates": [],
        },
        "handles": {
            "sources": [{"id": "default", "position": "bottom", "label": ""}],
            "targets": [{"id": "default", "position": "top", "label": ""}],
        },
        "formSchema": {
            "sections": [
                {
                    "title": "Connection",
                    "fields": [
                        {
                            "key": "config.databaseType",
                            "label": "Database Type",
                            "type": "select",
                            "required": True,
                            "options": [
                                {"value": "postgresql", "label": "PostgreSQL"},
                                {"value": "mssql",      "label": "MS SQL Server"},
                                {"value": "mysql",      "label": "MySQL / MariaDB"},
                                {"value": "mongodb",    "label": "MongoDB"},
                                {"value": "sqlite",     "label": "SQLite"},
                                {"value": "oracle",     "label": "Oracle"},
                            ],
                            "defaultValue": "postgresql",
                        },
                        {
                            "key": "config.connectionId",
                            "label": "Connection ID",
                            "type": "text",
                            "required": True,
                            "description": "Identifier of the registered database connection to use.",
                        },
                    ],
                },
                {
                    "title": "Query",
                    "fields": [
                        {
                            "key": "config.query",
                            "label": "SQL Query",
                            "type": "code",
                            "language": "sql",
                            "required": True,
                            "rows": 8,
                            "description": "SQL to execute. Use :param_name placeholders for bound parameters.",
                        },
                        {
                            "key": "config.timeoutSeconds",
                            "label": "Timeout (seconds)",
                            "type": "number",
                            "defaultValue": 30,
                        },
                    ],
                },
                {
                    "title": "Parameters",
                    "fields": [
                        {
                            "key": "config.parameters",
                            "label": "Bound Parameters",
                            "type": "key_value_list",
                            "description": "Key-value pairs bound to :param_name placeholders in the query. Values support {{variable.path}} expressions.",
                        },
                    ],
                },
                _OUTPUT_STRUCT,
                _VAR_UPDATES,
                {
                    "type": "accordion",
                    "label": "Advanced",
                    "defaultOpen": False,
                    "fields": [
                        {
                            "key": "config.rowSchema",
                            "label": "Row Schema (JSON Schema)",
                            "type": "json",
                            "description": "JSON Schema describing the expected shape of each result row (used for validation).",
                        },
                    ],
                },
            ]
        },
        "outputSchema": {
            "type": "object",
            "properties": {
                "rows":     {"type": "array",  "description": "Array of result rows (SELECT)."},
                "rowCount": {"type": "number", "description": "Number of rows affected or returned."},
            },
        },
        "validationRules": ["required_name"],
        "sortOrder": 17,
    },
}
