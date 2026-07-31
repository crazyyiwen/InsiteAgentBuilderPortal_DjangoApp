from agentBuilder.models import AgentWorkflow, AgentRelationship


async def export_debug_package(root_agentic_workflow_id) -> dict:
    """
    Export a full debug package: root + all child agents + relationship map + warnings.
    Shape matches Prompt 4 spec section 3C.
    """
    base = await export_package(root_agentic_workflow_id)
    warnings = []

    try:
        root_agent = await AgentWorkflow.objects.aget(agentic_workflow_id=root_agentic_workflow_id)

        async for rel in AgentRelationship.objects.filter(parent_agent=root_agent):
            if not rel.is_resolved:
                warnings.append(
                    f"Unresolved sub-agent: node '{rel.source_node_name}' references "
                    f"{rel.child_agentic_workflow_id} which is not imported"
                )

        referenced_ids = {
            str(rel.child_agentic_workflow_id)
            async for rel in AgentRelationship.objects.filter(parent_agent=root_agent, is_resolved=True)
        }

        async for agent in AgentWorkflow.objects.filter(
            parent_package_id=root_agent.parent_package_id, is_root=False
        ):
            if str(agent.agentic_workflow_id) not in referenced_ids:
                warnings.append(
                    f"Unreferenced sub-agent: '{agent.display_name or agent.name}' "
                    f"({agent.agentic_workflow_id}) is imported but not referenced"
                )

    except AgentWorkflow.DoesNotExist:
        pass

    base['warnings'] = warnings
    return base


async def export_single(agentic_workflow_id) -> dict:
    """
    Export one agent as its original JSON shape.
    First-class fields (nodes, edges, variables, etc.) overwrite raw_json before export.
    """
    try:
        agent = await AgentWorkflow.objects.aget(agentic_workflow_id=agentic_workflow_id)
    except AgentWorkflow.DoesNotExist:
        raise ValueError(f'Agent {agentic_workflow_id} not found')

    # Rebuild raw_json from first-class fields to include all edits
    export_json = dict(agent.raw_json)
    export_json['nodes'] = agent.nodes
    export_json['edges'] = agent.edges
    export_json['variables'] = agent.variables
    export_json['interface'] = agent.interface
    export_json['skills'] = agent.skills
    export_json['publishChannels'] = agent.publish_channels
    export_json['security'] = agent.security

    return export_json


async def export_package(root_agentic_workflow_id) -> dict:
    """
    Export a full package: root agent + all resolved child agents + relationship map.

    Shape:
        {
            "agent": <root agent JSON>,
            "sub_agents": [<child agent JSON>, ...],
            "relationshipMap": [...]
        }
    """
    root_json = await export_single(root_agentic_workflow_id)

    try:
        root_agent = await AgentWorkflow.objects.aget(agentic_workflow_id=root_agentic_workflow_id)
    except AgentWorkflow.DoesNotExist:
        raise ValueError(f'Root agent {root_agentic_workflow_id} not found')

    relationships = [
        rel async for rel in
        AgentRelationship.objects.filter(parent_agent=root_agent).select_related('child_agent')
    ]

    sub_agents = []
    relationship_map = []
    exported_child_ids = set()

    for rel in relationships:
        relationship_map.append({
            'sourceNodeId': rel.source_node_id,
            'sourceNodeName': rel.source_node_name,
            'parentAgenticWorkflowId': str(rel.parent_agentic_workflow_id),
            'childAgenticWorkflowId': str(rel.child_agentic_workflow_id),
            'isResolved': rel.is_resolved,
            'validationMessage': rel.validation_message,
        })

        if rel.is_resolved and rel.child_agent:
            child_id_str = str(rel.child_agent.agentic_workflow_id)
            if child_id_str not in exported_child_ids:
                sub_agents.append(await export_single(rel.child_agent.agentic_workflow_id))
                exported_child_ids.add(child_id_str)

    return {
        'agent': root_json,
        'sub_agents': sub_agents,
        'relationshipMap': relationship_map,
    }
