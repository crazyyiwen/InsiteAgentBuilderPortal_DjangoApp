"""
Backend tests for InSite Agent Workflow Builder.

Run with:  python manage.py test agentBuilder

These tests use Django's TestCase (SQLite in-memory DB) and do not
require a live PostgreSQL connection.
"""

import uuid

from django.test import TestCase

from agentBuilder.models import AgentWorkflow, AgentRelationship
from agentBuilder.services.agent_importer import import_package
from agentBuilder.services.agent_exporter import export_package, export_single
from agentBuilder.services.workflow_validator import validate_workflow
from agentBuilder.services.node_registry import NODE_REGISTRY


# ── Fixtures ────────────────────────────────────────────────────────────────

def _make_agent(name='root', nodes=None, edges=None, extra=None):
    """Return a minimal agent JSON dict."""
    data = {
        'agenticWorkflowId': str(uuid.uuid4()),
        'name': name,
        'displayName': name.title(),
        'nodes': nodes or [],
        'edges': edges or [],
        'variables': {},
        'interface': {},
        'skills': [],
        'publishChannels': [],
        'security': {},
    }
    if extra:
        data.update(extra)
    return data


def _workflow_node(child_id, node_id=None):
    return {
        'id': node_id or str(uuid.uuid4()),
        'type': 'workflow',
        'name': 'sub_flow_1',
        'config': {'agenticWorkflowId': child_id},
        'position': {'x': 100, 'y': 100},
    }


# ── 1. Node registry ─────────────────────────────────────────────────────────

class NodeRegistryTests(TestCase):
    REQUIRED_TYPES = {
        'start', 'llm', 'agent', 'rule', 'script', 'variable',
        'workflow', 'http_request', 'human_input', 'approval',
        'output', 'note', 'tool',
    }

    def test_required_node_types_present(self):
        """Node registry must contain all required node types."""
        registered = set(NODE_REGISTRY.keys())
        missing = self.REQUIRED_TYPES - registered
        self.assertFalse(
            missing,
            f"Missing node types in registry: {missing}",
        )


# ── 2–5. Import package ────────────────────────────────────────────────────

class ImportPackageTests(TestCase):

    def test_import_creates_root_agent_workflow(self):
        """import_package creates an AgentWorkflow row for the root agent."""
        root = _make_agent('my-root')
        import_package(root)
        self.assertTrue(
            AgentWorkflow.objects.filter(
                agentic_workflow_id=root['agenticWorkflowId']
            ).exists()
        )

    def test_import_creates_child_agent_workflow_rows(self):
        """import_package creates AgentWorkflow rows for each sub_agent."""
        child1 = _make_agent('child-one')
        child2 = _make_agent('child-two')
        root   = _make_agent('root')
        import_package(root, sub_agents_json=[child1, child2])
        self.assertTrue(
            AgentWorkflow.objects.filter(
                agentic_workflow_id=child1['agenticWorkflowId']
            ).exists()
        )
        self.assertTrue(
            AgentWorkflow.objects.filter(
                agentic_workflow_id=child2['agenticWorkflowId']
            ).exists()
        )

    def test_import_saves_root_nodes(self):
        """import_package stores the root agent's nodes in AgentWorkflow.nodes."""
        nodes = [
            {'id': 'n1', 'type': 'start', 'name': 'start_1',
             'position': {'x': 0, 'y': 0}, 'config': {}},
            {'id': 'n2', 'type': 'llm',   'name': 'llm_1',
             'position': {'x': 200, 'y': 0}, 'config': {}},
        ]
        root = _make_agent('root', nodes=nodes)
        import_package(root)
        agent = AgentWorkflow.objects.get(agentic_workflow_id=root['agenticWorkflowId'])
        self.assertEqual(len(agent.nodes), 2)
        self.assertEqual(agent.nodes[0]['id'], 'n1')

    def test_import_saves_root_edges(self):
        """import_package stores the root agent's edges in AgentWorkflow.edges."""
        edges = [
            {'id': 'e1', 'source': 'n1', 'target': 'n2',
             'sourceHandle': None, 'targetHandle': None},
        ]
        root = _make_agent('root', edges=edges)
        import_package(root)
        agent = AgentWorkflow.objects.get(agentic_workflow_id=root['agenticWorkflowId'])
        self.assertEqual(len(agent.edges), 1)
        self.assertEqual(agent.edges[0]['id'], 'e1')

    def test_import_saves_child_nodes_and_edges(self):
        """import_package saves each child agent's own nodes and edges."""
        child_nodes = [{'id': 'cn1', 'type': 'start', 'name': 'start_1',
                        'position': {'x': 0, 'y': 0}, 'config': {}}]
        child_edges = [{'id': 'ce1', 'source': 'cn1', 'target': 'cn1',
                        'sourceHandle': None, 'targetHandle': None}]
        child = _make_agent('child', nodes=child_nodes, edges=child_edges)
        root  = _make_agent('root')
        import_package(root, sub_agents_json=[child])
        saved = AgentWorkflow.objects.get(agentic_workflow_id=child['agenticWorkflowId'])
        self.assertEqual(len(saved.nodes), 1)
        self.assertEqual(len(saved.edges), 1)


# ── 6–7. Relationship resolver ────────────────────────────────────────────

class RelationshipResolverTests(TestCase):

    def test_resolved_relationship_links_child(self):
        """workflow node config.agenticWorkflowId is resolved to child agent."""
        child = _make_agent('child')
        node  = _workflow_node(child['agenticWorkflowId'])
        root  = _make_agent('root', nodes=[node])
        import_package(root, sub_agents_json=[child])

        rel = AgentRelationship.objects.filter(
            source_node_id=node['id'],
        ).first()
        self.assertIsNotNone(rel)
        self.assertTrue(rel.is_resolved)
        self.assertEqual(str(rel.child_agentic_workflow_id), child['agenticWorkflowId'])

    def test_unresolved_relationship_for_missing_child(self):
        """Workflow node referencing absent child creates unresolved relationship."""
        missing_id = str(uuid.uuid4())
        node = _workflow_node(missing_id)
        root = _make_agent('root', nodes=[node])
        result = import_package(root, sub_agents_json=[])
        self.assertGreater(len(result['warnings']), 0)
        rel = AgentRelationship.objects.filter(source_node_id=node['id']).first()
        self.assertIsNotNone(rel)
        self.assertFalse(rel.is_resolved)


# ── 8–10. Workflow validator ──────────────────────────────────────────────

class WorkflowValidatorTests(TestCase):

    def test_detects_bad_edge_source_node(self):
        """Validator warns when edge source does not match any node id."""
        agent_json = _make_agent('test', nodes=[
            {'id': 'n1', 'type': 'start', 'name': 'start_1',
             'position': {'x': 0, 'y': 0}, 'config': {}},
        ], edges=[
            {'id': 'e1', 'source': 'NONEXISTENT', 'target': 'n1',
             'sourceHandle': None},
        ])
        result = validate_workflow(agent_json)
        combined = result['errors'] + result['warnings']
        self.assertTrue(
            any('NONEXISTENT' in m for m in combined),
            "Validator should flag unknown edge source node",
        )

    def test_detects_duplicate_node_ids(self):
        """Validator errors on duplicate node ids."""
        node = {'id': 'dup', 'type': 'start', 'name': 'start_1',
                'position': {'x': 0, 'y': 0}, 'config': {}}
        agent_json = _make_agent('test', nodes=[node, dict(node)])
        result = validate_workflow(agent_json)
        self.assertTrue(
            any('Duplicate node id' in e for e in result['errors']),
            "Validator should report duplicate node id",
        )

    def test_valid_workflow_returns_valid_true(self):
        """A well-formed workflow returns valid=True with no errors."""
        nodes = [
            {'id': 'n1', 'type': 'start', 'name': 'start_1',
             'position': {'x': 0, 'y': 0}, 'config': {}},
            {'id': 'n2', 'type': 'llm',   'name': 'llm_1',
             'position': {'x': 200, 'y': 0}, 'config': {'model': 'gpt-4'}},
        ]
        edges = [
            {'id': 'e1', 'source': 'n1', 'target': 'n2', 'sourceHandle': None},
        ]
        agent_json = _make_agent('good', nodes=nodes, edges=edges)
        result = validate_workflow(agent_json)
        self.assertTrue(result['valid'])
        self.assertEqual(result['errors'], [])


# ── 11–12. Export ─────────────────────────────────────────────────────────

class ExportTests(TestCase):

    def test_export_package_returns_agent_and_sub_agents(self):
        """export_package returns agent + sub_agents keys."""
        child = _make_agent('child')
        node  = _workflow_node(child['agenticWorkflowId'])
        root  = _make_agent('root', nodes=[node])
        import_package(root, sub_agents_json=[child])

        pkg = export_package(root['agenticWorkflowId'])
        self.assertIn('agent', pkg)
        self.assertIn('sub_agents', pkg)
        self.assertEqual(len(pkg['sub_agents']), 1)

    def test_export_uses_current_nodes_not_stale_raw_json(self):
        """export_single reflects live AgentWorkflow.nodes, not stale raw_json nodes."""
        root = _make_agent('root', nodes=[
            {'id': 'n1', 'type': 'start', 'name': 'start_1',
             'position': {'x': 0, 'y': 0}, 'config': {}},
        ])
        import_package(root)

        # Mutate nodes directly on the model (simulates a UI save)
        agent = AgentWorkflow.objects.get(agentic_workflow_id=root['agenticWorkflowId'])
        agent.nodes = [
            {'id': 'n1', 'type': 'start', 'name': 'start_1',
             'position': {'x': 0, 'y': 0}, 'config': {}},
            {'id': 'n2', 'type': 'llm', 'name': 'llm_1',
             'position': {'x': 200, 'y': 0}, 'config': {'model': 'gpt-4'}},
        ]
        agent.save()

        exported = export_single(root['agenticWorkflowId'])
        self.assertEqual(len(exported['nodes']), 2,
                         "Export must use current AgentWorkflow.nodes, not stale raw_json")


# ── 13–14. Save / load round-trip ─────────────────────────────────────────

class SaveLoadRoundTripTests(TestCase):

    def test_save_load_preserves_raw_json_keys(self):
        """Unknown/extra top-level keys in raw_json are preserved on export."""
        root = _make_agent('root', extra={
            'originalBpc': 'BPC-001',
            'freezeRelease': True,
            'createdBy': 'test-user',
        })
        import_package(root)
        exported = export_single(root['agenticWorkflowId'])
        self.assertEqual(exported.get('originalBpc'), 'BPC-001')
        self.assertEqual(exported.get('freezeRelease'), True)
        self.assertEqual(exported.get('createdBy'), 'test-user')

    def test_save_load_updates_nodes_and_edges(self):
        """After saving updated nodes/edges, export reflects the changes."""
        root = _make_agent('root')
        import_package(root)

        new_nodes = [
            {'id': 'na', 'type': 'start', 'name': 'start_1',
             'position': {'x': 10, 'y': 20}, 'config': {}},
        ]
        new_edges = [
            {'id': 'ea', 'source': 'na', 'target': 'na',
             'sourceHandle': None, 'targetHandle': None},
        ]
        agent = AgentWorkflow.objects.get(agentic_workflow_id=root['agenticWorkflowId'])
        agent.nodes = new_nodes
        agent.edges = new_edges
        raw = dict(agent.raw_json)
        raw['nodes'] = new_nodes
        raw['edges'] = new_edges
        agent.raw_json = raw
        agent.save()

        exported = export_single(root['agenticWorkflowId'])
        self.assertEqual(len(exported['nodes']), 1)
        self.assertEqual(exported['nodes'][0]['id'], 'na')
        self.assertEqual(len(exported['edges']), 1)
        self.assertEqual(exported['edges'][0]['id'], 'ea')
