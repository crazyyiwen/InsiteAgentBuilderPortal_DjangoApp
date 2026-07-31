# InSite Agent Workflow Builder — Project Workflow Diagram

**Project:** InSite Agent Workflow Builder  
**Document Type:** Architecture and Functionality Overview  
**Last Updated:** 2026-06-14  
**Author:** InSite Engineering

---

## 1. System Architecture Overview

```mermaid
graph TD
    subgraph Browser["Browser — Frontend"]
        UI["Workflow Canvas\nDrag & Drop Editor"]
        PP["Properties Panel\nNode Configuration"]
        SS["Semantic Search\nConfig Drawer"]
        JV["JSON Viewer\nDrawer"]
        WP["Workflow Picker\nPanel"]
        AE["Agent Explorer\nSidebar"]
    end

    subgraph JS["JavaScript Modules"]
        WS["WorkflowStore\nClient State Manager"]
        API["WorkflowAPI\nAJAX Wrapper"]
        CV["Canvas\nRender Engine"]
        NR["NodeRegistryClient\nPalette Builder"]
        PR["PropertiesPanel\nForm Renderer"]
    end

    subgraph Django["Django Backend — Python"]
        VW["views.py\nAPI Endpoints"]
        MDL["models.py\nAgentWorkflow Model"]
        SVC["services/\nBusiness Logic"]
    end

    subgraph Services["Service Layer"]
        EMB["embedding_service.py\nVector Generation"]
        EXP["agent_exporter.py\nPackage Export"]
        IMP["agent_importer.py\nPackage Import"]
        REL["relationship_resolver.py\nSub-flow Mapping"]
        VAL["workflow_validator.py\nStructure Validation"]
        NRG["node_registry.py\n17+ Node Type Definitions"]
    end

    subgraph Storage["Storage"]
        PG[("PostgreSQL\nAgentWorkflow Table\nAgentRelationship Table")]
    end

    subgraph AWS["AWS Cloud"]
        BDR["AWS Bedrock\nCohere Embed English v3\n1024 dimensions"]
    end

    Browser --> JS
    JS --> Django
    Django --> Services
    Services --> Storage
    Services --> AWS
```

---

## 2. Full Application User Flow

```mermaid
flowchart TD
    A([User Opens Browser\n127.0.0.1:8000]) --> B[Page Loads\nNodeRegistry fetched\nBlank canvas initialised]

    B --> C{User Action}

    C -->|Select existing workflow| D[Workflow Picker\nLists all saved agents]
    C -->|Create new| E[New blank canvas\nStart node placed]
    C -->|Import JSON| F[Import Modal\nUpload agent_file\nOptional sub_agents_file]

    D --> G[Load Agent\nGET /api/agents/uuid/]
    F --> H[Import Package\nPOST /api/agents/import-package/]
    G --> I[Canvas Renders\nNodes and Edges drawn]
    H --> I
    E --> I

    I --> J{Edit Workflow}

    J -->|Drag node from palette| K[Add Node to Canvas\nWorkflowStore.addNode]
    J -->|Click node| L[Properties Panel\nNode configuration form]
    J -->|Connect nodes| M[Draw Edge\nWorkflowStore.addEdge]
    J -->|Click sub-flow node| N[Load child agent\nNavigate into sub-flow]

    K --> O[Mark Dirty\nSave indicator shown]
    L --> O
    M --> O

    O --> P{User saves}
    P -->|Click Save| Q[PUT /api/agents/uuid/\nNodes, Edges, Metadata persisted]
    Q --> R[Relationships synced\nAgentRelationship table updated]

    J -->|Semantic Search Config| S[Config Drawer Opens\nDomain, Keywords, Use Cases]
    S -->|Apply with enabled| T[Auto-save workflow\nPOST /api/agents/uuid/embed/]
    T --> U[AWS Bedrock called\n1024-dim vector generated]
    U --> V[embedding_vector saved\nto PostgreSQL]

    J -->|View JSON| W[JSON Viewer Drawer\nCurrent Agent / Nodes / Edges / Rel Map tabs]
    J -->|Validate| X[POST /api/workflows/validate/\nValidation result shown]
    J -->|Mock Run| Y[POST /api/workflows/run-mock/\nTrace output shown]
    J -->|Snapshot| Z[POST /api/agents/uuid/snapshot/\nPoint-in-time copy saved]
    J -->|Export| AA[GET /api/agents/uuid/export-package/\nJSON package downloaded]
```

---

## 3. Workflow Canvas Node Types

```mermaid
graph LR
    subgraph Control["Control Flow"]
        ST[Start]
        AP[Approval]
        OU[Output]
    end

    subgraph AI["AI & Agents"]
        LM[LLM]
        AG[Agent]
        EA[External Agent]
        SC[Script]
        GA[Guardrail]
        RL[Rule]
    end

    subgraph Integration["Integration & Data"]
        HR[HTTP Request]
        DQ[DB Query]
        TL[Tool]
        SF[Sub Flow]
        VU[Variable Update]
        HI[Human Input]
        NO[Note]
        VW[View]
    end

    ST --> AI
    ST --> Integration
    AI --> OU
    Integration --> OU
    Control --> AI
    Control --> Integration
```

---

## 4. Save and Embed Sequence

```mermaid
sequenceDiagram
    actor User
    participant FE as Frontend (main.js)
    participant WS as WorkflowStore
    participant API as WorkflowAPI
    participant DJ as Django views.py
    participant PG as PostgreSQL
    participant BDR as AWS Bedrock

    User->>FE: Clicks Apply (semantic enabled)
    FE->>WS: Update semanticSearchEnabled, Domain, Keywords, UseCases
    FE->>FE: Button → "Saving…" (disabled)

    FE->>API: saveAgent(id, json)
    API->>DJ: PUT /api/agents/uuid/
    DJ->>PG: UPDATE agentworkflow SET nodes, edges,\nsemantic_search_enabled, semantic_domain,\nsemantic_keywords, semantic_use_cases
    PG-->>DJ: OK
    DJ->>PG: UPSERT agentrelationship (sync sub-flows)
    DJ-->>API: { status: saved }
    API-->>FE: .done()

    FE->>FE: Mark store clean, reset Save button
    FE->>FE: Button → "Indexing…"

    FE->>API: embedAgent(id)
    API->>DJ: POST /api/agents/uuid/embed/
    DJ->>PG: SELECT * FROM agentworkflow WHERE uuid = id
    PG-->>DJ: AgentWorkflow row
    DJ->>DJ: embedding_service.build_embedding_text(agent)
    Note over DJ: Concatenates: name, description,\ndomain, keywords, use_cases, node_types
    DJ->>BDR: invoke_model(cohere.embed-english-v3)\n{ texts: [text], input_type: search_document }
    BDR-->>DJ: { embeddings: [[f1, f2, ... f1024]] }
    DJ->>PG: UPDATE agentworkflow SET\nembedding_vector, embedding_text, embedding_updated_at
    PG-->>DJ: OK
    DJ-->>API: { status: indexed, dimensions: 1024 }
    API-->>FE: .done(result)

    FE->>FE: Close drawer
    FE->>User: Toast "Semantic index created (1024 dimensions)"
```

---

## 5. Sub-Flow Relationship Resolution

```mermaid
flowchart TD
    A[Load Agent\nGET /api/agents/uuid/] --> B[WorkflowStore.loadAgent]
    B --> C[Canvas renders nodes]

    C --> D{Node type = workflow?}
    D -->|Yes| E[Read node.config.agenticWorkflowId]
    D -->|No| F[Render as normal node]

    E --> G[WorkflowStore.resolveChildForNode]
    G --> H{Agent in allAgentsById?}
    H -->|Yes| I[Display child agent displayName\non sub-flow node]
    H -->|No| J[Display Unresolved ref]

    A --> K[listAgents runs in parallel\nGET /api/agents/]
    A --> L[getRelationships runs in parallel\nGET /api/agents/uuid/relationships/]

    K --> M[Register all agent stubs\nin WorkflowStore.allAgentsById]
    L --> N[Store relationship map\nAgentRelationships.buildExplorer]

    M --> O[Canvas.render called again\nAll sub-flow nodes resolve]
```

---

## 6. Data Model

```mermaid
erDiagram
    AgentWorkflow {
        UUID agentic_workflow_id PK
        string name
        string display_name
        text description
        json nodes
        json edges
        json variables
        json interface
        json skills
        json publish_channels
        json security
        json raw_json
        bool semantic_search_enabled
        string semantic_domain
        text semantic_keywords
        text semantic_use_cases
        json embedding_vector
        text embedding_text
        datetime embedding_updated_at
        bool is_root
        datetime created_at
        datetime updated_at
    }

    AgentRelationship {
        UUID id PK
        UUID parent_agent FK
        UUID child_agent FK
        string source_node_id
        string relationship_type
        int order
    }

    WorkflowSnapshot {
        UUID id PK
        UUID agent_workflow FK
        json snapshot_json
        string comment
        datetime created_at
    }

    NodeTypeDefinition {
        UUID id PK
        string type
        string label
        string icon
        string color
        json form_schema
        json output_schema
        int sort_order
        bool is_active
    }

    ToolDefinition {
        UUID id PK
        string name
        string title
        string tool_type
        json schema
    }

    AgentWorkflow ||--o{ AgentRelationship : "parent_agent"
    AgentWorkflow ||--o{ AgentRelationship : "child_agent"
    AgentWorkflow ||--o{ WorkflowSnapshot : "has snapshots"
```

---

## 7. API Endpoint Map

```mermaid
graph LR
    subgraph GET["GET Endpoints"]
        G1["GET /\nMain page"]
        G2["GET /api/agents/\nList all workflows"]
        G3["GET /api/agents/uuid/\nLoad single workflow"]
        G4["GET /api/agents/uuid/relationships/\nSub-flow relationship map"]
        G5["GET /api/agents/uuid/export/\nExport single agent JSON"]
        G6["GET /api/agents/uuid/export-package/\nExport root + all sub-agents"]
        G7["GET /api/agents/uuid/export-debug/\nDebug export with warnings"]
        G8["GET /api/node-types/\nNode type registry"]
        G9["GET /api/tools/\nTool definitions"]
    end

    subgraph POST["POST Endpoints"]
        P1["POST /api/agents/import-package/\nImport workflow package"]
        P2["POST /api/agents/uuid/embed/\nGenerate and store vector embedding"]
        P3["POST /api/agents/uuid/snapshot/\nCreate point-in-time snapshot"]
        P4["POST /api/workflows/validate/\nValidate workflow structure"]
        P5["POST /api/workflows/run-mock/\nMock execution trace"]
    end

    subgraph PUT["PUT Endpoints"]
        PU1["PUT /api/agents/uuid/\nSave / upsert workflow"]
    end
```

---

## 8. Vector Search Index Lifecycle

```mermaid
stateDiagram-v2
    [*] --> NotIndexed : Workflow created

    NotIndexed --> Configured : User enables semantic search\nand fills domain / keywords / use cases

    Configured --> Saving : User clicks Apply

    Saving --> Indexing : Workflow saved to PostgreSQL

    Indexing --> Indexed : AWS Bedrock returns\n1024-dim vector\nStored in embedding_vector

    Indexed --> Stale : Workflow content updated\nbut Apply not re-clicked

    Stale --> Saving : User clicks Apply again

    Indexed --> Searchable : Available for\ncosine similarity queries

    Configured --> NotIndexed : User disables semantic search

    Indexing --> Failed : Bedrock error\nor boto3 not installed

    Failed --> Saving : User retries Apply
```

---

## Functionality Summary

| Feature | Entry Point | Backend Endpoint | Storage |
|---|---|---|---|
| Create workflow | New Workflow button | `PUT /api/agents/uuid/` | `agentworkflow` table |
| Edit nodes/edges | Canvas drag & drop | `PUT /api/agents/uuid/` | `nodes`, `edges` JSONB columns |
| Configure node | Properties Panel | `PUT /api/agents/uuid/` | `nodes` JSONB |
| Load workflow | Workflow Picker | `GET /api/agents/uuid/` | Read `agentworkflow` |
| Import package | Import button | `POST /api/agents/import-package/` | Creates multiple rows |
| Export package | Export button | `GET /api/agents/uuid/export-package/` | Read + serialize |
| Sub-flow navigation | Click workflow node | `GET /api/agents/uuid/` | `agentrelationship` table |
| Validate | Validate button | `POST /api/workflows/validate/` | In-memory only |
| Mock run | Run Mock button | `POST /api/workflows/run-mock/` | In-memory only |
| Snapshot | (programmatic) | `POST /api/agents/uuid/snapshot/` | `workflowsnapshot` table |
| View JSON | JSON Viewer button | Client-side only | WorkflowStore state |
| Semantic config | Stars icon button | `PUT /api/agents/uuid/` | Semantic columns |
| Generate embedding | Apply (enabled) | `POST /api/agents/uuid/embed/` | `embedding_vector` JSONB |
