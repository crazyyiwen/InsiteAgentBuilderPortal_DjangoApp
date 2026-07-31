# Vector Search Index for Agent Workflow

**Project:** InSite Agent Workflow Builder  
**Component:** Semantic Search Index  
**Last Updated:** 2026-06-14  
**Author:** InSite Engineering

---

## Overview

The vector search index enables semantic similarity matching between a user's natural language query and the registered agent workflows in the InSite platform. Rather than relying on exact keyword matches, the system encodes each workflow's purpose and domain context as a high-dimensional numeric vector. Workflows with similar intent produce vectors that are geometrically close, enabling the system to recommend the most relevant agent automatically.

This capability supports the **automatic agent selection** feature, where a user describes a task in plain language and the platform surfaces the best matching workflow without manual browsing.

---

## Architecture

```
User Input (query text)
        │
        ▼
AWS Bedrock — Cohere Embed English v3
        │  (1024-dim query vector)
        ▼
Cosine Similarity Search
        │
        ▼
Ranked Agent Workflows  ←── PostgreSQL (embedding_vector JSONB)
```

---

## Components

### 1. Semantic Search Configuration (Frontend)

A workflow-level configuration panel is accessible via the **Semantic Search Config** button (`⋆` icon) in the toolbar. The configuration is stored at the workflow level, not on individual nodes.

| Field | Type | Purpose |
|---|---|---|
| Enable Semantic Search | Toggle | Activates indexing for this workflow |
| Domain | Select | Energy / Facilities / Risk |
| Keywords | Text | Comma-separated search terms |
| Use Cases | Text | Natural language description of what the workflow does |

When the user clicks **Apply** with semantic search enabled, the frontend:

1. Auto-saves the workflow via `PUT /api/agents/<uuid>/`
2. Calls `POST /api/agents/<uuid>/embed/` to generate and store the embedding

---

### 2. Embedding Text Construction

**File:** `agentBuilder/services/embedding_service.py` — `build_embedding_text(agent)`

The service concatenates the workflow's metadata fields into a single plain-text document before sending it to the embedding model. This text becomes the semantic fingerprint of the workflow.

**Example output:**

```
Workflow: Fish Energy Agent
Description: Analyses energy consumption across fish facilities
Domain: Energy
Keywords: energy, consumption, meter data, utility billing
Use cases: Compare energy usage across sites; detect consumption anomalies
Node types: agent, llm, output, start
```

Including node types adds structural context — for example, a workflow that uses an `http_request` node signals API integration capability beyond what the description alone conveys.

---

### 3. Embedding Generation — AWS Bedrock Cohere Embed v3

**File:** `agentBuilder/services/embedding_service.py` — `generate_embedding(text)`

**Model:** `cohere.embed-english-v3`  
**Region:** `us-east-1` (configurable via `AWS_DEFAULT_REGION` environment variable)  
**Authentication:** `AWS_BEARER_TOKEN_BEDROCK` (loaded from `.env` via `python-dotenv`)  
**Output dimensions:** 1024 floats per vector  
**Input type:** `search_document` (used when indexing; `search_query` is used at query time)

```python
body = {
    'texts': [text],
    'input_type': 'search_document',
    'truncate': 'END',
}
response = client.invoke_model(
    modelId='cohere.embed-english-v3',
    body=json.dumps(body),
    contentType='application/json',
    accept='application/json',
)
vector = json.loads(response['body'].read())['embeddings'][0]
# vector is a list of 1024 floats, e.g. [0.021, -0.043, 0.118, ...]
```

The 1024-dimensional vector encodes the semantic meaning of the document. Two workflows that both handle energy meter analysis will produce vectors that point in similar directions in this space, regardless of whether they share identical wording.

---

### 4. Vector Storage — PostgreSQL

**File:** `agentBuilder/models.py` — `AgentWorkflow`

Three columns store the embedding result on the `AgentWorkflow` model:

| Column | Django Field | PostgreSQL Type | Content |
|---|---|---|---|
| `embedding_vector` | `JSONField(null=True)` | `jsonb` | List of 1024 floats |
| `embedding_text` | `TextField` | `text` | The document string that was embedded |
| `embedding_updated_at` | `DateTimeField(null=True)` | `timestamptz` | Timestamp of last successful indexing |

The vector is stored as a JSONB array. This requires no PostgreSQL extensions and is immediately queryable. See the [Upgrade Path](#upgrade-path-pgvector) section for the pgvector migration when scale demands it.

Migration file: `agentBuilder/migrations/0003_agentworkflow_embedding.py`

---

### 5. Embed API Endpoint

**File:** `agentBuilder/views.py` — `embed_agent_view`  
**URL:** `POST /api/agents/<uuid>/embed/`

| Condition | HTTP Response |
|---|---|
| Agent not found | `404 Not Found` |
| Semantic search not enabled | `400 Bad Request` |
| Bedrock / boto3 error | `500 Internal Server Error` with error message |
| Success | `200 OK` with `{ status, agenticWorkflowId, dimensions, textLength }` |

The endpoint re-reads the workflow from PostgreSQL before calling Bedrock, ensuring the vector is always generated from the persisted (saved) state of the workflow.

---

### 6. Apply Button Flow (Frontend)

**File:** `agentBuilder/static/agentBuilder/js/main.js`

```
User clicks Apply
      │
      ▼
Store updated (semanticSearchEnabled, semanticDomain, semanticKeywords, semanticUseCases)
      │
      ├── [Disabled] → trigger dirty flag, close drawer, show info toast
      │
      └── [Enabled]
            │
            ▼
        WorkflowAPI.saveAgent()  ← Button shows "Saving…"
            │
            ▼ (on save success)
        WorkflowAPI.embedAgent()  ← Button shows "Indexing…"
            │
            ├── [Success] → close drawer, toast "Semantic index created (1024 dimensions)"
            └── [Failure] → close drawer, toast error message
```

---

## Semantic Search Configuration Fields

The four semantic fields are first-class columns on `AgentWorkflow` and are included in every `PUT` save, every export, and every snapshot:

| Django Model Field | JSON Key | Purpose |
|---|---|---|
| `semantic_search_enabled` | `semanticSearchEnabled` | Master toggle |
| `semantic_domain` | `semanticDomain` | Domain classification |
| `semantic_keywords` | `semanticKeywords` | Explicit search keywords |
| `semantic_use_cases` | `semanticUseCases` | Natural language use case descriptions |

---

## Similarity Search (Query Time)

When a user submits a natural language query to find the most relevant agent, the following process applies:

1. Generate a **query vector** from the user's input using the same Cohere Embed v3 model with `input_type: search_query`
2. Retrieve all `AgentWorkflow` rows where `semantic_search_enabled = true` and `embedding_vector IS NOT NULL`
3. Compute **cosine similarity** between the query vector and each stored `embedding_vector`
4. Return workflows ranked by similarity score (1.0 = identical meaning, 0.0 = unrelated)

**Cosine similarity formula:**

```
similarity = (A · B) / (|A| × |B|)
```

Where `A` is the query vector and `B` is the stored workflow vector.

> This similarity search query is not yet implemented in the backend. The embedding storage layer is the prerequisite that this document covers.

---

## Upgrade Path — pgvector

The current implementation stores vectors as PostgreSQL JSONB arrays. This is sufficient for moderate workflow counts but does not use native vector indexing. When the number of indexed workflows grows, upgrade to pgvector for approximate nearest-neighbour (ANN) search:

1. Install the PostgreSQL extension: `CREATE EXTENSION vector;`
2. Install the Python package: `pip install pgvector`
3. Replace `JSONField` with `pgvector.django.VectorField(dimensions=1024)` in `models.py`
4. Create a new migration
5. Replace Python-side cosine similarity with the native `<->` distance operator

This upgrade is a data migration only — no changes are required to the embedding generation service or the frontend.

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `AWS_BEARER_TOKEN_BEDROCK` | Yes | — | Bedrock API bearer token |
| `AWS_DEFAULT_REGION` | No | `us-east-1` | AWS region for Bedrock calls |
| `AWS_BEDROCK_REGION` | No | — | Overrides `AWS_DEFAULT_REGION` if set |

Variables are loaded from `.env` via `python-dotenv` in `core/settings.py`.

---

## File Reference

| File | Role |
|---|---|
| `agentBuilder/services/embedding_service.py` | Embedding text builder, Bedrock invocation, DB write |
| `agentBuilder/models.py` | `AgentWorkflow` model with 3 embedding columns |
| `agentBuilder/migrations/0003_agentworkflow_embedding.py` | Schema migration for embedding columns |
| `agentBuilder/views.py` | `embed_agent_view` — POST /api/agents/\<uuid\>/embed/ |
| `agentBuilder/urls.py` | URL routing for embed endpoint |
| `agentBuilder/static/agentBuilder/js/workflow_api.js` | `embedAgent(id)` AJAX wrapper |
| `agentBuilder/static/agentBuilder/js/main.js` | Apply button handler with save → embed flow |
| `agentBuilder/static/agentBuilder/js/workflow_store.js` | Client-side state for semantic fields |
| `templates/main.html` | Semantic config drawer HTML |
| `.env` | AWS credentials and region |
