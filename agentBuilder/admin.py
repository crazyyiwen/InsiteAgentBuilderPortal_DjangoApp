from django.contrib import admin

from agentBuilder.models import (
    AgentRelationship,
    AgentWorkflow,
    AgentWorkflowChip,
    NodeTypeDefinition,
    ToolDefinition,
    WorkflowSnapshot,
)


def _node_count(obj):
    return obj.node_count()


_node_count.short_description = 'Nodes'


def _edge_count(obj):
    return obj.edge_count()


_edge_count.short_description = 'Edges'


@admin.register(AgentWorkflow)
class AgentWorkflowAdmin(admin.ModelAdmin):
    list_display = [
        'agentic_workflow_id',
        'name',
        'display_name',
        'is_root',
        _node_count,
        _edge_count,
        'updated_at',
    ]
    list_filter = ['is_root', 'environment', 'is_disabled']
    search_fields = ['name', 'display_name', 'agentic_workflow_id']
    readonly_fields = ['id', 'created_at', 'updated_at']
    ordering = ['-updated_at']


@admin.register(AgentRelationship)
class AgentRelationshipAdmin(admin.ModelAdmin):
    list_display = [
        'parent_agentic_workflow_id',
        'child_agentic_workflow_id',
        'source_node_name',
        'is_resolved',
        'created_at',
    ]
    list_filter = ['is_resolved', 'relationship_type']
    search_fields = ['source_node_name', 'source_node_id']
    readonly_fields = ['id', 'created_at', 'updated_at']

@admin.register(AgentWorkflowChip)
class AgentWorkflowChipAdmin(admin.ModelAdmin):
    list_display = [
        'agentic_workflow_id',
        'name',
        'display_name',
        'description'
    ]
    search_fields = ['name', 'agentic_workflow_id']

@admin.register(WorkflowSnapshot)
class WorkflowSnapshotAdmin(admin.ModelAdmin):
    list_display = ['agent_workflow', 'comment', 'created_at']
    readonly_fields = ['id', 'created_at']
    ordering = ['-created_at']


@admin.register(NodeTypeDefinition)
class NodeTypeDefinitionAdmin(admin.ModelAdmin):
    list_display = ['type', 'label', 'sort_order', 'is_active']
    list_filter = ['is_active']
    search_fields = ['type', 'label']
    ordering = ['sort_order']
    readonly_fields = ['id']


@admin.register(ToolDefinition)
class ToolDefinitionAdmin(admin.ModelAdmin):
    list_display = ['name', 'title', 'tool_type', 'is_active', 'updated_at']
    list_filter = ['tool_type', 'is_active']
    search_fields = ['name', 'title']
    readonly_fields = ['id', 'created_at', 'updated_at']
