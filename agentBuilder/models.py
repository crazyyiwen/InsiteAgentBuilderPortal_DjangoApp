import uuid
from django.db import models


class AgentWorkflow(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    agentic_workflow_id = models.UUIDField(unique=True, db_index=True)

    bpc = models.CharField(max_length=100, blank=True)
    name = models.CharField(max_length=255)
    display_name = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    edit_as = models.CharField(max_length=100, blank=True)
    invocation_type = models.CharField(max_length=100, blank=True)

    is_disabled = models.BooleanField(default=False)
    is_available_for_migration = models.BooleanField(default=False)
    enable_for_auto_invoke = models.BooleanField(default=False)
    include_thoughts = models.BooleanField(default=False)

    app_id = models.CharField(max_length=255, blank=True)
    module_id = models.CharField(max_length=255, blank=True)
    environment = models.CharField(max_length=100, blank=True)
    version_label = models.CharField(max_length=100, blank=True)

    is_root = models.BooleanField(default=False)
    parent_package_id = models.UUIDField(null=True, blank=True, db_index=True)

    # First-class editable canvas fields
    nodes = models.JSONField(default=list, blank=True)
    edges = models.JSONField(default=list, blank=True)

    # Other extracted top-level agent fields
    variables = models.JSONField(default=dict, blank=True)
    interface = models.JSONField(default=dict, blank=True)
    skills = models.JSONField(default=list, blank=True)
    publish_channels = models.JSONField(default=list, blank=True)
    security = models.JSONField(default=dict, blank=True)

    # Full JSON preservation for round-trip export
    raw_json = models.JSONField(default=dict, blank=True)

    # Semantic search configuration
    semantic_search_enabled = models.BooleanField(default=False)
    semantic_domain         = models.CharField(max_length=100, blank=True, default='')
    semantic_keywords       = models.TextField(blank=True, default='')
    semantic_use_cases      = models.TextField(blank=True, default='')

    # Vector embedding (1024-dim Cohere Embed v3 via AWS Bedrock, stored as JSON array)
    embedding_vector     = models.JSONField(null=True, blank=True)
    embedding_text       = models.TextField(blank=True, default='')
    embedding_updated_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Agent Workflow'
        verbose_name_plural = 'Agent Workflows'
        ordering = ['-updated_at']

    def __str__(self):
        return f"{self.display_name or self.name} ({self.agentic_workflow_id})"

    def node_count(self):
        return len(self.nodes) if self.nodes else 0

    def edge_count(self):
        return len(self.edges) if self.edges else 0


class AgentRelationship(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    parent_agent = models.ForeignKey(
        AgentWorkflow,
        on_delete=models.CASCADE,
        related_name='child_relationships',
    )
    child_agent = models.ForeignKey(
        AgentWorkflow,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='parent_relationships',
    )

    parent_agentic_workflow_id = models.UUIDField()
    child_agentic_workflow_id = models.UUIDField()

    source_node_id = models.CharField(max_length=255)
    source_node_name = models.CharField(max_length=255, blank=True)
    source_node_type = models.CharField(max_length=100, default='workflow')
    relationship_type = models.CharField(max_length=100, default='sub_flow')

    config_inputs = models.JSONField(default=dict, blank=True)
    agent_info = models.JSONField(default=dict, blank=True)
    app_info = models.JSONField(default=dict, blank=True)
    module_info = models.JSONField(default=dict, blank=True)

    is_resolved = models.BooleanField(default=False)
    validation_message = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Agent Relationship'
        verbose_name_plural = 'Agent Relationships'

    def __str__(self):
        status = 'resolved' if self.is_resolved else 'unresolved'
        return (
            f"{self.parent_agentic_workflow_id} -> "
            f"{self.child_agentic_workflow_id} [{status}]"
        )
    
class AgentWorkflowChip(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    agentic_workflow_id = models.UUIDField(unique=True, db_index=True)

    bpc = models.CharField(max_length=100, blank=True)
    name = models.CharField(max_length=255)
    display_name = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    is_disabled =  models.BooleanField(default=False)
    class Meta:
        verbose_name = 'Agent workflow chip'
        verbose_name_plural = 'Agent workflow chip'

    def __str__(self):
        return f"{self.title or self.name} ({self.tool_type})"



class WorkflowSnapshot(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    agent_workflow = models.ForeignKey(
        AgentWorkflow,
        on_delete=models.CASCADE,
        related_name='snapshots',
    )
    snapshot_json = models.JSONField()
    comment = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'Workflow Snapshot'
        verbose_name_plural = 'Workflow Snapshots'
        ordering = ['-created_at']

    def __str__(self):
        return f"Snapshot of {self.agent_workflow.name} at {self.created_at}"


class NodeTypeDefinition(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    type = models.CharField(max_length=100, unique=True)
    label = models.CharField(max_length=255)
    icon = models.CharField(max_length=100, blank=True)
    color = models.CharField(max_length=50, blank=True)
    description = models.TextField(blank=True)
    default_name_prefix = models.CharField(max_length=100, blank=True)
    default_config = models.JSONField(default=dict, blank=True)
    handles = models.JSONField(default=dict, blank=True)
    form_schema = models.JSONField(default=dict, blank=True)
    output_schema = models.JSONField(default=dict, blank=True)
    validation_schema = models.JSONField(default=dict, blank=True)
    sort_order = models.IntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        verbose_name = 'Node Type Definition'
        verbose_name_plural = 'Node Type Definitions'
        ordering = ['sort_order']

    def __str__(self):
        return f"{self.label} ({self.type})"


class ToolDefinition(models.Model):
    TOOL_TYPE_CHOICES = [
        ('function', 'Function'),
        ('handoff', 'Handoff'),
        ('ui_view', 'UI View'),
        ('mcp', 'MCP'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255)
    title = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    tool_type = models.CharField(max_length=50, choices=TOOL_TYPE_CHOICES, default='function')
    schema = models.JSONField(default=dict, blank=True)
    default_config = models.JSONField(default=dict, blank=True)
    is_active = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Tool Definition'
        verbose_name_plural = 'Tool Definitions'

    def __str__(self):
        return f"{self.title or self.name} ({self.tool_type})"
