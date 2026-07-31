import asyncio
import json

from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from agentBuilder.models import (
    AgentWorkflow,
    AgentWorkflowChip,
    AgentRelationship,
    NodeTypeDefinition,
    ToolDefinition,
    WorkflowSnapshot,
)
from agentBuilder.services.agent_exporter import export_debug_package, export_package, export_single
from agentBuilder.services.agent_importer import import_package as svc_import_package
from agentBuilder.services.embedding_service import embed_and_store
from agentBuilder.services.node_registry import NODE_REGISTRY
from agentBuilder.services.relationship_resolver import build_relationship_map, sync_relationships
from agentBuilder.services.workflow_validator import validate_workflow as svc_validate


# ---------------------------------------------------------------------------
# Page views
# ---------------------------------------------------------------------------

async def index(request):
    return render(request, 'agentBuilder/agent_builder.html')


# ---------------------------------------------------------------------------
# Agent list / detail
# ---------------------------------------------------------------------------

@require_http_methods(["GET"])
async def agent_list(request):
    data = []
    async for a in AgentWorkflow.objects.all().order_by('-updated_at'):
        data.append({
            'agenticWorkflowId': str(a.agentic_workflow_id),
            'name': a.name,
            'displayName': a.display_name,
            'isRoot': a.is_root,
            'nodeCount': a.node_count(),
            'edgeCount': a.edge_count(),
            'environment': a.environment,
            'updatedAt': a.updated_at.isoformat(),
        })
    return JsonResponse({'agents': data})


@csrf_exempt
@require_http_methods(["GET", "PUT"])
async def agent_detail(request, agentic_workflow_id):
    if request.method == 'GET':
        try:
            agent = await AgentWorkflow.objects.aget(agentic_workflow_id=agentic_workflow_id)
        except AgentWorkflow.DoesNotExist:
            return JsonResponse({'error': 'Agent not found'}, status=404)

        data = dict(agent.raw_json)
        data['agenticWorkflowId'] = str(agent.agentic_workflow_id)
        data['nodes'] = agent.nodes
        data['edges'] = agent.edges
        data['variables'] = agent.variables
        data['interface'] = agent.interface
        data['skills'] = agent.skills
        data['publishChannels'] = agent.publish_channels
        data['security'] = agent.security
        data['semanticSearchEnabled'] = agent.semantic_search_enabled
        data['semanticDomain']        = agent.semantic_domain
        data['semanticKeywords']      = agent.semantic_keywords
        data['semanticUseCases']      = agent.semantic_use_cases
        return JsonResponse(data)

    # PUT — upsert: create the row if it does not exist yet, then update fields
    try:
        body = json.loads(request.body)
    except (json.JSONDecodeError, ValueError) as exc:
        return JsonResponse({'error': f'Invalid JSON: {exc}'}, status=400)

    try:
        agent = await AgentWorkflow.objects.aget(agentic_workflow_id=agentic_workflow_id)
    except AgentWorkflow.DoesNotExist:
        agent = AgentWorkflow(
            agentic_workflow_id=agentic_workflow_id,
            name=body.get('name', 'new-workflow'),
            display_name=body.get('displayName', 'New Workflow'),
            description=body.get('description', ''),
            bpc=body.get('bpc', ''),
            edit_as=body.get('editAs', ''),
            invocation_type=body.get('invocationType', ''),
            is_root=True,
            raw_json={},
        )

    try:
        agent_chip = await AgentWorkflowChip.objects.aget(agentic_workflow_id=agentic_workflow_id)
    except AgentWorkflowChip.DoesNotExist:
        agent_chip = AgentWorkflowChip(
            agentic_workflow_id=agentic_workflow_id,
            bpc=body.get('bpc', ''),
            name=body.get('name', 'new-workflow'),
            display_name=body.get('displayName', 'New Workflow'),
            description=body.get('description', ''),
        )

    # Update first-class fields for agent
    agent.name         = body.get('name', agent.name)
    agent.display_name = body.get('displayName', agent.display_name)
    agent.description  = body.get('description', agent.description)

    # Update first-class fields for agent_chip
    agent_chip.name         = body.get('name', agent_chip.name)
    agent_chip.display_name = body.get('displayName', agent_chip.display_name)
    agent_chip.description  = body.get('description', agent_chip.description)

    first_class_map = {
        'nodes': 'nodes',
        'edges': 'edges',
        'variables': 'variables',
        'interface': 'interface',
        'skills': 'skills',
        'publishChannels': 'publish_channels',
        'security': 'security',
    }
    for json_key, model_field in first_class_map.items():
        if json_key in body:
            setattr(agent, model_field, body[json_key])

    if 'semanticSearchEnabled' in body:
        agent.semantic_search_enabled = bool(body['semanticSearchEnabled'])
    if 'semanticDomain' in body:
        agent.semantic_domain = body.get('semanticDomain', '')
    if 'semanticKeywords' in body:
        agent.semantic_keywords = body.get('semanticKeywords', '')
    if 'semanticUseCases' in body:
        agent.semantic_use_cases = body.get('semanticUseCases', '')

    # Keep raw_json in sync
    raw = dict(agent.raw_json)
    raw.update(body)
    raw['nodes'] = agent.nodes
    raw['edges'] = agent.edges
    raw['variables'] = agent.variables
    raw['interface'] = agent.interface
    raw['skills'] = agent.skills
    raw['publishChannels'] = agent.publish_channels
    raw['security'] = agent.security
    raw['semanticSearchEnabled'] = agent.semantic_search_enabled
    raw['semanticDomain']        = agent.semantic_domain
    raw['semanticKeywords']      = agent.semantic_keywords
    raw['semanticUseCases']      = agent.semantic_use_cases
    agent.raw_json = raw

    await asyncio.gather(
        agent.asave(),
        agent_chip.asave()
    )
    relationship_count = await sync_relationships(agent)
    return JsonResponse({
        'status': 'saved',
        'agenticWorkflowId': str(agent.agentic_workflow_id),
        'relationshipCount': relationship_count,
        'nodeCount': agent.node_count(),
        'edgeCount': agent.edge_count(),
    })


# ---------------------------------------------------------------------------
# Semantic embedding
# ---------------------------------------------------------------------------

@csrf_exempt
@require_http_methods(["POST"])
async def embed_agent_view(request, agentic_workflow_id):
    try:
        agent = await AgentWorkflow.objects.aget(agentic_workflow_id=agentic_workflow_id)
    except AgentWorkflow.DoesNotExist:
        return JsonResponse({'error': 'Agent not found'}, status=404)

    if not agent.semantic_search_enabled:
        return JsonResponse(
            {'error': 'Semantic search is not enabled for this workflow.'},
            status=400,
        )

    try:
        result = await embed_and_store(agent)
    except Exception as exc:
        return JsonResponse({'error': f'Embedding failed: {exc}'}, status=500)

    return JsonResponse({
        'status': 'indexed',
        'agenticWorkflowId': str(agent.agentic_workflow_id),
        'dimensions': result['dimensions'],
        'textLength': result['text_length'],
    })


# ---------------------------------------------------------------------------
# Import
# ---------------------------------------------------------------------------

@csrf_exempt
@require_http_methods(["POST"])
async def import_package(request):
    """
    Accept either:
      - multipart/form-data with agent_file (required) and sub_agents_file (optional)
      - application/json body with agent_data (required) and sub_agents_data (optional)
    """
    try:
        content_type = request.content_type or ''

        if 'multipart' in content_type:
            agent_file = request.FILES.get('agent_file')
            if not agent_file:
                return JsonResponse({'error': 'agent_file is required'}, status=400)
            root_agent_json = json.loads(agent_file.read().decode('utf-8'))

            sub_agents_file = request.FILES.get('sub_agents_file')
            sub_agents_json = None
            if sub_agents_file:
                sub_agents_json = json.loads(sub_agents_file.read().decode('utf-8'))
        else:
            body = json.loads(request.body)
            root_agent_json = body.get('agent_data')
            if not root_agent_json:
                return JsonResponse({'error': 'agent_data is required'}, status=400)
            sub_agents_json = body.get('sub_agents_data')

        result = await svc_import_package(root_agent_json, sub_agents_json)
        return JsonResponse(result, status=201)

    except (json.JSONDecodeError, ValueError) as exc:
        return JsonResponse({'error': str(exc)}, status=400)
    except Exception as exc:
        return JsonResponse({'error': f'Import failed: {exc}'}, status=500)


# ---------------------------------------------------------------------------
# Relationships
# ---------------------------------------------------------------------------

@require_http_methods(["GET"])
async def agent_relationships(request, agentic_workflow_id):
    data = await build_relationship_map(agentic_workflow_id)
    status_code = 404 if 'error' in data else 200
    return JsonResponse(data, status=status_code)


# ---------------------------------------------------------------------------
# Export
# ---------------------------------------------------------------------------

@require_http_methods(["GET"])
async def export_agent(request, agentic_workflow_id):
    try:
        data = await export_single(agentic_workflow_id)
        return JsonResponse(data)
    except ValueError as exc:
        return JsonResponse({'error': str(exc)}, status=404)


@require_http_methods(["GET"])
async def export_agent_package(request, agentic_workflow_id):
    try:
        data = await export_package(agentic_workflow_id)
        return JsonResponse(data)
    except ValueError as exc:
        return JsonResponse({'error': str(exc)}, status=404)


@require_http_methods(["GET"])
async def export_agent_debug(request, agentic_workflow_id):
    try:
        data = await export_debug_package(agentic_workflow_id)
        return JsonResponse(data)
    except ValueError as exc:
        return JsonResponse({'error': str(exc)}, status=404)


# ---------------------------------------------------------------------------
# Snapshot
# ---------------------------------------------------------------------------

@csrf_exempt
@require_http_methods(["POST"])
async def create_snapshot(request, agentic_workflow_id):
    try:
        agent = await AgentWorkflow.objects.aget(agentic_workflow_id=agentic_workflow_id)
    except AgentWorkflow.DoesNotExist:
        return JsonResponse({'error': 'Agent not found'}, status=404)

    try:
        body = json.loads(request.body) if request.body else {}
    except (json.JSONDecodeError, ValueError):
        body = {}

    snapshot_json = dict(agent.raw_json)
    snapshot_json['nodes'] = agent.nodes
    snapshot_json['edges'] = agent.edges

    snapshot = await WorkflowSnapshot.objects.acreate(
        agent_workflow=agent,
        snapshot_json=snapshot_json,
        comment=body.get('comment', ''),
    )

    return JsonResponse({
        'snapshotId': str(snapshot.id),
        'agenticWorkflowId': str(agent.agentic_workflow_id),
        'createdAt': snapshot.created_at.isoformat(),
    }, status=201)


# ---------------------------------------------------------------------------
# Node types & tools
# ---------------------------------------------------------------------------

@require_http_methods(["GET"])
async def node_types_list(request):
    db_types = NodeTypeDefinition.objects.filter(is_active=True).order_by('sort_order')

    if await db_types.aexists():
        data = []
        async for nt in db_types:
            data.append({
                'type': nt.type,
                'label': nt.label,
                'icon': nt.icon,
                'color': nt.color,
                'description': nt.description,
                'defaultNamePrefix': nt.default_name_prefix,
                'defaultConfig': nt.default_config,
                'handles': nt.handles,
                'formSchema': nt.form_schema,
                'outputSchema': nt.output_schema,
                'validationSchema': nt.validation_schema,
                'sortOrder': nt.sort_order,
            })
    else:
        # Fall back to in-memory registry when DB has not been seeded yet
        data = [
            {
                'type': v['type'],
                'label': v['label'],
                'icon': v.get('icon', ''),
                'color': v.get('color', ''),
                'description': v.get('description', ''),
                'defaultNamePrefix': v.get('defaultNamePrefix', ''),
                'defaultConfig': v.get('defaultConfig', {}),
                'handles': v.get('handles', {}),
                'formSchema': v.get('formSchema', {'sections': v.get('formSections', [])}),
                'outputSchema': v.get('outputSchema', {}),
                'validationSchema': {'rules': v.get('validationRules', [])},
                'sortOrder': v.get('sortOrder', 0),
            }
            for v in sorted(NODE_REGISTRY.values(), key=lambda x: x.get('sortOrder', 0))
        ]

    return JsonResponse({'nodeTypes': data})


@require_http_methods(["GET"])
async def tools_list(request):
    data = []
    async for t in ToolDefinition.objects.filter(is_active=True):
        data.append({
            'name': t.name,
            'title': t.title,
            'description': t.description,
            'toolType': t.tool_type,
            'schema': t.schema,
            'defaultConfig': t.default_config,
        })
    return JsonResponse({'tools': data})


# ---------------------------------------------------------------------------
# Workflow validation & mock run
# ---------------------------------------------------------------------------

@csrf_exempt
@require_http_methods(["POST"])
async def validate_workflow_view(request):
    try:
        body = json.loads(request.body)
    except (json.JSONDecodeError, ValueError) as exc:
        return JsonResponse({'error': f'Invalid JSON: {exc}'}, status=400)

    result = await svc_validate(body)
    return JsonResponse(result)


@csrf_exempt
@require_http_methods(["POST"])
async def run_mock(request):
    try:
        body = json.loads(request.body)
    except (json.JSONDecodeError, ValueError) as exc:
        return JsonResponse({'error': f'Invalid JSON: {exc}'}, status=400)

    nodes = body.get('nodes') or []
    trace = [
        {
            'nodeId': node.get('id'),
            'nodeType': node.get('type'),
            'nodeName': node.get('name', ''),
            'status': 'mock_executed',
        }
        for node in nodes
    ]

    return JsonResponse({
        'status': 'mock_completed',
        'message': 'Mock execution completed. No real LLMs or external tools were called.',
        'nodeCount': len(nodes),
        'trace': trace,
    })
