import uuid as uuid_lib

from agentBuilder.models import AgentWorkflow, AgentRelationship


async def import_package(root_agent_json: dict, sub_agents_json: list = None, parent_package_id=None) -> dict:
    if parent_package_id is None:
        parent_package_id = uuid_lib.uuid4()

    warnings = []
    root_agent = await _save_agent(root_agent_json, is_root=True, parent_package_id=parent_package_id)

    sub_agent_map = {}
    if sub_agents_json:
        for sub_json in sub_agents_json:
            wf_id = sub_json.get('agenticWorkflowId')
            if not wf_id:
                warnings.append('Sub-agent entry missing agenticWorkflowId — skipped')
                continue
            wf_id_str = str(wf_id)
            if wf_id_str in sub_agent_map:
                warnings.append(f'Duplicate agenticWorkflowId {wf_id_str} in sub_agents — skipped')
                continue
            sub_agent = await _save_agent(sub_json, is_root=False, parent_package_id=parent_package_id)
            sub_agent_map[wf_id_str] = sub_agent

    await AgentRelationship.objects.filter(parent_agent=root_agent).adelete()

    relationships_created = 0
    for node in (root_agent_json.get('nodes') or []):
        if node.get('type') != 'workflow':
            continue

        config = node.get('config') or {}
        raw_child_id = config.get('agenticWorkflowId')
        if not raw_child_id:
            continue

        try:
            child_uuid = uuid_lib.UUID(str(raw_child_id))
        except (ValueError, AttributeError):
            warnings.append(
                f"Node '{node.get('id', '')}' has invalid agenticWorkflowId '{raw_child_id}' — skipped"
            )
            continue

        child_id_str = str(child_uuid)
        child_agent = sub_agent_map.get(child_id_str)
        is_resolved = child_agent is not None

        if not is_resolved:
            warnings.append(
                f"Node '{node.get('name', node.get('id', ''))}' references "
                f"agenticWorkflowId '{child_id_str}' which is not in sub_agents"
            )

        await AgentRelationship.objects.acreate(
            parent_agent=root_agent,
            child_agent=child_agent,
            parent_agentic_workflow_id=root_agent.agentic_workflow_id,
            child_agentic_workflow_id=child_uuid,
            source_node_id=node.get('id', ''),
            source_node_name=node.get('name', ''),
            source_node_type=node.get('type', 'workflow'),
            relationship_type='sub_flow',
            config_inputs=config,
            agent_info={k: config[k] for k in ('agentId', 'agentName', 'agentVersion') if k in config},
            app_info={k: config[k] for k in ('appId',) if k in config},
            module_info={k: config[k] for k in ('moduleId',) if k in config},
            is_resolved=is_resolved,
            validation_message='' if is_resolved else f'Child workflow {child_id_str} not found in sub_agents',
        )
        relationships_created += 1

    return {
        'root_agent_id': str(root_agent.agentic_workflow_id),
        'sub_agent_ids': list(sub_agent_map.keys()),
        'relationship_count': relationships_created,
        'warnings': warnings,
        'parent_package_id': str(parent_package_id),
    }


async def import_single(agent_json: dict) -> dict:
    agent = await _save_agent(agent_json, is_root=False, parent_package_id=None)
    return {
        'agent_id': str(agent.agentic_workflow_id),
        'name': agent.name,
    }


async def _save_agent(agent_json: dict, is_root: bool, parent_package_id) -> AgentWorkflow:
    agentic_workflow_id = agent_json.get('agenticWorkflowId')
    if not agentic_workflow_id:
        agentic_workflow_id = str(uuid_lib.uuid4())
        agent_json = dict(agent_json)
        agent_json['agenticWorkflowId'] = agentic_workflow_id

    defaults = {
        'bpc': agent_json.get('bpc') or '',
        'name': agent_json.get('name') or '',
        'display_name': agent_json.get('displayName') or '',
        'description': agent_json.get('description') or '',
        'edit_as': agent_json.get('editAs') or '',
        'invocation_type': agent_json.get('invocationType') or '',
        'is_disabled': bool(agent_json.get('isDisabled', False)),
        'is_available_for_migration': bool(agent_json.get('isAvailableForMigration', False)),
        'enable_for_auto_invoke': bool(agent_json.get('enableForAutoInvoke', False)),
        'include_thoughts': bool(agent_json.get('includeThoughts', False)),
        'app_id': agent_json.get('appId') or '',
        'module_id': agent_json.get('moduleId') or '',
        'environment': agent_json.get('environment') or '',
        'version_label': str(agent_json.get('version') or ''),
        'is_root': is_root,
        'parent_package_id': parent_package_id,
        'nodes': agent_json.get('nodes') or [],
        'edges': agent_json.get('edges') or [],
        'variables': agent_json.get('variables') or {},
        'interface': agent_json.get('interface') or {},
        'skills': agent_json.get('skills') or [],
        'publish_channels': agent_json.get('publishChannels') or [],
        'security': agent_json.get('security') or {},
        'raw_json': agent_json,
    }
    agent_workflow, _ = await AgentWorkflow.objects.aupdate_or_create(
        agentic_workflow_id=agentic_workflow_id,
        defaults=defaults,
    )
    return agent_workflow
