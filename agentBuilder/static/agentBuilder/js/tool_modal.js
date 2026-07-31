/* tool_modal.js — tool selection modal for node config.tools */

const ToolModal = (() => {

  // Tab definitions — categories shown as tabs in the modal
  const _TABS = [
    { id: 'system',       label: 'System' },
    { id: 'shared',       label: 'Shared' },
    { id: 'mcp',          label: 'MCP' },
    { id: 'connectors',   label: 'Connectors' },
    { id: 'quantum_mcp',  label: 'Quantum MCP' },
  ];

  let _nodeId      = null;
  let _allTools    = [];   // full list from WorkflowAPI.getTools()
  let _selected    = new Set();
  let _activeTab   = 'system';
  let _searchQuery = '';

  // ── Public open ───────────────────────────────────────────────────────────
  function open(nodeId) {
    _nodeId = nodeId;
    _selected = new Set();

    // Pre-populate from node's existing tools
    const node = (WorkflowStore.getCurrentAgent().nodes || []).find(n => n.id === nodeId);
    if (node) {
      ((node.config || {}).tools || []).forEach(t => {
        const key = t.name || t.toolName;
        if (key) _selected.add(key);
      });
    }

    const $modal = $('#tool-select-modal');
    _renderModal($modal);
    new bootstrap.Modal($modal[0]).show();

    // Load tools if not yet cached
    if (_allTools.length === 0) {
      WorkflowAPI.getTools()
        .done(resp => {
          _allTools = resp.tools || [];
          _render($modal);
        })
        .fail(() => {
          _allTools = _mockTools();
          _render($modal);
        });
    } else {
      _render($modal);
    }
  }

  // ── Render modal shell ────────────────────────────────────────────────────
  function _renderModal($modal) {
    $modal.find('.modal-title').text('Select Tools');

    // Tabs
    const tabsHtml = _TABS.map(t => `
      <button class="btn btn-sm tool-tab-btn${t.id === _activeTab ? ' active' : ''}"
              data-tab="${t.id}">${_esc(t.label)}</button>
    `).join('');

    // Build body HTML
    $modal.find('#tool-modal-tabs').html(tabsHtml);

    // Search
    $modal.find('#tool-modal-search').val(_searchQuery).off('input.tm').on('input.tm', function () {
      _searchQuery = $(this).val().toLowerCase();
      _render($modal);
    });

    // Tab click
    $modal.find('#tool-modal-tabs').off('click.tm').on('click.tm', '.tool-tab-btn', function () {
      _activeTab = $(this).data('tab');
      $modal.find('.tool-tab-btn').removeClass('active');
      $(this).addClass('active');
      _render($modal);
    });

    // Confirm
    $modal.find('#tool-modal-confirm').off('click.tm').on('click.tm', () => {
      _applySelection();
      bootstrap.Modal.getInstance($modal[0]).hide();
    });
  }

  // ── Render tool grid ──────────────────────────────────────────────────────
  function _render($modal) {
    const $grid = $modal.find('#tool-modal-grid').empty();

    const filtered = _allTools.filter(t => {
      const matchesTab  = !t.toolType || t.toolType === _activeTab || _activeTab === 'system';
      const matchesSearch = !_searchQuery ||
        (t.title || t.name || '').toLowerCase().includes(_searchQuery) ||
        (t.description || '').toLowerCase().includes(_searchQuery);
      return matchesTab && matchesSearch;
    });

    if (filtered.length === 0) {
      $grid.append('<div class="text-muted p-3">No tools found.</div>');
      return;
    }

    filtered.forEach(tool => {
      const key     = tool.name;
      const checked = _selected.has(key);
      const $card   = $(`
        <div class="tool-card${checked ? ' selected' : ''}" data-key="${_esc(key)}">
          <div class="d-flex align-items-start gap-2">
            <input type="checkbox" class="tool-cb" ${checked ? 'checked' : ''} />
            <div>
              <div class="tool-card-title">${_esc(tool.title || tool.name)}</div>
              <div class="tool-card-desc">${_esc(tool.description || '')}</div>
            </div>
          </div>
        </div>
      `);
      $card.on('click', function () {
        const k = $(this).data('key');
        if (_selected.has(k)) {
          _selected.delete(k);
          $(this).removeClass('selected').find('.tool-cb').prop('checked', false);
        } else {
          _selected.add(k);
          $(this).addClass('selected').find('.tool-cb').prop('checked', true);
        }
      });
      $grid.append($card);
    });
  }

  // ── Apply selection to node ───────────────────────────────────────────────
  function _applySelection() {
    if (!_nodeId) return;
    const toolObjs = Array.from(_selected).map(name => {
      const def = _allTools.find(t => t.name === name);
      return def ? { name: def.name, title: def.title, toolType: def.toolType, config: def.defaultConfig || {} }
                 : { name };
    });
    WorkflowStore.updateNodePath(_nodeId, 'config.tools', toolObjs);
    // Refresh properties panel if the same node is selected
    if (WorkflowStore.getSelectedNode() && WorkflowStore.getSelectedNode().id === _nodeId) {
      PropertiesPanel.show(_nodeId);
    }
  }

  // ── Fallback mock tools ───────────────────────────────────────────────────
  function _mockTools() {
    return [
      { name: 'web_search',      title: 'Web Search',      description: 'Search the web for information.',      toolType: 'system' },
      { name: 'code_execution',  title: 'Code Execution',  description: 'Execute Python or JavaScript code.',   toolType: 'system' },
      { name: 'file_read',       title: 'File Read',       description: 'Read files from storage.',             toolType: 'system' },
      { name: 'file_write',      title: 'File Write',      description: 'Write files to storage.',              toolType: 'system' },
      { name: 'http_request',    title: 'HTTP Request',    description: 'Make outbound HTTP requests.',         toolType: 'connectors' },
      { name: 'db_query',        title: 'Database Query',  description: 'Execute a read-only SQL query.',       toolType: 'connectors' },
      { name: 'slack_message',   title: 'Slack Message',   description: 'Send a message to a Slack channel.',   toolType: 'shared' },
      { name: 'email_send',      title: 'Email Send',      description: 'Send an email via SMTP.',              toolType: 'shared' },
    ];
  }

  function _esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  return { open };
})();
