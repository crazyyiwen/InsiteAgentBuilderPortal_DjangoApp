/* workflow_store.js — front-end state for the workflow builder */

const WorkflowStore = (() => {
  let state = {
    currentAgent: null,
    currentAgenticWorkflowId: null,
    rootAgenticWorkflowId: null,
    allAgentsById: {},        // agenticWorkflowId -> agent JSON
    relationshipMap: null,    // from /api/agents/<id>/relationships/
    nodeRegistry: [],         // from /api/node-types/
    selectedNodeId: null,
    selectedEdgeId: null,
    zoom: 1,
    panX: 0,
    panY: 0,
    isReadOnly: false,
    isDirty: false,
  };

  // ── Internal helpers ────────────────────────────────────────

  function _nextId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function _nodeIndex(nodeId) {
    return state.currentAgent.nodes.findIndex(n => n.id === nodeId);
  }

  // ── Public API ──────────────────────────────────────────────

  return {

    // ── Bootstrap ──────────────────────────────────────────────

    setNodeRegistry(types) {
      state.nodeRegistry = types;
    },

    getNodeRegistry() { return state.nodeRegistry; },

    getNodeTypeDef(type) {
      return state.nodeRegistry.find(t => t.type === type) || null;
    },

    // ── Load package / agent ───────────────────────────────────

    loadAgentPackage(importResponse, agentsByIdMap) {
      // agentsByIdMap: { [agenticWorkflowId]: fullAgentJson }
      state.allAgentsById = agentsByIdMap;
      state.rootAgenticWorkflowId = importResponse.root_agent_id;
      const root = agentsByIdMap[importResponse.root_agent_id];
      if (root) this.loadAgent(root);
    },

    loadAgent(agentJson) {
      state.currentAgent = {
        agenticWorkflowId: agentJson.agenticWorkflowId,
        name:              agentJson.name              || '',
        displayName:       agentJson.displayName       || '',
        description:       agentJson.description       || '',
        bpc:               agentJson.bpc               || '',
        editAs:            agentJson.editAs            || '',
        invocationType:    agentJson.invocationType    || '',
        isDisabled:             !!agentJson.isDisabled,
        isAvailableForMigration:!!agentJson.isAvailableForMigration,
        enableForAutoInvoke:    !!agentJson.enableForAutoInvoke,
        includeThoughts:        !!agentJson.includeThoughts,
        nodes:          JSON.parse(JSON.stringify(agentJson.nodes || [])).map(n => { delete n.data; return n; }),
        edges:          JSON.parse(JSON.stringify(agentJson.edges          || [])),
        variables:      agentJson.variables      || {},
        interface:      agentJson.interface      || {},
        skills:         agentJson.skills         || [],
        publishChannels:agentJson.publishChannels|| [],
        security:       agentJson.security       || {},
        rawJson:        JSON.parse(JSON.stringify(agentJson)),
        semanticSearchEnabled: !!agentJson.semanticSearchEnabled,
        semanticDomain:        agentJson.semanticDomain   || '',
        semanticKeywords:      agentJson.semanticKeywords || '',
        semanticUseCases:      agentJson.semanticUseCases || '',
        systemParams:          Array.isArray(agentJson.systemParams) ? agentJson.systemParams : [],
      };
      state.currentAgenticWorkflowId = agentJson.agenticWorkflowId;
      state.selectedNodeId = null;
      state.selectedEdgeId = null;
      state.isDirty = false;
      // Also cache in allAgentsById
      state.allAgentsById[agentJson.agenticWorkflowId] = agentJson;
    },

    registerAgent(agentJson) {
      state.allAgentsById[agentJson.agenticWorkflowId] = agentJson;
    },

    setRelationshipMap(map) {
      state.relationshipMap = map;
    },

    setRootId(id) {
      state.rootAgenticWorkflowId = id;
    },

    // ── Getters ────────────────────────────────────────────────

    getCurrentAgent() { return state.currentAgent; },

    getRootAgent() {
      return state.allAgentsById[state.rootAgenticWorkflowId] || null;
    },

    getAllAgents() {
      return Object.values(state.allAgentsById);
    },

    getAgentById(agenticWorkflowId) {
      return state.allAgentsById[agenticWorkflowId] || null;
    },

    getRelationshipMap() { return state.relationshipMap; },

    isCurrentRoot() {
      return state.currentAgenticWorkflowId === state.rootAgenticWorkflowId;
    },

    getRootId() { return state.rootAgenticWorkflowId; },

    getCurrentId() { return state.currentAgenticWorkflowId; },

    getChildAgents(parentAgenticWorkflowId) {
      if (!state.relationshipMap) return [];
      return (state.relationshipMap.resolved || []).map(r => ({
        rel: r,
        agent: state.allAgentsById[r.childAgent?.agenticWorkflowId] || null,
      }));
    },

    getRelationshipForWorkflowNode(nodeId) {
      if (!state.relationshipMap) return null;
      const all = [
        ...(state.relationshipMap.resolved || []),
        ...(state.relationshipMap.unresolved || []),
      ];
      return all.find(r => r.sourceNodeId === nodeId) || null;
    },

    // Resolve child agent displayName for a workflow node
    resolveChildForNode(node) {
      if (node.type !== 'workflow') return null;
      const childId = node.config && node.config.agenticWorkflowId;
      if (!childId) return null;
      return state.allAgentsById[childId] || null;
    },

    // ── Node CRUD ──────────────────────────────────────────────

    initEmptyAgentWorkflow() {
      state.currentAgent = {
        agenticWorkflowId:       crypto.randomUUID(),
        name:                    'new-workflow',
        displayName:             'New Workflow',
        description:             '',
        bpc:                     '',
        editAs:                  '',
        invocationType:          '',
        isDisabled:              false,
        isAvailableForMigration: false,
        enableForAutoInvoke:     false,
        includeThoughts:         false,
        nodes:          [],
        edges:          [],
        variables:      {},
        interface:      {},
        skills:         [],
        publishChannels:[],
        security:       {},
        rawJson:        {},
        semanticSearchEnabled: false,
        semanticDomain:        '',
        semanticKeywords:      '',
        semanticUseCases:      '',
        systemParams:          [],
      };
      state.currentAgenticWorkflowId = state.currentAgent.agenticWorkflowId;
      state.isDirty = false;
    },

    addNode(type, x, y) {
      const def    = this.getNodeTypeDef(type);
      const id     = _nextId(type);
      const prefix = def ? def.defaultNamePrefix : type;

      // Auto-increment name so siblings are llm_1, llm_2, etc.
      const existing = new Set(state.currentAgent.nodes.map(n => n.name));
      let counter = 1;
      let candidateName = `${prefix}_${counter}`;
      while (existing.has(candidateName)) { counter++; candidateName = `${prefix}_${counter}`; }

      const node = {
        id,
        type,
        name: candidateName,
        description: '',
        position: { x, y },
        positionAbsolute: { x, y },
        config: def ? JSON.parse(JSON.stringify(def.defaultConfig || {})) : {},
        properties: {},
        variableUpdates: [],
        selected: false,
        dragging: false,
        deletable: true,
        width: 200,
        height: 80,
        style: {},
      };
      state.currentAgent.nodes.push(node);
      state.isDirty = true;
      return node;
    },

    getNode(nodeId) {
      if (!state.currentAgent) return null;
      return state.currentAgent.nodes.find(n => n.id === nodeId) || null;
    },

    updateNode(nodeId, patch) {
      const idx = _nodeIndex(nodeId);
      if (idx === -1) return;
      const node = state.currentAgent.nodes[idx];
      // Deep merge patch keys
      Object.assign(node, patch);
      if (patch.config) node.config = Object.assign({}, node.config, patch.config);
      state.isDirty = true;
    },

    deleteNode(nodeId) {
      const idx = _nodeIndex(nodeId);
      if (idx === -1) return;
      state.currentAgent.nodes.splice(idx, 1);
      // Remove all edges connected to this node
      state.currentAgent.edges = state.currentAgent.edges.filter(
        e => e.source !== nodeId && e.target !== nodeId
      );
      if (state.selectedNodeId === nodeId) state.selectedNodeId = null;
      state.isDirty = true;
    },

    // ── Edge CRUD ──────────────────────────────────────────────

    addEdge(sourceId, sourceHandle, targetId, targetHandle) {
      // Prevent duplicate
      const exists = state.currentAgent.edges.some(
        e => e.source === sourceId && e.target === targetId &&
             e.sourceHandle === (sourceHandle || null) &&
             e.targetHandle === (targetHandle || null)
      );
      if (exists) return null;

      const sourceNode = state.currentAgent.nodes.find(n => n.id === sourceId);
      const targetNode = state.currentAgent.nodes.find(n => n.id === targetId);

      const edge = {
        id: _nextId('edge'),
        source: sourceId,
        target: targetId,
        sourceHandle: sourceHandle || null,
        targetHandle: targetHandle || null,
        type: 'default',
        data: {
          sourceType: sourceNode ? sourceNode.type : null,
          targetType: targetNode ? targetNode.type : null,
        },
        style: { strokeWidth: 3 },
        selected: false,
        deletable: true,
      };
      state.currentAgent.edges.push(edge);
      state.isDirty = true;
      return edge;
    },

    updateEdge(edgeId, patch) {
      const edge = state.currentAgent.edges.find(e => e.id === edgeId);
      if (edge) { Object.assign(edge, patch); state.isDirty = true; }
    },

    deleteEdge(edgeId) {
      state.currentAgent.edges = state.currentAgent.edges.filter(e => e.id !== edgeId);
      if (state.selectedEdgeId === edgeId) state.selectedEdgeId = null;
      state.isDirty = true;
    },

    // ── Selection ──────────────────────────────────────────────

    selectNode(nodeId) {
      state.selectedNodeId = nodeId;
      state.selectedEdgeId = null;
      // Update selected flag on nodes
      (state.currentAgent.nodes || []).forEach(n => { n.selected = n.id === nodeId; });
    },

    selectEdge(edgeId) {
      state.selectedEdgeId = edgeId;
      state.selectedNodeId = null;
    },

    clearSelection() {
      state.selectedNodeId = null;
      state.selectedEdgeId = null;
      (state.currentAgent.nodes || []).forEach(n => { n.selected = false; });
    },

    getSelectedNode() {
      if (!state.selectedNodeId || !state.currentAgent) return null;
      return state.currentAgent.nodes.find(n => n.id === state.selectedNodeId) || null;
    },

    getSelectedEdge() {
      if (!state.selectedEdgeId || !state.currentAgent) return null;
      return state.currentAgent.edges.find(e => e.id === state.selectedEdgeId) || null;
    },

    // ── Viewport ───────────────────────────────────────────────

    setZoom(z) { state.zoom = Math.max(0.2, Math.min(2, z)); },
    getZoom()  { return state.zoom; },
    setPan(x, y) { state.panX = x; state.panY = y; },
    getPan()   { return { x: state.panX, y: state.panY }; },

    // ── Dirty / read-only ──────────────────────────────────────

    markDirty()     { state.isDirty = true; },
    markClean()     { state.isDirty = false; },
    isDirtyState()  { return state.isDirty; },
    setReadOnly(v)  { state.isReadOnly = v; },
    isReadOnlyState(){ return state.isReadOnly; },

    // ── Serialisation ──────────────────────────────────────────

    // ── Path-based node update ─────────────────────────────────
    updateNodePath(nodeId, dotPath, value) {
      const idx = _nodeIndex(nodeId);
      if (idx === -1) return;
      const node = state.currentAgent.nodes[idx];
      const keys = dotPath.split('.');
      let cur = node;
      for (let i = 0; i < keys.length - 1; i++) {
        const k = keys[i];
        if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {};
        cur = cur[k];
      }
      cur[keys[keys.length - 1]] = value;
      state.isDirty = true;
    },

    // ── Serialisation ──────────────────────────────────────────

    toCurrentAgentJson() {
      if (!state.currentAgent) return null;
      const a   = state.currentAgent;
      const out = JSON.parse(JSON.stringify(a.rawJson || {}));
      // Always include the canonical ID so the PUT body is self-consistent
      out.agenticWorkflowId = a.agenticWorkflowId;
      // First-class workflow fields
      out.nodes           = JSON.parse(JSON.stringify(a.nodes));
      out.edges           = JSON.parse(JSON.stringify(a.edges));
      out.variables       = a.variables;
      out.interface       = a.interface;
      out.skills          = a.skills;
      out.publishChannels = a.publishChannels;
      out.security        = a.security;
      // Agent metadata (updated in panel)
      out.name                     = a.name;
      out.displayName              = a.displayName;
      out.description              = a.description;
      out.bpc                      = a.bpc;
      out.editAs                   = a.editAs;
      out.invocationType           = a.invocationType;
      out.isDisabled               = a.isDisabled;
      out.isAvailableForMigration  = a.isAvailableForMigration;
      out.enableForAutoInvoke      = a.enableForAutoInvoke;
      out.includeThoughts          = a.includeThoughts;
      out.semanticSearchEnabled    = a.semanticSearchEnabled;
      out.semanticDomain           = a.semanticDomain;
      out.semanticKeywords         = a.semanticKeywords;
      out.semanticUseCases         = a.semanticUseCases;
      out.systemParams             = a.systemParams || [];
      return out;
    },
  };
})();
