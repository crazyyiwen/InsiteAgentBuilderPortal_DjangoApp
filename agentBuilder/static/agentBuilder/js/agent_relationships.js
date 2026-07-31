/* agent_relationships.js — Agent Explorer rendering + Relationship Map modal */

const AgentRelationships = (() => {

  // ── Agent Explorer ──────────────────────────────────────────

  function buildExplorer($container) {
    $container.empty();
    const map  = WorkflowStore.getRelationshipMap();
    const root = WorkflowStore.getRootAgent();

    if (!root && !map) {
      $container.html('<div class="p-3 text-muted" style="font-size:11px">No agents loaded. Import a package to begin.</div>');
      return;
    }

    // Root agent row
    if (root) {
      $container.append(_agentRow(root, 'root'));
    }

    // Resolved children
    if (map && map.resolved) {
      map.resolved.forEach(rel => {
        const child = rel.childAgent
          ? WorkflowStore.getAgentById(rel.childAgent.agenticWorkflowId)
          : null;
        if (child) $container.append(_agentRow(child, 'sub'));
      });
    }

    // Unresolved / missing references
    if (map && map.unresolved && map.unresolved.length) {
      $container.append('<div class="sidebar-section-header" style="margin-top:4px">Missing References</div>');
      map.unresolved.forEach(rel => {
        $container.append(_missingRow(rel));
      });
    }

    // Unreferenced sub-agents
    if (map && map.unreferencedSubAgents && map.unreferencedSubAgents.length) {
      $container.append('<div class="sidebar-section-header" style="margin-top:4px">Unreferenced</div>');
      map.unreferencedSubAgents.forEach(a => {
        const agent = WorkflowStore.getAgentById(a.agenticWorkflowId);
        if (agent) $container.append(_agentRow(agent, 'unref'));
      });
    }

    // Mark active
    _refreshActive($container);

    // Click handler
    $container.off('click', '.agent-item').on('click', '.agent-item', function () {
      const wfId = $(this).data('wfid');
      if (wfId) $(document).trigger('load-agent', [wfId]);
    });
  }

  function _agentRow(agent, kind) {
    const id    = agent.agenticWorkflowId || '';
    const short = id.slice(0, 8) + '…';
    const nc    = (agent.nodes || []).length;
    const ec    = (agent.edges || []).length;
    const badgeMap = { root: 'badge-root Root', sub: 'badge-sub Sub Agent', unref: 'badge-unref Unreferenced' };
    const [cls, label] = (badgeMap[kind] || 'badge-sub Sub Agent').split(' ');

    return $(`
      <div class="agent-item" data-wfid="${id}">
        <div class="agent-name">${_esc(agent.displayName || agent.name)}</div>
        <div class="agent-subname">${_esc(agent.name)}</div>
        <div class="agent-wfid">${short}</div>
        <div class="agent-meta">
          <span class="agent-badge ${cls}">${label}</span>
          <span class="agent-badge" style="background:rgba(255,255,255,.06);color:#888">${nc} nodes</span>
          <span class="agent-badge" style="background:rgba(255,255,255,.06);color:#888">${ec} edges</span>
        </div>
      </div>
    `);
  }

  function _missingRow(rel) {
    return $(`
      <div class="agent-item node-missing" style="opacity:.8">
        <div class="agent-name" style="color:#f38ba8">Missing Reference</div>
        <div class="agent-subname">Node: ${_esc(rel.sourceNodeName || rel.sourceNodeId)}</div>
        <div class="agent-wfid">${_esc(rel.childAgenticWorkflowId)}</div>
        <div class="agent-meta">
          <span class="agent-badge badge-missing">Missing</span>
        </div>
      </div>
    `);
  }

  function _refreshActive($container) {
    const cur = WorkflowStore.getCurrentId();
    $container.find('.agent-item').each(function () {
      $(this).toggleClass('active', $(this).data('wfid') === cur);
    });
  }

  // ── Relationship Map modal ──────────────────────────────────

  function renderRelationshipModal() {
    const map  = WorkflowStore.getRelationshipMap();
    const $body = $('#rel-map-body').empty();

    if (!map) {
      $body.html('<p class="text-muted">No relationship data loaded.</p>');
      return;
    }

    // Root
    const root = WorkflowStore.getRootAgent();
    $body.append(`
      <div class="rel-row">
        <div class="rel-dot resolved"></div>
        <div>
          <div style="font-weight:700">${_esc(root ? (root.displayName || root.name) : map.rootAgentName)}</div>
          <div class="text-mono" style="font-size:10px;color:var(--text-muted)">${map.rootAgentId}</div>
          <div><span class="agent-badge badge-root">Root Agent</span></div>
        </div>
      </div>
    `);

    // Resolved
    (map.resolved || []).forEach(rel => {
      const ca = rel.childAgent || {};
      $body.append(`
        <div class="rel-row" style="padding-left:28px">
          <div class="rel-dot resolved"></div>
          <div>
            <div style="font-weight:600">${_esc(ca.displayName || ca.name || '—')}</div>
            <div style="font-size:11px;color:var(--text-muted)">via node: <strong>${_esc(rel.sourceNodeName || rel.sourceNodeId)}</strong></div>
            <div class="text-mono" style="font-size:10px;color:var(--text-muted)">${rel.childAgenticWorkflowId}</div>
            <div>
              <span class="agent-badge badge-sub">Resolved</span>
              <span class="agent-badge" style="background:rgba(255,255,255,.06);color:#888">${ca.nodeCount||0} nodes / ${ca.edgeCount||0} edges</span>
            </div>
          </div>
        </div>
      `);
    });

    // Unresolved
    (map.unresolved || []).forEach(rel => {
      $body.append(`
        <div class="rel-row" style="padding-left:28px">
          <div class="rel-dot unresolved"></div>
          <div>
            <div style="font-weight:600;color:#f38ba8">Missing child agent</div>
            <div style="font-size:11px;color:var(--text-muted)">via node: <strong>${_esc(rel.sourceNodeName || rel.sourceNodeId)}</strong></div>
            <div class="text-mono" style="font-size:10px;color:#f38ba8">${rel.childAgenticWorkflowId}</div>
            <div><span class="agent-badge badge-missing">Unresolved</span></div>
          </div>
        </div>
      `);
    });

    // Unreferenced
    (map.unreferencedSubAgents || []).forEach(a => {
      $body.append(`
        <div class="rel-row" style="padding-left:28px">
          <div class="rel-dot unref"></div>
          <div>
            <div style="font-weight:600;color:#f9e2af">${_esc(a.displayName || a.name)}</div>
            <div class="text-mono" style="font-size:10px;color:var(--text-muted)">${a.agenticWorkflowId}</div>
            <div><span class="agent-badge badge-unref">Unreferenced</span></div>
          </div>
        </div>
      `);
    });
  }

  function _esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  return { buildExplorer, renderRelationshipModal, refreshActive: _refreshActive };
})();
