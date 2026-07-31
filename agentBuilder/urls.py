from django.urls import path

from agentBuilder import views

urlpatterns = [
    # Page
    path('', views.index, name='index'),

    # Agent list
    path('api/agents/', views.agent_list, name='agent-list'),

    # Import (must be before the uuid pattern to avoid routing ambiguity)
    path('api/agents/import-package/', views.import_package, name='import-package'),

    # Agent detail (GET + PUT)
    path('api/agents/<uuid:agentic_workflow_id>/', views.agent_detail, name='agent-detail'),

    # Relationships
    path('api/agents/<uuid:agentic_workflow_id>/relationships/', views.agent_relationships, name='agent-relationships'),

    # Export
    path('api/agents/<uuid:agentic_workflow_id>/export/', views.export_agent, name='export-agent'),
    path('api/agents/<uuid:agentic_workflow_id>/export-package/', views.export_agent_package, name='export-agent-package'),
    path('api/agents/<uuid:agentic_workflow_id>/export-debug/', views.export_agent_debug, name='export-agent-debug'),

    # Snapshot
    path('api/agents/<uuid:agentic_workflow_id>/snapshot/', views.create_snapshot, name='create-snapshot'),

    # Semantic embedding
    path('api/agents/<uuid:agentic_workflow_id>/embed/', views.embed_agent_view, name='embed-agent'),

    # Registry
    path('api/node-types/', views.node_types_list, name='node-types'),
    path('api/tools/', views.tools_list, name='tools-list'),

    # Workflow utilities
    path('api/workflows/validate/', views.validate_workflow_view, name='validate-workflow'),
    path('api/workflows/run-mock/', views.run_mock, name='run-mock'),
]
