/* main.js — application bootstrap and event wiring */

$(function () {

  // ── Boot ─────────────────────────────────────────────────────

  Canvas.init();
  PropertiesPanel.init();   // starts hidden via init()
  FlowVariables.init();
  SystemParams.init();
  _initWorkflowPicker();

  // ── Editable workflow name in header ──────────────────────────
  $(document).on('input', '#header-agent-name', function () {
    const agent = WorkflowStore.getCurrentAgent();
    if (!agent) return;
    const name = $(this).val().trim();
    agent.displayName = name;
    agent.name = name;
    WorkflowStore.markDirty();
    $(document).trigger('workflow-dirty');
  }).on('keydown', '#header-agent-name', function (e) {
    if (e.key === 'Enter') { $(this).blur(); e.preventDefault(); }
    if (e.key === 'Escape') {
      const agent = WorkflowStore.getCurrentAgent();
      $(this).val(agent ? (agent.displayName || agent.name || 'Untitled') : 'Untitled');
      $(this).blur();
    }
  });

  // beforeunload guard — warn on unsaved changes
  window.addEventListener('beforeunload', function (e) {
    if (WorkflowStore.isDirtyState()) {
      e.preventDefault();
      e.returnValue = 'You have unsaved changes. Leave anyway?';
    }
  });

  NodeRegistryClient.load().then(() => {
    NodeRegistryClient.buildPalette('#palette-list');

    // URL ?agentId= deep-link: load a specific workflow directly
    const urlParams = new URLSearchParams(window.location.search);
    const agentIdParam = urlParams.get('agentId');
    if (agentIdParam) {
      _loadAgentById(agentIdParam, true);
      return;
    }

    // Always start with a blank canvas — user selects a workflow from the picker
    _initDefaultWorkflow();
  });

  // ── Palette search ────────────────────────────────────────────

  $('#palette-search').on('input', function () {
    NodeRegistryClient.buildPalette('#palette-list', $(this).val());
  });

  // ── Palette tabs ──────────────────────────────────────────────

  $('#tab-nodes').on('click', function () {
    $(this).addClass('active'); $('#tab-tools').removeClass('active');
    $('#palette-list').show();
    NodeRegistryClient.buildPalette('#palette-list', $('#palette-search').val());
  });
  $('#tab-tools').on('click', function () {
    $(this).addClass('active'); $('#tab-nodes').removeClass('active');
    WorkflowAPI.getTools().done(resp => {
      const $list = $('#palette-list').empty();
      (resp.tools || []).forEach(t => {
        $list.append(`
          <div class="palette-item">
            <div class="palette-icon" style="background:#7c3aed"><i class="bi-tools"></i></div>
            <span class="palette-label">${_esc(t.title || t.name)}</span>
          </div>
        `);
      });
      if (!(resp.tools && resp.tools.length)) {
        $list.html('<div class="p-2 text-muted" style="font-size:11px">No tools registered.</div>');
      }
    });
  });

  // ── Node selected / deselected ────────────────────────────────

  $(document).on('node-selected', function (_, nodeId) {
    PropertiesPanel.showNode(nodeId);
    _updateHeader();
  });
  $(document).on('node-deselected', function () {
    PropertiesPanel.hide();
  });

  // ── Load agent by ID ──────────────────────────────────────────

  $(document).on('load-agent', function (_, agenticWorkflowId) {
    _loadAgentById(agenticWorkflowId, false);
  });

  // ── Agent auto-created (from canvas drop with no prior agent) ────────────

  $(document).on('agent-auto-created', function () {
    _updateHeader();
    _updateBreadcrumb();
    AgentRelationships.buildExplorer('#agent-explorer-list');
  });

  // ── Dirty flag ────────────────────────────────────────────────

  $(document).on('workflow-dirty', function () {
    $('#btn-save').addClass('btn-warning').removeClass('btn-outline-secondary');
    $('#btn-save').find('.save-label').text('Save*');
    $('#unsaved-dot').addClass('visible');
    _updateHeader();
  });

  // ── Header toolbar buttons ────────────────────────────────────

  $('#btn-save').on('click', _save);

  $('#btn-import').on('click', function () {
    new bootstrap.Modal('#import-modal').show();
  });

  $('#btn-view-json').on('click', function () {
    _jvCurrentTab = 'agent';
    _jvExitEdit();
    _populateJsonTab('agent');
    $('#json-view-drawer').addClass('open');
    $('#json-view-backdrop').addClass('visible');
    // Reset active tab to "Current Agent"
    $('#json-nav-tabs .jv-tab').removeClass('active');
    $('#json-nav-tabs .jv-tab[data-json-tab="agent"]').addClass('active');
  });

  $('#btn-jv-close, #json-view-backdrop').on('click', function () {
    _jvExitEdit();
    $('#json-view-drawer').removeClass('open');
    $('#json-view-backdrop').removeClass('visible');
  });

  // JSON viewer tab switching
  $(document).on('click', '.jv-tab[data-json-tab]', function () {
    _jvExitEdit();
    _jvCurrentTab = $(this).data('json-tab');
    $('#json-nav-tabs .jv-tab').removeClass('active');
    $(this).addClass('active');
    _populateJsonTab(_jvCurrentTab);
  });

  // JSON viewer — edit mode
  $('#btn-jv-edit').on('click', function () {
    _jvEnterEdit();
  });

  $('#btn-jv-cancel-edit').on('click', function () {
    _jvExitEdit();
  });

  $('#btn-jv-save').on('click', function () {
    const raw = $('#json-viewer-edit').val();
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      $('#json-viewer-edit').addClass('is-invalid');
      $('#jv-edit-error').removeClass('d-none').text('Invalid JSON: ' + err.message);
      return;
    }
    try {
      _jvApplyEdit(_jvCurrentTab, parsed);
    } catch (err) {
      $('#json-viewer-edit').addClass('is-invalid');
      $('#jv-edit-error').removeClass('d-none').text('Error applying changes: ' + err.message);
      return;
    }
    _jvExitEdit();
    _populateJsonTab(_jvCurrentTab);
    _toast('JSON applied successfully.', 'success');
  });

  $('#btn-copy-json').on('click', function () {
    navigator.clipboard.writeText(_currentJsonStr || '');
    _toast('Copied to clipboard.', 'success');
  });

  $('#btn-rel-map').on('click', function () {
    if (WorkflowStore.getCurrentId()) {
      WorkflowAPI.getRelationships(WorkflowStore.getCurrentId()).done(map => {
        WorkflowStore.setRelationshipMap(map);
        AgentRelationships.renderRelationshipModal();
        new bootstrap.Modal('#rel-map-modal').show();
      });
    } else {
      AgentRelationships.renderRelationshipModal();
      new bootstrap.Modal('#rel-map-modal').show();
    }
  });

  $('#btn-validate').on('click', function () {
    ValidationUI.run();
  });

  $('#btn-run-mock').on('click', function () {
    RuntimeMock.run();
  });

  $('#btn-export-agent').on('click', function () {
    const id = WorkflowStore.getCurrentId();
    if (!id) return _toast('No agent loaded.', 'warning');
    WorkflowAPI.exportAgent(id).done(json => _downloadJson(json, `agent_${id.slice(0,8)}.json`));
  });

  $('#btn-export-package').on('click', function () {
    const rootId = WorkflowStore.getRootId();
    if (!rootId) return _toast('No root agent loaded.', 'warning');
    WorkflowAPI.exportPackage(rootId).done(pkg => _downloadJson(pkg, `package_${rootId.slice(0,8)}.json`));
  });

  $('#btn-export-debug').on('click', function () {
    const rootId = WorkflowStore.getRootId();
    if (!rootId) return _toast('No root agent loaded.', 'warning');
    WorkflowAPI.exportDebugPackage(rootId).done(pkg => {
      if (pkg.warnings && pkg.warnings.length) {
        _toast(`Debug package exported with ${pkg.warnings.length} warning(s).`, 'warning');
      } else {
        _toast('Debug package exported.', 'success');
      }
      _downloadJson(pkg, `debug_${rootId.slice(0,8)}.json`);
    }).fail(xhr => {
      _toast('Export failed: ' + (xhr.responseJSON && xhr.responseJSON.error || xhr.responseText), 'danger');
    });
  });

  // ── Close properties panel ────────────────────────────────────────────────

  // ── Snapshot ──────────────────────────────────────────────────

  $('#btn-snapshot').on('click', function () {
    const id = WorkflowStore.getCurrentId();
    if (!id) return _toast('Load a workflow first.', 'warning');
    $('#snapshot-comment').val('');
    new bootstrap.Modal('#snapshot-modal').show();
  });

  $('#btn-do-snapshot').on('click', function () {
    const id      = WorkflowStore.getCurrentId();
    const comment = $('#snapshot-comment').val().trim();
    const $btn    = $(this);
    $btn.prop('disabled', true).html('<i class="bi-hourglass-split me-1"></i>Saving…');
    WorkflowAPI.createSnapshot(id, comment)
      .done(result => {
        bootstrap.Modal.getInstance('#snapshot-modal').hide();
        _toast('Snapshot saved (ID: ' + result.snapshotId.slice(0, 8) + '…).', 'success');
      })
      .fail(xhr => {
        _toast('Snapshot failed: ' + (xhr.responseJSON && xhr.responseJSON.error || xhr.responseText), 'danger');
      })
      .always(() => $btn.prop('disabled', false).html('<i class="bi-camera me-1"></i>Create Snapshot'));
  });

  // ── Semantic Search Config drawer ────────────────────────────

  $('#btn-semantic-cfg').on('click', function () {
    const agent = WorkflowStore.getCurrentAgent();
    if (!agent || !agent.agenticWorkflowId) {
      return _toast('Load a workflow first.', 'warning');
    }
    _openSemanticCfg(agent);
  });

  $('#btn-ss-close, #semantic-cfg-backdrop, #btn-ss-cancel').on('click', function () {
    _closeSemanticCfg();
  });

  $('#ss-enabled-toggle').on('change', function () {
    const on = $(this).prop('checked');
    $('#ss-config-fields').toggle(on);
    $('#ss-disabled-placeholder').toggle(!on);
  });

  $('#btn-ss-apply').on('click', function () {
    const agent = WorkflowStore.getCurrentAgent();
    if (!agent) return;

    agent.semanticSearchEnabled = $('#ss-enabled-toggle').prop('checked');
    agent.semanticDomain        = $('#ss-domain').val();
    agent.semanticKeywords      = $('#ss-keywords').val().trim();
    agent.semanticUseCases      = $('#ss-use-cases').val().trim();
    WorkflowStore.markDirty();
    _updateSemanticBtn();

    if (!agent.semanticSearchEnabled) {
      $(document).trigger('workflow-dirty');
      _closeSemanticCfg();
      _toast('Semantic search disabled. Save the workflow to persist.', 'info');
      return;
    }

    const id   = WorkflowStore.getCurrentId();
    const json = WorkflowStore.toCurrentAgentJson();
    if (!id || !json) {
      _toast('No workflow loaded.', 'warning');
      return;
    }

    const $btn = $(this).prop('disabled', true).html('<i class="bi-hourglass-split me-1"></i>Saving…');

    WorkflowAPI.saveAgent(id, json)
      .done(() => {
        WorkflowStore.markClean();
        $('#btn-save').removeClass('btn-warning').addClass('btn-outline-secondary');
        $('#btn-save .save-label').text('Save');
        $('#unsaved-dot').removeClass('visible');

        $btn.html('<i class="bi-hourglass-split me-1"></i>Indexing…');

        WorkflowAPI.embedAgent(id)
          .done(result => {
            _closeSemanticCfg();
            _toast('Semantic index created (' + result.dimensions + ' dimensions).', 'success');
          })
          .fail(xhr => {
            _closeSemanticCfg();
            const err = (xhr.responseJSON && xhr.responseJSON.error) || xhr.responseText || 'Unknown error';
            _toast('Indexing failed: ' + err, 'danger');
          })
          .always(() => {
            $btn.prop('disabled', false).html('<i class="bi-check-lg me-1"></i>Apply');
          });
      })
      .fail(xhr => {
        $btn.prop('disabled', false).html('<i class="bi-check-lg me-1"></i>Apply');
        _toast('Save failed: ' + ((xhr.responseJSON && xhr.responseJSON.error) || xhr.responseText), 'danger');
      });
  });

  // ── Close properties panel ────────────────────────────────────────────────

  $('#btn-close-panel').on('click', function () {
    Canvas.deselect();   // clears selection, fires node-deselected → hide()
  });

  $('#btn-enable-editing').on('click', function () {
    WorkflowStore.setReadOnly(false);
    $('#readonly-banner').addClass('d-none');
  });

  // ── Import package form ───────────────────────────────────────

  $('#btn-do-import').on('click', function () {
    const agentFile     = $('#import-agent-file')[0].files[0];
    const subAgentFile  = $('#import-sub-agents-file')[0].files[0];

    if (!agentFile) { _toast('Select an agent.json file.', 'warning'); return; }

    const $btn = $(this).prop('disabled', true).text('Importing…');

    WorkflowAPI.importAgentPackage(agentFile, subAgentFile)
      .done(result => {
        $btn.prop('disabled', false).text('Import');
        bootstrap.Modal.getInstance('#import-modal').hide();

        _toast(`Imported: ${result.sub_agent_ids.length + 1} agents, ${result.relationship_count} relationships.`
          + (result.warnings.length ? ` ⚠ ${result.warnings.length} warning(s).` : ''), 'success');

        // Fetch all agents and populate store
        WorkflowAPI.listAgents().done(listResp => {
          const all = listResp.agents || [];
          const fetches = all.map(a => WorkflowAPI.loadAgent(a.agenticWorkflowId));
          $.when(...fetches).done(function () {
            const responses = all.length === 1 ? [arguments[0]] : Array.from(arguments).map(a => a[0]);
            responses.forEach(agentJson => WorkflowStore.registerAgent(agentJson));
            WorkflowStore.setRootId(result.root_agent_id);

            // Load root onto canvas
            const rootJson = WorkflowStore.getAgentById(result.root_agent_id);
            if (rootJson) {
              WorkflowStore.loadAgent(rootJson);
              Canvas.render();
              _updateHeader();
              _updateBreadcrumb();
            }

            // Load relationship map
            WorkflowAPI.getRelationships(result.root_agent_id).done(map => {
              WorkflowStore.setRelationshipMap(map);
              AgentRelationships.buildExplorer('#agent-explorer-list');
            });
          });
        });

        // Show import warnings
        if (result.warnings.length) {
          setTimeout(() => {
            const $body = $('#import-warnings-body').empty();
            result.warnings.forEach(w => {
              $body.append(`<div class="mb-1" style="color:#f9e2af;font-size:12px">
                <i class="bi-exclamation-triangle me-1"></i>${_esc(w)}</div>`);
            });
            new bootstrap.Modal('#import-warnings-modal').show();
          }, 400);
        }
      })
      .fail(xhr => {
        $btn.prop('disabled', false).text('Import');
        _toast('Import failed: ' + (xhr.responseJSON && xhr.responseJSON.error || xhr.responseText), 'danger');
      });
  });

  // ── Agent explorer search ─────────────────────────────────────

  $('#explorer-search').on('input', function () {
    const q = $(this).val().toLowerCase();
    $('#agent-explorer-list .agent-item').each(function () {
      $(this).toggle(!q || $(this).text().toLowerCase().includes(q));
    });
  });

  // ── Collapse / expand all props sections ──────────────────────

  let _allCollapsed = false;
  $('#btn-collapse-all').on('click', function () {
    const $sections = $('#properties-body .collapse');
    if (!$sections.length) return;
    _allCollapsed = !_allCollapsed;
    $sections.each(function () {
      const instance = bootstrap.Collapse.getOrCreateInstance(this, { toggle: false });
      _allCollapsed ? instance.hide() : instance.show();
    });
    $(this).html(_allCollapsed
      ? '<i class="bi-arrows-expand me-1"></i>Expand'
      : '<i class="bi-arrows-collapse me-1"></i>Collapse');
  });

  // ── Internal helpers ──────────────────────────────────────────

  // ── Semantic config helpers ───────────────────────────────────

  function _openSemanticCfg(agent) {
    const on = !!agent.semanticSearchEnabled;
    $('#ss-enabled-toggle').prop('checked', on);
    $('#ss-domain').val(agent.semanticDomain || '');
    $('#ss-keywords').val(agent.semanticKeywords || '');
    $('#ss-use-cases').val(agent.semanticUseCases || '');
    $('#ss-config-fields').toggle(on);
    $('#ss-disabled-placeholder').toggle(!on);

    $('#semantic-cfg-drawer').addClass('open');
    $('#semantic-cfg-backdrop').addClass('visible');
  }

  function _closeSemanticCfg() {
    $('#semantic-cfg-drawer').removeClass('open');
    $('#semantic-cfg-backdrop').removeClass('visible');
  }

  function _updateSemanticBtn() {
    const agent   = WorkflowStore.getCurrentAgent();
    const enabled = agent && !!agent.semanticSearchEnabled;
    $('#btn-semantic-cfg').toggleClass('ss-active', enabled);
  }

  let _currentJsonStr = '';
  let _jvCurrentTab   = 'agent';
  let _jvEditing      = false;

  function _jvEnterEdit() {
    _jvEditing = true;
    $('#json-viewer-pre').addClass('d-none');
    $('#json-viewer-edit').val(_currentJsonStr).removeClass('d-none is-invalid');
    $('#jv-edit-error').addClass('d-none').text('');
    $('#btn-jv-edit, #btn-copy-json').addClass('d-none');
    $('#btn-jv-save, #btn-jv-cancel-edit').removeClass('d-none');
  }

  function _jvExitEdit() {
    if (!_jvEditing) return;
    _jvEditing = false;
    $('#json-viewer-edit').addClass('d-none');
    $('#jv-edit-error').addClass('d-none');
    $('#json-viewer-pre').removeClass('d-none');
    $('#btn-jv-save, #btn-jv-cancel-edit').addClass('d-none');
    $('#btn-jv-edit, #btn-copy-json').removeClass('d-none');
  }

  function _jvApplyEdit(tab, parsed) {
    const agent = WorkflowStore.getCurrentAgent();
    switch (tab) {
      case 'agent':
        WorkflowStore.loadAgent(parsed);
        Canvas.render();
        PropertiesPanel.hide();
        _updateHeader();
        WorkflowStore.markDirty();
        $(document).trigger('workflow-dirty');
        break;
      case 'nodes':
        if (!Array.isArray(parsed)) throw new Error('Nodes tab expects a JSON array.');
        agent.nodes.splice(0, agent.nodes.length, ...parsed.map(n => { delete n.data; return n; }));
        Canvas.render();
        PropertiesPanel.hide();
        WorkflowStore.markDirty();
        $(document).trigger('workflow-dirty');
        break;
      case 'edges':
        if (!Array.isArray(parsed)) throw new Error('Edges tab expects a JSON array.');
        agent.edges.splice(0, agent.edges.length, ...parsed);
        Canvas.render();
        WorkflowStore.markDirty();
        $(document).trigger('workflow-dirty');
        break;
      case 'relmap':
        WorkflowStore.setRelationshipMap(parsed);
        break;
      default:
        throw new Error('Unknown tab: ' + tab);
    }
  }

  function _populateJsonTab(tab) {
    const agent = WorkflowStore.getCurrentAgent() || {};
    let data;
    switch (tab) {
      case 'agent':  data = WorkflowStore.toCurrentAgentJson();      break;
      case 'nodes':  data = agent.nodes || [];                        break;
      case 'edges':  data = agent.edges || [];                        break;
      case 'relmap': data = WorkflowStore.getRelationshipMap() || {}; break;
      default:       data = {};
    }
    _currentJsonStr = JSON.stringify(data, null, 2);
    $('#json-viewer-pre').html(_syntaxHighlightJson(_currentJsonStr));
  }

  function _syntaxHighlightJson(raw) {
    const escaped = raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return escaped.replace(
      /("(?:\\u[0-9a-fA-F]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false)\b|\bnull\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
      function (match) {
        if (/^"/.test(match)) {
          return /:$/.test(match)
            ? `<span class="jv-key">${match}</span>`
            : `<span class="jv-str">${match}</span>`;
        }
        if (match === 'true' || match === 'false') return `<span class="jv-bool">${match}</span>`;
        if (match === 'null')  return `<span class="jv-null">${match}</span>`;
        return `<span class="jv-num">${match}</span>`;
      }
    );
  }

  function _loadAgentById(agenticWorkflowId, isInitial) {
    WorkflowAPI.loadAgent(agenticWorkflowId).done(agentJson => {
      WorkflowStore.registerAgent(agentJson);
      WorkflowStore.loadAgent(agentJson);
      Canvas.render();
      PropertiesPanel.hide();
      _updateHeader();
      _updateBreadcrumb();
      _updateSemanticBtn();

      if (!WorkflowStore.getRootId() || isInitial) {
        WorkflowStore.setRootId(agenticWorkflowId);
      }

      // Fetch relationship map and rebuild explorer (independent of stub loading)
      WorkflowAPI.getRelationships(WorkflowStore.getRootId()).done(map => {
        WorkflowStore.setRelationshipMap(map);
        AgentRelationships.buildExplorer('#agent-explorer-list');
      });

      // Always fetch all agent stubs so sub-flow nodes can resolve child names.
      // Runs in parallel with getRelationships — not nested inside its .done —
      // so stubs load even if the relationships call fails (e.g. unsaved root).
      WorkflowAPI.listAgents().done(listResp => {
        const stubs = (listResp && listResp.agents) ? listResp.agents : [];
        stubs.forEach(a => {
          if (!WorkflowStore.getAgentById(a.agenticWorkflowId)) {
            WorkflowStore.registerAgent(a);
          }
        });
        Canvas.render();
      }).fail(() => {
        Canvas.render();
      });
    }).fail(() => {
      _toast('Failed to load agent.', 'danger');
    });
  }

  function _save() {
    const id    = WorkflowStore.getCurrentId();
    const json  = WorkflowStore.toCurrentAgentJson();
    if (!id || !json) return;

    // Non-blocking pre-save validation warning
    WorkflowAPI.validateWorkflow(json).done(vResult => {
      if (!vResult.valid) {
        _toast(`Saved with ${vResult.errors.length} validation error(s). Review via the Validate button.`, 'warning');
      } else if (vResult.warnings && vResult.warnings.length) {
        _toast(`Saved with ${vResult.warnings.length} warning(s).`, 'warning');
      }
    });

    $('#btn-save').prop('disabled', true);
    WorkflowAPI.saveAgent(id, json)
      .done(() => {
        WorkflowStore.markClean();
        $('#btn-save').removeClass('btn-warning').addClass('btn-outline-secondary');
        $('#btn-save .save-label').text('Save');
        $('#unsaved-dot').removeClass('visible');
        _toast('Saved.', 'success');
      })
      .fail(xhr => {
        _toast('Save failed: ' + (xhr.responseJSON && xhr.responseJSON.error || xhr.responseText), 'danger');
      })
      .always(() => $('#btn-save').prop('disabled', false));
  }

  function _updateHeader() {
    const agent = WorkflowStore.getCurrentAgent();
    if (!agent) return;
    if (!$('#header-agent-name').is(':focus'))
      $('#header-agent-name').val(agent.displayName || agent.name || 'Untitled');
    $('#header-workflow-id').text(agent.agenticWorkflowId || '');
    const nc = (agent.nodes || []).length;
    const ec = (agent.edges || []).length;
    $('#node-count-badge').text(`${nc} nodes`);
    $('#edge-count-badge').text(`${ec} edges`);
  }

  function _updateBreadcrumb() {
    const $bc  = $('#header-breadcrumb');
    const cur  = WorkflowStore.getCurrentAgent();
    const root = WorkflowStore.getRootAgent();

    if (!cur) { $bc.empty(); return; }

    if (WorkflowStore.isCurrentRoot()) {
      $bc.html(`<span class="crumb">${_esc(cur.displayName || cur.name)}</span>`);
    } else {
      $bc.html(`
        <span class="crumb" data-wfid="${root ? root.agenticWorkflowId : ''}">${_esc(root ? (root.displayName || root.name) : 'Root')}</span>
        <span class="sep">›</span>
        <span class="crumb active" style="color:#fff">${_esc(cur.displayName || cur.name)}</span>
      `);
      $bc.find('.crumb[data-wfid]').on('click', function () {
        const wfid = $(this).data('wfid');
        if (wfid) $(document).trigger('load-agent', [wfid]);
      });
    }
  }

  function _downloadJson(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const $a   = $('<a>').attr({ href: url, download: filename }).appendTo('body');
    $a[0].click();
    $a.remove();
    URL.revokeObjectURL(url);
  }

  function _toast(msg, type) {
    type = type || 'info';
    const colorMap = { success: '#22c55e', danger: '#f38ba8', warning: '#f9e2af', info: '#89b4fa' };
    const $t = $(`
      <div class="toast align-items-center border-0 show" role="alert"
           style="background:var(--bg-panel);border:1px solid var(--border-color) !important;
                  color:${colorMap[type] || '#fff'};font-size:12px">
        <div class="d-flex">
          <div class="toast-body">${_esc(msg)}</div>
          <button type="button" class="btn-close me-2 m-auto" data-bs-dismiss="toast"></button>
        </div>
      </div>
    `);
    $('#toast-container').append($t);
    setTimeout(() => $t.remove(), 4000);
  }

  $(document).on('show-toast', function (_, msg, type) { _toast(msg, type); });

  // Zoom controls
  $('#btn-zoom-in').on('click',  Canvas.zoomIn);
  $('#btn-zoom-out').on('click', Canvas.zoomOut);
  $('#btn-zoom-fit').on('click', Canvas.zoomFit);

  function _esc(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  // ── Workflow picker ───────────────────────────────────────────

  function _initWorkflowPicker() {
    const $btn    = $('#btn-workflow-picker');
    const $panel  = $('#workflow-picker-panel');
    const $list   = $('#wp-list');
    const $search = $('#wp-search');
    let _agents = [];
    let _open   = false;

    function _positionPanel() {
      const rect = $btn[0].getBoundingClientRect();
      $panel.css({
        top:  rect.bottom + 6,
        left: Math.min(rect.left, window.innerWidth - 330),
      });
    }

    function _renderList(filter) {
      const q = (filter || '').toLowerCase();
      $list.empty();
      const currentId = WorkflowStore.getCurrentAgent()
        ? WorkflowStore.getCurrentAgent().agenticWorkflowId : null;

      const filtered = q
        ? _agents.filter(a => ((a.displayName || a.name || '')).toLowerCase().includes(q))
        : _agents;

      if (!filtered.length) {
        $list.html('<div class="wp-empty">No workflows found.</div>');
        return;
      }

      filtered.forEach(a => {
        const label    = a.displayName || a.name || 'Untitled';
        const isActive = a.agenticWorkflowId === currentId;
        const parts    = [
          a.nodeCount != null ? `${a.nodeCount} node${a.nodeCount !== 1 ? 's' : ''}` : null,
          a.environment || null,
        ].filter(Boolean);
        const meta = parts.join(' · ');

        const $item = $(`
          <div class="wp-item${isActive ? ' active' : ''}" data-id="${_esc(a.agenticWorkflowId)}">
            <div class="wp-item-dot"></div>
            <div class="wp-item-body">
              <div class="wp-item-name">${_esc(label)}</div>
              ${meta ? `<div class="wp-item-meta">${_esc(meta)}</div>` : ''}
            </div>
          </div>
        `);

        $item.on('click', function () {
          const id = $(this).data('id');
          _closePanel();
          if (id === currentId) return;
          if (WorkflowStore.isDirtyState()) {
            if (!confirm('You have unsaved changes. Load a different workflow and discard them?')) return;
          }
          _loadAgentById(id, true);
        });

        $list.append($item);
      });
    }

    function _openPanel() {
      _positionPanel();
      $panel.show();
      $btn.addClass('active');
      _open = true;
      $search.val('').focus();
      $list.html('<div class="wp-empty">Loading…</div>');

      WorkflowAPI.listAgents().done(resp => {
        _agents = (resp && resp.agents) ? resp.agents : [];
        _renderList('');
      }).fail(() => {
        $list.html('<div class="wp-empty">Failed to load workflows.</div>');
      });
    }

    function _closePanel() {
      $panel.hide();
      $btn.removeClass('active');
      _open = false;
    }

    $btn.on('click', function (e) {
      e.stopPropagation();
      _open ? _closePanel() : _openPanel();
    });

    $search.on('input', function () { _renderList($(this).val()); });

    $('#btn-wp-new').on('click', function () {
      _closePanel();
      if (WorkflowStore.isDirtyState()) {
        if (!confirm('You have unsaved changes. Create a new workflow and discard them?')) return;
      }
      _initDefaultWorkflow();
    });

    $(document).on('click.wp', function (e) {
      if (_open && !$(e.target).closest('#workflow-picker-panel, #btn-workflow-picker').length) {
        _closePanel();
      }
    });

    $(document).on('keydown.wp', function (e) {
      if (e.key === 'Escape' && _open) _closePanel();
    });
  }

  function _initDefaultWorkflow() {
    WorkflowStore.initEmptyAgentWorkflow();
    // Register in allAgentsById so the explorer can find it
    WorkflowStore.registerAgent(WorkflowStore.getCurrentAgent());
    WorkflowStore.setRootId(WorkflowStore.getCurrentId());
    // Place a Start node at a comfortable canvas position
    WorkflowStore.addNode('start', 200, 150);
    // Keep the default state clean so the unsaved dot does not appear immediately
    WorkflowStore.markClean();
    Canvas.render();
    PropertiesPanel.hide();
    _updateHeader();
    _updateBreadcrumb();
    _updateSemanticBtn();
    AgentRelationships.buildExplorer('#agent-explorer-list');
  }
});
