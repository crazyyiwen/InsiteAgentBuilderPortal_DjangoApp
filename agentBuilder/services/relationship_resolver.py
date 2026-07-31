import uuid as _uuid_lib

from django.db.models import Count

from agentBuilder.models import AgentWorkflow, AgentRelationship


async def build_relationship_map(agentic_workflow_id) -> dict:
    try:
        root_agent = await AgentWorkflow.objects.aget(agentic_workflow_id=agentic_workflow_id)
    except AgentWorkflow.DoesNotExist:
        return {'error': f'Agent {agentic_workflow_id} not found'}

    relationships = [
        rel async for rel in
        AgentRelationship.objects.filter(parent_agent=root_agent).select_related('child_agent')
    ]

    resolved = []
    unresolved = []

    for rel in relationships:
        entry = {
            'sourceNodeId': rel.source_node_id,
            'sourceNodeName': rel.source_node_name,
            'childAgenticWorkflowId': str(rel.child_agentic_workflow_id),
            'isResolved': rel.is_resolved,
        }
        if rel.is_resolved and rel.child_agent:
            entry['childAgent'] = {
                'agenticWorkflowId': str(rel.child_agent.agentic_workflow_id),
                'name': rel.child_agent.name,
                'displayName': rel.child_agent.display_name,
                'nodeCount': rel.child_agent.node_count(),
                'edgeCount': rel.child_agent.edge_count(),
            }
            resolved.append(entry)
        else:
            entry['validationMessage'] = rel.validation_message
            unresolved.append(entry)

    if root_agent.parent_package_id:
        package_agents = [
            a async for a in AgentWorkflow.objects.filter(
                parent_package_id=root_agent.parent_package_id,
                is_root=False,
            ).exclude(agentic_workflow_id=root_agent.agentic_workflow_id)
        ]
    else:
        package_agents = []

    referenced_ids = {str(rel.child_agentic_workflow_id) for rel in relationships}
    unreferenced = [
        {
            'agenticWorkflowId': str(a.agentic_workflow_id),
            'name': a.name,
            'displayName': a.display_name,
        }
        for a in package_agents
        if str(a.agentic_workflow_id) not in referenced_ids
    ]

    return {
        'rootAgentId': str(root_agent.agentic_workflow_id),
        'rootAgentName': root_agent.name,
        'resolvedCount': len(resolved),
        'unresolvedCount': len(unresolved),
        'resolved': resolved,
        'unresolved': unresolved,
        'unreferencedSubAgents': unreferenced,
    }


async def sync_relationships(parent_agent: AgentWorkflow) -> int:
    await AgentRelationship.objects.filter(parent_agent=parent_agent).adelete()

    count = 0
    for node in (parent_agent.nodes or []):
        node_type = node.get('type', '')
        config = node.get('config') or {}

        if node_type == 'workflow':
            raw_child_id = config.get('agenticWorkflowId')
            if not raw_child_id:
                continue

            try:
                child_uuid = _uuid_lib.UUID(str(raw_child_id))
            except (ValueError, AttributeError):
                continue

            try:
                child_agent = await AgentWorkflow.objects.aget(agentic_workflow_id=child_uuid)
                is_resolved = True
                validation_msg = ''
            except AgentWorkflow.DoesNotExist:
                child_agent = None
                is_resolved = False
                validation_msg = f'Child workflow {child_uuid} not found in database'

            await AgentRelationship.objects.acreate(
                parent_agent=parent_agent,
                child_agent=child_agent,
                parent_agentic_workflow_id=parent_agent.agentic_workflow_id,
                child_agentic_workflow_id=child_uuid,
                source_node_id=node.get('id', ''),
                source_node_name=node.get('name', ''),
                source_node_type='workflow',
                relationship_type='sub_flow',
                config_inputs=config,
                agent_info={k: config[k] for k in ('agentId', 'agentName', 'agentVersion') if k in config},
                app_info={k: config[k] for k in ('appId',) if k in config},
                module_info={k: config[k] for k in ('moduleId',) if k in config},
                is_resolved=is_resolved,
                validation_message=validation_msg,
            )
            count += 1

        elif node_type == 'agent':
            handoff_targets = config.get('handoffTarget') or []
            if isinstance(handoff_targets, str):
                handoff_targets = [handoff_targets]

            for target_node_id in handoff_targets:
                if not target_node_id:
                    continue
                await AgentRelationship.objects.acreate(
                    parent_agent=parent_agent,
                    child_agent=None,
                    parent_agentic_workflow_id=parent_agent.agentic_workflow_id,
                    child_agentic_workflow_id=parent_agent.agentic_workflow_id,
                    source_node_id=node.get('id', ''),
                    source_node_name=node.get('name', ''),
                    source_node_type='agent',
                    relationship_type='handoff',
                    config_inputs={'targetNodeId': target_node_id},
                    is_resolved=True,
                    validation_message='',
                )
                count += 1

    return count


async def detect_duplicates() -> list:
    dupes = AgentWorkflow.objects.values('agentic_workflow_id').annotate(count=Count('id')).filter(count__gt=1)
    return [
        {'agenticWorkflowId': str(d['agentic_workflow_id']), 'count': d['count']}
        async for d in dupes
    ]
