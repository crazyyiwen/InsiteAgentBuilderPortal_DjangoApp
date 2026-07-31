/* workflow_api.js — thin jQuery AJAX wrapper for the backend API */

const WorkflowAPI = (() => {
  // Respect the URL prefix injected by the Django template (e.g. /agent-workflow-builder).
  // Falls back to '' so the file still works if served from the root.
  const BASE = (window.WORKFLOW_API_BASE || '').replace(/\/$/, '');

  function csrfToken() {
    const m = document.cookie.match(/csrftoken=([^;]+)/);
    return m ? m[1] : '';
  }

  function json(method, url, data) {
    return $.ajax({
      method, url,
      contentType: 'application/json',
      data: data ? JSON.stringify(data) : undefined,
      headers: { 'X-CSRFToken': csrfToken() },
    });
  }

  return {
    getNodeTypes() {
      return $.get(`${BASE}/api/node-types/`);
    },

    getTools() {
      return $.get(`${BASE}/api/tools/`);
    },

    listAgents() {
      return $.get(`${BASE}/api/agents/`);
    },

    loadAgent(agenticWorkflowId) {
      return $.get(`${BASE}/api/agents/${agenticWorkflowId}/`);
    },

    saveAgent(agenticWorkflowId, agentJson) {
      return json('PUT', `${BASE}/api/agents/${agenticWorkflowId}/`, agentJson);
    },

    importAgentPackage(agentFile, subAgentsFile) {
      const fd = new FormData();
      fd.append('agent_file', agentFile);
      if (subAgentsFile) fd.append('sub_agents_file', subAgentsFile);
      return $.ajax({
        method: 'POST',
        url: `${BASE}/api/agents/import-package/`,
        data: fd,
        processData: false,
        contentType: false,
        headers: { 'X-CSRFToken': csrfToken() },
      });
    },

    getRelationships(agenticWorkflowId) {
      return $.get(`${BASE}/api/agents/${agenticWorkflowId}/relationships/`);
    },

    exportAgent(agenticWorkflowId) {
      return $.get(`${BASE}/api/agents/${agenticWorkflowId}/export/`);
    },

    exportPackage(rootAgenticWorkflowId) {
      return $.get(`${BASE}/api/agents/${rootAgenticWorkflowId}/export-package/`);
    },

    exportDebugPackage(rootAgenticWorkflowId) {
      return $.get(`${BASE}/api/agents/${rootAgenticWorkflowId}/export-debug/`);
    },

    validateWorkflow(agentJson) {
      return json('POST', `${BASE}/api/workflows/validate/`, agentJson);
    },

    runMockWorkflow(agentJson) {
      return json('POST', `${BASE}/api/workflows/run-mock/`, agentJson);
    },

    createSnapshot(agenticWorkflowId, comment) {
      return json('POST', `${BASE}/api/agents/${agenticWorkflowId}/snapshot/`, { comment });
    },

    embedAgent(agenticWorkflowId) {
      return json('POST', `${BASE}/api/agents/${agenticWorkflowId}/embed/`, {});
    },
  };
})();
