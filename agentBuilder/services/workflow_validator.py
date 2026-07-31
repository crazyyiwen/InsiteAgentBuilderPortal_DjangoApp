async def validate_workflow(agent_json: dict) -> dict:
    """
    Validate an agent workflow JSON object.

    Returns:
        {valid, errors, warnings, node_count, edge_count}
    """
    errors = []
    warnings = []

    # ── Agent-level checks ────────────────────────────────────────────────
    if not agent_json.get('agenticWorkflowId'):
        errors.append('Missing required field: agenticWorkflowId')
    if not agent_json.get('name'):
        warnings.append('Agent name is empty')

    nodes = agent_json.get('nodes') or []
    edges = agent_json.get('edges') or []

    if not nodes:
        warnings.append('Workflow has no nodes')

    # ── Node checks ───────────────────────────────────────────────────────
    node_ids   = set()
    node_names = {}   # name -> id (for duplicate detection)

    for node in nodes:
        node_id   = node.get('id')
        node_name = node.get('name', '')
        node_type = node.get('type', '')
        config    = node.get('config') or {}
        label     = f"'{node_name or node_id}'"

        if not node_id:
            errors.append('A node is missing its id field')
            continue
        if node_id in node_ids:
            errors.append(f'Duplicate node id: {node_id}')
        node_ids.add(node_id)

        if node_name:
            if node_name in node_names:
                warnings.append(
                    f'Duplicate node name: {node_name} '
                    f'(ids: {node_names[node_name]} and {node_id})'
                )
            node_names[node_name] = node_id

        if not node_type:
            errors.append(f'Node {label} is missing its type field')
            continue

        # Type-specific checks
        if node_type in ('llm', 'agent'):
            if not config.get('model'):
                warnings.append(f'Node {label} ({node_type}): model is not configured')

        elif node_type == 'workflow':
            if not config.get('agenticWorkflowId'):
                warnings.append(f'Sub Flow node {label}: child workflow ID is not configured')

        elif node_type == 'rule':
            rules = config.get('rules') or []
            if not rules:
                warnings.append(f'Rule node {label}: no rule branches defined')
            else:
                for r in rules:
                    if not r.get('ruleId'):
                        warnings.append(f'Rule node {label}: a branch is missing ruleId')

        elif node_type == 'variable':
            updates = config.get('updates') or []
            for upd in updates:
                if not upd.get('path'):
                    warnings.append(
                        f'Variable node {label}: an update entry is missing variable path'
                    )

        elif node_type == 'output':
            mappings = config.get('outputMapping') or []
            if not mappings:
                warnings.append(f'Output node {label}: no output mappings defined')

        elif node_type == 'tool':
            if not config.get('toolName'):
                errors.append(f'Tool node {label}: toolName is required')
            if config.get('toolType') == 'handoff' and not config.get('handoffTarget'):
                warnings.append(f'Tool node {label}: handoff type requires a handoffTarget')

    # ── Build rule-node handle set for edge validation ────────────────────
    rule_handles = {}    # node_id -> set of valid sourceHandle values
    for node in nodes:
        if node.get('type') == 'rule':
            rules = (node.get('config') or {}).get('rules') or []
            rule_handles[node['id']] = {r['ruleId'] for r in rules if r.get('ruleId')}

    # ── Edge checks ───────────────────────────────────────────────────────
    seen_edge_ids = set()

    for edge in edges:
        edge_id       = edge.get('id', '')
        source        = edge.get('source')
        target        = edge.get('target')
        source_handle = edge.get('sourceHandle')

        if edge_id:
            if edge_id in seen_edge_ids:
                warnings.append(f'Duplicate edge id: {edge_id}')
            seen_edge_ids.add(edge_id)

        if source and source not in node_ids:
            warnings.append(f'Edge {edge_id!r}: source node {source!r} not found in nodes')
        if target and target not in node_ids:
            warnings.append(f'Edge {edge_id!r}: target node {target!r} not found in nodes')

        # Rule node: sourceHandle must match a defined ruleId
        if source and source in rule_handles:
            valid = rule_handles[source]
            if source_handle and valid and source_handle not in valid:
                warnings.append(
                    f"Edge {edge_id!r}: sourceHandle {source_handle!r} "
                    f"not found in Rule node {source!r} rule IDs"
                )

    return {
        'valid': len(errors) == 0,
        'errors': errors,
        'warnings': warnings,
        'node_count': len(nodes),
        'edge_count': len(edges),
    }
