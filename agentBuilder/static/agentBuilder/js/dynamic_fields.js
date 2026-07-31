/* dynamic_fields.js — renders form fields from a node's formSchema (schema-driven, no per-node hardcoding) */

const DynamicFields = (() => {

  // ── Path helpers ──────────────────────────────────────────────────────────

  function _get(obj, dotPath) {
    if (!dotPath) return obj;
    return dotPath.split('.').reduce((cur, k) => (cur != null ? cur[k] : undefined), obj);
  }

  function _set(obj, dotPath, value) {
    const keys = dotPath.split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = {};
      cur = cur[k];
    }
    cur[keys[keys.length - 1]] = value;
  }

  function _uid() { return Math.random().toString(36).slice(2, 8); }

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ── Change handler ────────────────────────────────────────────────────────

  // Paths whose change should trigger a canvas node re-render
  const _REFRESH_PATHS = ['name', 'config.model', 'config.toolName', 'config.agenticWorkflowId',
                          'config.rules', 'config.color'];

  function _applyChange(nodeId, dotPath, value) {
    WorkflowStore.updateNodePath(nodeId, dotPath, value);
    if (_REFRESH_PATHS.some(p => dotPath === p || dotPath.startsWith(p + '.'))) {
      Canvas.refreshNode(nodeId);
    }
    $(document).trigger('workflow-dirty');
  }

  // ── Main entry point ──────────────────────────────────────────────────────

  function renderSections($container, node) {
    $container.empty();
    const def = WorkflowStore.getNodeTypeDef(node.type);
    if (!def) return;

    const sections = (def.formSchema && def.formSchema.sections) || [];
    sections.forEach((sec, idx) => {
      if (sec.type === 'accordion') {
        $container.append(_buildAccordion(sec, node, idx));
      } else {
        $container.append(_buildSection(sec, node));
      }
    });

    // Always append the raw-config accordion at the bottom
    $container.append(_buildRawConfigAccordion(node));
  }

  // ── Section renderers ─────────────────────────────────────────────────────

  function _buildSection(sec, node) {
    const $sec = $(`<div class="prop-section"></div>`);
    $sec.append(`<div class="prop-section-title">${_esc(sec.title || '')}</div>`);
    (sec.fields || []).forEach(f => $sec.append(_buildField(f, node)));
    return $sec;
  }

  function _buildAccordion(sec, node, idx) {
    const uid = `acc-${_uid()}`;
    const open = sec.defaultOpen ? 'show' : '';
    const $wrap = $(`
      <div class="prop-section prop-accordion">
        <div class="prop-section-title d-flex align-items-center justify-content-between"
             style="cursor:pointer" data-bs-toggle="collapse" data-bs-target="#${uid}" aria-expanded="${!!sec.defaultOpen}">
          <span>${_esc(sec.label || sec.title || '')}</span>
          <i class="bi-chevron-down df-chevron" style="font-size:10px;transition:transform .2s"></i>
        </div>
        <div id="${uid}" class="collapse ${open}">
          <div class="df-accordion-body"></div>
        </div>
      </div>
    `);
    // Rotate chevron on toggle
    $wrap.find('[data-bs-toggle]').on('click', function () {
      const $icon = $(this).find('.df-chevron');
      const isOpen = $(`#${uid}`).hasClass('show');
      $icon.css('transform', isOpen ? '' : 'rotate(180deg)');
    });
    const $body = $wrap.find('.df-accordion-body');
    (sec.fields || []).forEach(f => $body.append(_buildField(f, node)));
    return $wrap;
  }

  function _buildRawConfigAccordion(node) {
    const uid = `raw-${_uid()}`;
    const $wrap = $(`
      <div class="prop-section prop-accordion">
        <div class="prop-section-title d-flex align-items-center justify-content-between"
             style="cursor:pointer;color:var(--text-muted)" data-bs-toggle="collapse" data-bs-target="#${uid}">
          <span>Raw Config (Advanced)</span>
          <i class="bi-chevron-down df-chevron" style="font-size:10px;transition:transform .2s"></i>
        </div>
        <div id="${uid}" class="collapse">
          <textarea class="prop-textarea text-mono" rows="6"
            style="font-size:10px;margin-top:6px">${_esc(JSON.stringify(node.config || {}, null, 2))}</textarea>
        </div>
      </div>
    `);
    $wrap.find('textarea').on('change', function () {
      try {
        const parsed = JSON.parse($(this).val());
        WorkflowStore.updateNode(node.id, { config: parsed });
        Canvas.refreshNode(node.id);
        $(document).trigger('workflow-dirty');
        $(this).css('border-color', '');
      } catch (_) {
        $(this).css('border-color', '#f38ba8');
      }
    });
    $wrap.find('[data-bs-toggle]').on('click', function () {
      const $icon = $(this).find('.df-chevron');
      const isOpen = $(`#${uid}`).hasClass('show');
      $icon.css('transform', isOpen ? '' : 'rotate(180deg)');
    });
    return $wrap;
  }

  // ── Field dispatcher ──────────────────────────────────────────────────────

  function _buildField(field, node) {
    switch (field.type) {
      case 'text':                    return _buildText(field, node);
      case 'textarea':                return _buildTextarea(field, node);
      case 'number':                  return _buildNumber(field, node);
      case 'switch':                  return _buildSwitch(field, node);
      case 'select':                  return _buildSelect(field, node);
      case 'node_select':             return _buildNodeSelect(field, node);
      case 'node_multiselect':        return _buildNodeMultiSelect(field, node);
      case 'multi_select':            return _buildMultiSelect(field, node);
      case 'code':                    return _buildCode(field, node);
      case 'markdown':                return _buildMarkdown(field, node);
      case 'json':                    return _buildJson(field, node);
      case 'variable_reference':      return _buildVarRef(field, node);
      case 'target_reference':        return _buildTargetRef(field, node);
      case 'expression':              return _buildExpression(field, node);
      case 'view_template':           return _buildViewTemplate(field, node);
      case 'key_value_list':          return _buildKeyValueList(field, node);
      case 'message_list':            return _buildMessageList(field, node);
      case 'mapping_list':            return _buildMappingList(field, node);
      case 'state_update_list':       return _buildStateUpdateList(field, node);
      case 'tool_list':               return _buildToolList(field, node);
      case 'condition_builder':       return _buildConditionBuilder(field, node);
      case 'schema_builder':          return _buildSchemaBuilder(field, node);
      case 'query_var_list':          return _buildQueryVarList(field, node);
      case 'agentic_workflow_selector': return _buildAgentSelector(field, node);
      case 'relationship_status':     return _buildRelStatus(field, node);
      default:                        return _buildText(field, node);
    }
  }

  // ── Shared wrapper factory ────────────────────────────────────────────────

  function _wrap(field) {
    const req = field.required ? ' <span style="color:#f38ba8">*</span>' : '';
    const $w  = $(`<div class="prop-field"></div>`);
    $w.append(`<label class="prop-label">${_esc(field.label)}${req}</label>`);
    if (field.description) {
      $w.append(`<div class="prop-hint">${_esc(field.description)}</div>`);
    }
    return $w;
  }

  // ── Simple field builders ─────────────────────────────────────────────────

  function _buildText(field, node) {
    const val = _get(node, field.key);
    const $w  = _wrap(field);
    const $i  = $(`<input type="text" class="prop-input" value="${_esc(val != null ? val : (field.defaultValue || ''))}">`);
    $i.on('input', function () { _applyChange(node.id, field.key, $(this).val()); });
    return $w.append($i);
  }

  function _buildTextarea(field, node) {
    const val  = _get(node, field.key);
    const rows = field.rows || 3;
    const $w   = _wrap(field);
    const $t   = $(`<textarea class="prop-textarea" rows="${rows}">${_esc(val != null ? val : (field.defaultValue || ''))}</textarea>`);
    $t.on('input', function () { _applyChange(node.id, field.key, $(this).val()); });
    $w.append($t);
    VariablePicker.attach($t, node);
    return $w;
  }

  function _buildNumber(field, node) {
    const val = _get(node, field.key);
    const $w  = _wrap(field);
    const attrs = ['type="number"', `class="prop-input"`];
    if (field.min  != null) attrs.push(`min="${field.min}"`);
    if (field.max  != null) attrs.push(`max="${field.max}"`);
    if (field.step != null) attrs.push(`step="${field.step}"`);
    const cur = val != null ? val : (field.defaultValue != null ? field.defaultValue : '');
    attrs.push(`value="${_esc(String(cur))}"`);
    const $i = $(`<input ${attrs.join(' ')}>`);
    $i.on('input', function () {
      const n = parseFloat($(this).val());
      _applyChange(node.id, field.key, isNaN(n) ? $(this).val() : n);
    });
    return $w.append($i);
  }

  function _buildSwitch(field, node) {
    const val = _get(node, field.key);
    const cur = val != null ? val : (field.defaultValue || false);
    const uid = `sw-${_uid()}`;
    const $w  = $(`<div class="prop-field prop-switch-row"></div>`);
    $w.append(`
      <label class="prop-switch" for="${uid}" title="${_esc(field.label)}">
        <input type="checkbox" id="${uid}" ${cur ? 'checked' : ''}>
        <span class="prop-switch-track"></span>
      </label>
      <label class="prop-label mb-0 ms-2" for="${uid}">${_esc(field.label)}</label>
    `);
    if (field.description) $w.append(`<div class="prop-hint">${_esc(field.description)}</div>`);
    $w.find('input').on('change', function () {
      _applyChange(node.id, field.key, $(this).is(':checked'));
    });
    return $w;
  }

  function _buildSelect(field, node) {
    const val  = _get(node, field.key);
    const cur  = val != null ? val : (field.defaultValue != null ? field.defaultValue : '');
    const $w   = _wrap(field);
    const $sel = $(`<select class="prop-select"></select>`);
    (field.options || []).forEach(opt => {
      const v = typeof opt === 'string' ? opt : opt.value;
      const l = typeof opt === 'string' ? opt : opt.label;
      $sel.append(`<option value="${_esc(String(v))}"${String(v) === String(cur) ? ' selected' : ''}>${_esc(l)}</option>`);
    });
    $sel.on('change', function () { _applyChange(node.id, field.key, $(this).val()); });
    return $w.append($sel);
  }

  function _buildNodeSelect(field, node) {
    const val  = _get(node, field.key);
    const $w   = _wrap(field);
    const $sel = $('<select class="prop-select"></select>');
    $sel.append('<option value="">— None —</option>');
    const agent = WorkflowStore.getCurrentAgent();
    if (agent) {
      (agent.nodes || []).forEach(n => {
        if (n.id === node.id) return; // skip self
        const def   = WorkflowStore.getNodeTypeDef(n.type) || {};
        const label = `${n.name || n.id} (${def.label || n.type})`;
        $sel.append(
          `<option value="${_esc(n.id)}"${val === n.id ? ' selected' : ''}>${_esc(label)}</option>`
        );
      });
    }
    $sel.on('change', function () {
      _applyChange(node.id, field.key, $(this).val() || null);
    });
    return $w.append($sel);
  }

  function _buildNodeMultiSelect(field, node) {
    const raw  = _get(node, field.key);
    // backwards-compat: null → [], single string → [string]
    let items  = Array.isArray(raw) ? raw.filter(Boolean)
               : (raw ? [raw] : []);

    const $w    = _wrap(field);
    const $wrap = $('<div class="df-list-wrap"></div>');
    const $rows = $('<div class="df-list-rows"></div>');

    // ── helpers ───────────────────────────────────────────────
    const _nodeLabel = (id) => {
      const a = WorkflowStore.getCurrentAgent();
      if (!a) return id;
      const n = (a.nodes || []).find(nd => nd.id === id);
      if (!n) return id;
      const def = WorkflowStore.getNodeTypeDef(n.type) || {};
      return `${n.name || n.id} (${def.label || n.type})`;
    };

    const _findHandoffEdge = (targetId) => {
      const a = WorkflowStore.getCurrentAgent();
      if (!a) return null;
      return (a.edges || []).find(
        e => e.source === node.id && e.target === targetId &&
             e.data && e.data.handoff === true
      ) || null;
    };

    const _addEdgeForTarget = (targetId) => {
      if (_findHandoffEdge(targetId)) return;
      const a = WorkflowStore.getCurrentAgent();
      if (!a) return;

      // Re-use any existing wire between the same two nodes.
      const existing = (a.edges || []).find(
        e => e.source === node.id && e.target === targetId
      );
      if (existing) {
        existing.data = Object.assign(existing.data || {}, { handoff: true });
        WorkflowStore.markDirty();
        $(document).trigger('workflow-dirty');
        return;
      }

      // Create edge using the dedicated bottom handle for this target.
      // config.handoffTarget must already be saved before calling this so that
      // Canvas.refreshNode renders the new bottom handle.
      const handleId = `handoff-${targetId}`;
      const edge = WorkflowStore.addEdge(node.id, handleId, targetId, null);
      if (!edge) return;
      edge.data = Object.assign(edge.data || {}, { handoff: true });

      // refreshNode re-renders the agent node (adding the bottom handle) and
      // then calls _redrawEdgesForNode which draws the wire from that handle.
      Canvas.refreshNode(node.id);
      $(document).trigger('workflow-dirty');
    };

    const _removeEdgeForTarget = (targetId) => {
      const edge = _findHandoffEdge(targetId);
      if (edge) {
        Canvas.removeEdge(edge.id);
        WorkflowStore.deleteEdge(edge.id);
      }
      // config.handoffTarget must already be saved before this call so that
      // Canvas.refreshNode renders the node without the removed handle.
      Canvas.refreshNode(node.id);
      $(document).trigger('workflow-dirty');
    };

    // ── list rows ─────────────────────────────────────────────
    const _renderRows = () => {
      $rows.empty();
      if (!items.length) {
        $rows.append('<div style="font-size:11px;color:var(--text-muted);padding:2px 0">No handoff targets added.</div>');
        return;
      }
      items.forEach((targetId, i) => {
        const $r = $(`
          <div class="df-list-row d-flex gap-1 mb-1 align-items-center">
            <span class="prop-input" style="flex:1;cursor:default;user-select:none;font-size:11px">${_esc(_nodeLabel(targetId))}</span>
            <button class="df-del-btn" title="Remove handoff"><i class="bi-x-lg"></i></button>
          </div>
        `);
        $r.find('.df-del-btn').on('click', () => {
          const removedId = items[i];
          items.splice(i, 1);
          // Save config FIRST so Canvas.refreshNode removes the handle correctly.
          _saveList($wrap, node.id, field.key, items);
          _removeEdgeForTarget(removedId);
          _renderRows();
          _refreshDropdown();
        });
        $rows.append($r);
      });
    };

    // ── dropdown — selecting immediately adds the target (no Add button) ──
    const $sel = $('<select class="prop-select mt-1"></select>');

    const _refreshDropdown = () => {
      $sel.empty();
      $sel.append('<option value="">＋ Add handoff target…</option>');
      const a = WorkflowStore.getCurrentAgent();
      if (a) {
        (a.nodes || []).forEach(n => {
          if (n.id === node.id || items.includes(n.id)) return;
          const def   = WorkflowStore.getNodeTypeDef(n.type) || {};
          const label = `${n.name || n.id} (${def.label || n.type})`;
          $sel.append(`<option value="${_esc(n.id)}">${_esc(label)}</option>`);
        });
      }
    };

    $sel.on('change', function () {
      const chosen = $(this).val();
      $(this).val('');           // reset to placeholder immediately
      if (!chosen || items.includes(chosen)) return;
      items.push(chosen);
      // Save config FIRST so Canvas.refreshNode sees the updated handoffTarget
      // and renders the new bottom handle before drawing the wire.
      _saveList($wrap, node.id, field.key, items);
      _addEdgeForTarget(chosen);
      _renderRows();
      _refreshDropdown();
    });

    $wrap.append($rows, $sel);
    _renderRows();
    _refreshDropdown();
    return $w.append($wrap);
  }

  function _buildMultiSelect(field, node) {
    const val = _get(node, field.key) || [];
    const $w  = _wrap(field);
    const $sel = $(`<select class="prop-select" multiple size="4"></select>`);
    (field.options || []).forEach(opt => {
      const v = typeof opt === 'string' ? opt : opt.value;
      const l = typeof opt === 'string' ? opt : opt.label;
      const sel = val.includes(v) ? ' selected' : '';
      $sel.append(`<option value="${_esc(String(v))}"${sel}>${_esc(l)}</option>`);
    });
    $sel.on('change', function () {
      const chosen = $(this).val() || [];
      _applyChange(node.id, field.key, chosen);
    });
    return $w.append($sel);
  }

  function _buildCode(field, node) {
    const val = _get(node, field.key);
    const cur = val != null ? val : (field.defaultValue || '');
    const req = field.required ? ' <span style="color:#f38ba8">*</span>' : '';

    const $w = $('<div class="prop-field"></div>');

    // Header row: label + copy + Test Script buttons
    const $hdr = $(`
      <div class="ce-header d-flex align-items-center justify-content-between">
        <label class="prop-label mb-0">${_esc(field.label)}${req}</label>
        <div class="d-flex gap-1 align-items-center">
          <button type="button" class="ce-btn ce-copy-btn" title="Copy code">
            <i class="bi-clipboard"></i>
          </button>
          <button type="button" class="ce-btn ce-test-btn">
            <i class="bi-play-fill me-1" style="font-size:9px"></i>Test Script
          </button>
        </div>
      </div>
    `);

    // CodeMirror mount target
    const uid    = `ce-${_uid()}`;
    const $wrap  = $(`<div class="ce-wrap" id="${uid}" data-node-id="${_esc(node.id)}"></div>`);
    $w.append($hdr, $wrap);

    // Resolve CodeMirror mode from current config
    const _mode = () => {
      const n = WorkflowStore.getNode ? WorkflowStore.getNode(node.id) : null;
      const lang = (n && n.config && n.config.language) || (node.config && node.config.language) || 'javascript';
      return lang === 'python' ? 'python' : 'javascript';
    };

    // Initialize after element is inserted into the DOM
    setTimeout(() => {
      if (!window.CodeMirror || $wrap.data('cm')) return;
      const cm = CodeMirror($wrap[0], {
        value:              cur,
        mode:               _mode(),
        theme:              'dracula',
        lineNumbers:        true,
        tabSize:            2,
        indentWithTabs:     false,
        lineWrapping:       false,
        styleActiveLine:    true,
        extraKeys: {
          Tab:      cm => cm.replaceSelection('  '),
          'Ctrl-/': 'toggleComment',
        },
      });
      $wrap.data('cm', cm);

      cm.on('change', () => _applyChange(node.id, field.key, cm.getValue()));

      // Keep mode in sync when language select changes
      $(document).on(`workflow-dirty.${uid}`, () => {
        const newMode = _mode();
        if (cm.getOption('mode') !== newMode) cm.setOption('mode', newMode);
      });
    }, 0);

    // Teardown namespace listener when the prop field is removed from DOM
    $w.on('remove', () => $(document).off(`.${uid}`));

    // Copy button
    $hdr.find('.ce-copy-btn').on('click', function () {
      const cm  = $wrap.data('cm');
      const txt = cm ? cm.getValue() : cur;
      navigator.clipboard.writeText(txt).catch(() => {});
      $(this).html('<i class="bi-clipboard-check"></i>');
      setTimeout(() => $(this).html('<i class="bi-clipboard"></i>'), 1500);
    });

    // Test Script button
    $hdr.find('.ce-test-btn').on('click', () => _openScriptTest(node, $wrap));

    return $w;
  }

  function _openScriptTest(node, $wrap) {
    const cm     = $wrap.data('cm');
    const code   = cm ? cm.getValue() : (_get(node, 'config.code') || '');
    const inputs = (node.config && node.config.inputs) || [];
    const lang   = (node.config && node.config.language) || 'javascript';

    // Build initial mock JSON: { "input": { key: "" ... } }
    const mockObj = { input: {} };
    inputs.forEach(inp => { if (inp.key) mockObj.input[inp.key] = ''; });
    const mockJson = JSON.stringify(mockObj, null, 2);

    const $modal = $(`
      <div class="st-modal-overlay">
        <div class="st-modal st-modal-wide">
          <div class="st-modal-header d-flex align-items-center justify-content-between">
            <span style="font-weight:600;font-size:13px">
              <i class="bi-terminal me-2" style="color:#a6e3a1"></i>Test Script
            </span>
            <div class="d-flex gap-2 align-items-center">
              <button type="button" class="st-run-btn-main">
                <i class="bi-play-fill me-1" style="font-size:10px"></i>Run
              </button>
              <button type="button" class="st-close-btn" title="Close"><i class="bi-x-lg"></i></button>
            </div>
          </div>
          <div class="st-body-layout">
            <div class="st-left-panel">
              <div class="st-panel-label">Code</div>
              <div class="st-code-cm"></div>
            </div>
            <div class="st-right-panel">
              <div class="st-mock-panel">
                <div class="st-panel-label">Mock Data <span class="st-panel-sub">— user provided</span></div>
                <textarea class="st-mock-textarea" spellcheck="false">${_esc(mockJson)}</textarea>
              </div>
              <div class="st-output-panel">
                <div class="st-panel-label">Output</div>
                <div class="st-output-area">
                  <span style="color:var(--text-muted);font-size:11px">Click Run to execute the script.</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `);

    $('body').append($modal);

    // Mount editable CodeMirror in the left panel
    let dialogCm = null;
    if (window.CodeMirror) {
      dialogCm = CodeMirror($modal.find('.st-code-cm')[0], {
        value:           code,
        mode:            lang === 'python' ? 'python' : 'javascript',
        theme:           'dracula',
        lineNumbers:     true,
        tabSize:         2,
        indentWithTabs:  false,
        lineWrapping:    false,
        styleActiveLine: true,
        extraKeys: {
          Tab:      cm => cm.replaceSelection('  '),
          'Ctrl-/': 'toggleComment',
        },
      });
      dialogCm.setSize('100%', '100%');
    } else {
      $modal.find('.st-code-cm').html(
        `<pre style="margin:0;padding:10px;font-size:11px;font-family:monospace;
          color:#cdd6f4;overflow:auto;height:100%">${_esc(code)}</pre>`
      );
    }

    $modal.find('.st-close-btn').on('click', () => $modal.remove());
    $modal.on('click', e => { if ($(e.target).is('.st-modal-overlay')) $modal.remove(); });

    $modal.find('.st-run-btn-main').on('click', function () {
      const $out    = $modal.find('.st-output-area').empty();
      const runCode = dialogCm ? dialogCm.getValue() : code;

      // Parse mock data
      let input = {};
      try {
        const parsed = JSON.parse($modal.find('.st-mock-textarea').val());
        input = (parsed && typeof parsed.input === 'object') ? parsed.input : parsed;
      } catch (e) {
        $out.html(`<div style="color:#f38ba8;font-size:11px">
          <strong>Invalid JSON:</strong> ${_esc(e.message)}</div>`);
        return;
      }

      if (lang !== 'javascript') {
        $out.html(`<div style="color:var(--text-muted);font-size:11px">
          ${_esc(lang.charAt(0).toUpperCase() + lang.slice(1))} scripts run server-side only.
          Deploy the workflow to test this script.</div>`);
        return;
      }

      try {
        const logs = [];
        const mock$ = {
          log:   (...a) => logs.push(a.map(v => typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v)).join(' ')),
          warn:  (...a) => logs.push('[warn]  ' + a.map(String).join(' ')),
          error: (...a) => logs.push('[error] ' + a.map(String).join(' ')),
        };
        // eslint-disable-next-line no-new-func
        const fn  = new Function('input', 'console', runCode);
        const ret = fn(input, mock$);

        const pre = s => `<pre class="st-pre">${_esc(s)}</pre>`;
        let html  = '';
        if (logs.length) {
          html += `<div class="st-out-block">
            <span class="st-out-label">Console</span>${pre(logs.join('\n'))}</div>`;
        }
        html += `<div class="st-out-block">
          <span class="st-out-label" style="color:#a6e3a1">Return value</span>
          ${pre(JSON.stringify(ret, null, 2))}</div>`;
        $out.html(html);
      } catch (err) {
        $out.html(`<div style="color:#f38ba8;font-size:11px">
          <strong>Error:</strong> ${_esc(err.message)}</div>`);
      }
    });
  }

  function _buildMarkdown(field, node) {
    const val = _get(node, field.key);
    const cur = val != null ? val : (field.defaultValue || '');
    const req = field.required ? ' <span style="color:#f38ba8">*</span>' : '';
    const uid = `mde-${_uid()}`;
    const $w  = $('<div class="prop-field"></div>');
    $w.append(`<label class="prop-label">${_esc(field.label)}${req}</label>`);
    if (field.description) $w.append(`<div class="prop-hint">${_esc(field.description)}</div>`);
    $w.append(`<div class="mde-wrap"><textarea id="${uid}"></textarea></div>`);

    setTimeout(() => {
      const ta = document.getElementById(uid);
      if (!ta || !window.EasyMDE) return;
      const mde = new EasyMDE({
        element:      ta,
        initialValue: cur,
        spellChecker: false,
        status:       false,
        toolbar: ['bold','italic','heading','|','unordered-list','ordered-list','code','|','preview','side-by-side'],
        minHeight:    '80px',
        autofocus:    false,
      });
      mde.codemirror.on('change', () => _applyChange(node.id, field.key, mde.value()));
      VariablePicker.attachMde(mde, node);

      // Vertically resizable via .mde-wrap's CSS resize handle
      const _mdeWrap = $w.find('.mde-wrap')[0];
      const _syncMdeHeight = () => {
        const tb  = _mdeWrap ? _mdeWrap.querySelector('.editor-toolbar') : null;
        const newH = Math.max(80, (_mdeWrap ? _mdeWrap.clientHeight : 200) - (tb ? tb.offsetHeight : 0));
        mde.codemirror.setSize('100%', newH + 'px');
      };
      if (_mdeWrap && window.ResizeObserver) {
        const _ro = new ResizeObserver(_syncMdeHeight);
        _ro.observe(_mdeWrap);
        _syncMdeHeight(); // enforce compact height on first render
        $w.on('remove', () => { _ro.disconnect(); try { mde.toTextArea(); } catch (_) {} });
      } else {
        _syncMdeHeight();
        $w.on('remove', () => { try { mde.toTextArea(); } catch (_) {} });
      }
    }, 0);

    return $w;
  }

  function _buildJson(field, node) {
    const val  = _get(node, field.key);
    const str  = val != null ? JSON.stringify(val, null, 2) : '{}';
    const $w   = _wrap(field);
    const $t   = $(`<textarea class="prop-textarea text-mono" rows="${field.rows || 4}" style="font-size:10px">${_esc(str)}</textarea>`);
    $t.on('change', function () {
      try {
        const parsed = JSON.parse($(this).val());
        _applyChange(node.id, field.key, parsed);
        $(this).css('border-color', '');
      } catch (_) { $(this).css('border-color', '#f38ba8'); }
    });
    return $w.append($t);
  }

  // ── Variable-aware inputs ─────────────────────────────────────────────────

  function _buildVarRef(field, node) {
    const val = _get(node, field.key);
    const $w  = _wrap(field);
    const $i  = $(`<input type="text" class="prop-input" placeholder="{{variable}}" value="${_esc(val != null ? val : (field.defaultValue || ''))}">`);
    $i.on('input', function () { _applyChange(node.id, field.key, $(this).val()); });
    VariablePicker.attach($i, node);
    return $w.append($i);
  }

  // target_reference — plain text input with target variable picker (writable destinations)
  function _buildTargetRef(field, node) {
    const val = _get(node, field.key);
    const $w  = _wrap(field);
    const $i  = $(`<input type="text" class="prop-input" placeholder="flow.variableName" value="${_esc(val != null ? val : (field.defaultValue || ''))}">`);
    $i.on('input', function () { _applyChange(node.id, field.key, $(this).val()); });
    VariablePicker.attachTarget($i, node);
    return $w.append($i);
  }

  function _buildExpression(field, node) {
    const val  = _get(node, field.key);
    const rows = field.rows || 2;
    const $w   = _wrap(field);
    if (rows > 1) {
      const $t = $(`<textarea class="prop-textarea" rows="${rows}" placeholder="Value or {{variable}}">${_esc(val != null ? val : (field.defaultValue || ''))}</textarea>`);
      $t.on('input', function () { _applyChange(node.id, field.key, $(this).val()); });
      VariablePicker.attach($t, node);
      return $w.append($t);
    }
    const $i = $(`<input type="text" class="prop-input" placeholder="Value or {{variable}}" value="${_esc(val != null ? val : (field.defaultValue || ''))}">`);
    $i.on('input', function () { _applyChange(node.id, field.key, $(this).val()); });
    VariablePicker.attach($i, node);
    return $w.append($i);
  }

  // ── View node: mode switcher (HTML Template vs Template Config) ──────────

  function _buildViewTemplate(field, node) {
    const mode    = _get(node, 'config.viewMode') || 'html_template';
    const htmlVal = _get(node, 'config.htmlTemplate') || '';
    const cfgVal  = _get(node, 'config.templateConfig') || '';
    const req     = field.required ? ' <span style="color:#f38ba8">*</span>' : '';
    const _cfgDefault = '{\n  "data": {},\n  "html_template": "",\n  "attached_config": {}\n}';

    const $w = $('<div class="prop-field"></div>');
    $w.append(`<label class="prop-label">HTML Template${req}</label>`);

    // ── Mode dropdown ─────────────────────────────────────────────────────
    const $mode = $(`
      <select class="prop-select" style="margin-top:4px;margin-bottom:8px">
        <option value="html_template"   ${mode === 'html_template'   ? 'selected' : ''}>HTML Template</option>
        <option value="template_config" ${mode === 'template_config' ? 'selected' : ''}>Template Config</option>
      </select>
    `);

    // ── HTML pane ─────────────────────────────────────────────────────────
    const $htmlPane = $(`<div class="vt-pane"${mode !== 'html_template'   ? ' style="display:none"' : ''}></div>`);
    $htmlPane.append('<div class="prop-hint">Write HTML. Use {{variable.path}} to embed node results or flow variables.</div>');
    const $htmlTa = $(`<textarea class="prop-textarea" rows="10" placeholder="Write HTML or use {{variable.path}}">${_esc(htmlVal)}</textarea>`);
    $htmlTa.on('input', function () { _applyChange(node.id, 'config.htmlTemplate', $(this).val()); });
    VariablePicker.attach($htmlTa, node);
    $htmlPane.append($htmlTa);

    // ── Template config pane (CodeMirror JSON editor) ────────────────────
    const $cfgPane = $(`<div class="vt-pane"${mode !== 'template_config' ? ' style="display:none"' : ''}></div>`);
    $cfgPane.append('<div class="prop-hint">Provide a template config. Values may use {{variable.path}} references.</div>');

    // Normalise stored value to a formatted JSON string for display.
    // Replace Python-style literals so previously saved configs parse cleanly.
    const _toParseable = s => s
      .replace(/\bTrue\b/g,  'true')
      .replace(/\bFalse\b/g, 'false')
      .replace(/\bNone\b/g,  'null');

    let _cfgStr = _cfgDefault;
    if (cfgVal && typeof cfgVal === 'object') {
      try { _cfgStr = JSON.stringify(cfgVal, null, 2); } catch (_) {}
    } else if (typeof cfgVal === 'string' && cfgVal.trim()) {
      try { _cfgStr = JSON.stringify(JSON.parse(_toParseable(cfgVal)), null, 2); }
      catch (_) { _cfgStr = cfgVal; }
    }

    const $cfgWrap = $('<div class="vt-json-wrap"></div>');
    const $cfgTa   = $('<textarea></textarea>').val(_cfgStr);
    const $jsonErr = $('<div class="vt-json-err" style="display:none"></div>');
    $cfgWrap.append($cfgTa);
    $cfgPane.append($cfgWrap).append($jsonErr);

    // Initialise CodeMirror after the element is in the DOM.
    let _jsonCm = null;
    const _initJsonCm = () => {
      if (_jsonCm) return;
      _jsonCm = CodeMirror.fromTextArea($cfgTa[0], {
        mode:              { name: 'javascript', json: true },
        theme:             'dracula',
        lineNumbers:       true,
        lineWrapping:      false,
        tabSize:           2,
        indentWithTabs:    false,
        autoCloseBrackets: true,
        matchBrackets:     true,
      });
      _jsonCm.on('change', function () {
        const raw = _jsonCm.getValue();
        try {
          const parsed = JSON.parse(raw);
          $jsonErr.hide();
          _applyChange(node.id, 'config.templateConfig', parsed);
        } catch (e) {
          $jsonErr.text('Invalid JSON: ' + e.message).show();
        }
      });
    };

    // ── Mode switch handler ───────────────────────────────────────────────
    $mode.on('change', function () {
      const m = $(this).val();
      _applyChange(node.id, 'config.viewMode', m);
      if (m === 'html_template') {
        $htmlPane.show();
        $cfgPane.hide();
      } else {
        $htmlPane.hide();
        $cfgPane.show();
        _initJsonCm();
        setTimeout(() => { if (_jsonCm) _jsonCm.refresh(); }, 0);
      }
    });

    // If starting in template_config mode, init the editor immediately.
    if (mode === 'template_config') {
      setTimeout(() => { _initJsonCm(); if (_jsonCm) _jsonCm.refresh(); }, 0);
    }

    return $w.append($mode).append($htmlPane).append($cfgPane);
  }

  // ── List-type fields ──────────────────────────────────────────────────────

  function _listContainer(addLabel) {
    return $(`
      <div class="df-list-wrap">
        <div class="df-list-rows"></div>
        <button type="button" class="df-add-btn">
          <i class="bi-plus-lg me-1"></i>${_esc(addLabel)}
        </button>
      </div>
    `);
  }

  function _saveList($wrap, nodeId, dotPath, items) {
    _applyChange(nodeId, dotPath, items);
    // Re-render the items count badge if present
    $wrap.find('.df-list-count').text(`${items.length}`);
  }

  // key_value_list — [{key, value}] or [{key, type, value}] when field.showType is true
  const _KV_TYPES = ['string', 'number', 'boolean', 'array', 'object'];
  function _buildKeyValueList(field, node) {
    const raw      = _get(node, field.key);
    const showType = !!field.showType;
    let items = [];
    if (Array.isArray(raw)) {
      items = raw.map(r => ({
        key:   r.key   || '',
        ...(showType && { type: r.type || 'string' }),
        value: r.value || '',
      }));
    } else if (raw && typeof raw === 'object') {
      items = Object.entries(raw).map(([k, v]) => ({
        key: k,
        ...(showType && { type: 'string' }),
        value: String(v),
      }));
    }
    const pkPh   = field.placeholderKey || 'Key';
    const pvPh   = field.placeholderVal || 'Value or {{var}}';
    const addLbl = field.addLabel       || 'Add Row';
    const $w    = _wrap(field);
    const $list = _listContainer(addLbl);
    const $rows = $list.find('.df-list-rows');

    const _typeOpts = cur => _KV_TYPES.map(t =>
      `<option value="${t}"${t === cur ? ' selected' : ''}>${t}</option>`
    ).join('');

    const _renderRows = () => {
      $rows.empty();
      items.forEach((row, i) => {
        const typeHtml = showType
          ? `<select class="prop-select df-kv-type" style="flex:0 0 82px" title="Type">${_typeOpts(row.type || 'string')}</select>`
          : '';
        const $r = $(`
          <div class="df-list-row d-flex gap-1 mb-1 align-items-center">
            <input type="text" class="prop-input df-kv-key" placeholder="${_esc(pkPh)}" value="${_esc(row.key)}" style="flex:1">
            ${typeHtml}
            <input type="text" class="prop-input df-kv-val" placeholder="${_esc(pvPh)}" value="${_esc(row.value)}" style="flex:1.5">
            <button class="df-del-btn" title="Remove"><i class="bi-trash3"></i></button>
          </div>
        `);
        $r.find('.df-kv-key').on('input', function () {
          items[i].key = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        if (showType) {
          $r.find('.df-kv-type').on('change', function () {
            items[i].type = $(this).val();
            _saveList($list, node.id, field.key, items);
          });
        }
        $r.find('.df-kv-val').on('input', function () {
          items[i].value = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-del-btn').on('click', () => {
          items.splice(i, 1);
          _renderRows();
          _saveList($list, node.id, field.key, items);
        });
        $rows.append($r);
        VariablePicker.attachSource($r.find('.df-kv-val'), node);
      });
    };

    $list.find('.df-add-btn').on('click', () => {
      items.push({ key: '', ...(showType && { type: 'string' }), value: '' });
      _renderRows();
      _saveList($list, node.id, field.key, items);
    });

    _renderRows();
    return $w.append($list);
  }

  // message_list — [{role, content}]
  function _buildMessageList(field, node) {
    const raw   = _get(node, field.key);
    let items   = Array.isArray(raw) ? raw.map(r => ({ role: r.role || 'system', content: r.content || '' })) : [];
    const $w    = _wrap(field);
    const $list = _listContainer('Add Message');
    const $rows = $list.find('.df-list-rows');
    let _mdes   = [];
    let _ros    = [];

    const _destroyMdes = () => {
      _ros.forEach(ro => ro.disconnect());
      _ros = [];
      _mdes.forEach(m => { try { m.toTextArea(); } catch (_) {} });
      _mdes = [];
    };

    const _renderRows = () => {
      _destroyMdes();
      $rows.empty();
      items.forEach((msg, i) => {
        const taId = `mde-msg-${_uid()}`;
        const $r = $(`
          <div class="df-list-row df-msg-row mb-2" style="border:1px solid var(--border-color);border-radius:5px;padding:6px">
            <div class="d-flex align-items-center gap-1 mb-1">
              <select class="prop-select" style="flex:0 0 100px">
                <option value="system"    ${msg.role==='system'   ?'selected':''}>system</option>
                <option value="user"      ${msg.role==='user'     ?'selected':''}>user</option>
                <option value="assistant" ${msg.role==='assistant'?'selected':''}>assistant</option>
              </select>
              <button class="df-del-btn ms-auto" title="Remove"><i class="bi-trash3"></i></button>
            </div>
            <div class="mde-wrap"><textarea id="${taId}"></textarea></div>
          </div>
        `);
        $r.find('select').on('change', function () {
          items[i].role = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-del-btn').on('click', () => {
          items.splice(i, 1);
          _renderRows();
          _saveList($list, node.id, field.key, items);
        });
        $rows.append($r);
        setTimeout(() => {
          const ta = document.getElementById(taId);
          if (!ta || !window.EasyMDE) return;
          const mde = new EasyMDE({
            element:      ta,
            initialValue: msg.content,
            spellChecker: false,
            status:       false,
            toolbar: ['bold','italic','heading','|','unordered-list','ordered-list','code','|','preview','side-by-side'],
            minHeight:    '80px',
            autofocus:    false,
          });
          _mdes.push(mde);
          mde.codemirror.on('change', () => {
            items[i].content = mde.value();
            _saveList($list, node.id, field.key, items);
          });
          VariablePicker.attachMde(mde, node);

          const _msgWrap = ta.closest('.mde-wrap');
          const _syncH = () => {
            const tb   = _msgWrap ? _msgWrap.querySelector('.editor-toolbar') : null;
            const newH = Math.max(80, (_msgWrap ? _msgWrap.clientHeight : 200) - (tb ? tb.offsetHeight : 0));
            mde.codemirror.setSize('100%', newH + 'px');
          };
          if (_msgWrap && window.ResizeObserver) {
            const ro = new ResizeObserver(_syncH);
            ro.observe(_msgWrap);
            _ros.push(ro);
          }
          _syncH();
        }, 0);
      });
    };

    $list.find('.df-add-btn').on('click', () => {
      items.push({ role: 'user', content: '' });
      _renderRows();
      _saveList($list, node.id, field.key, items);
    });

    _renderRows();
    return $w.append($list);
  }

  // mapping_list — [{key, type, value}]
  const _MAP_TYPES = ['string','number','boolean','array','object','variable'];
  function _buildMappingList(field, node) {
    const raw   = _get(node, field.key);
    let items   = Array.isArray(raw) ? raw.map(r => ({ key: r.key||'', type: r.type||'string', value: r.value||'' })) : [];
    const $w    = _wrap(field);
    const $list = _listContainer('Add Mapping');
    const $rows = $list.find('.df-list-rows');

    const _renderRows = () => {
      $rows.empty();
      items.forEach((row, i) => {
        const typeOpts = _MAP_TYPES.map(t =>
          `<option value="${t}" ${row.type===t?'selected':''}>${t}</option>`).join('');
        const $r = $(`
          <div class="df-list-row d-flex gap-1 mb-1 align-items-center">
            <input type="text" class="prop-input df-m-key" placeholder="Key"   value="${_esc(row.key)}" style="flex:2">
            <select class="prop-select" style="flex:1.5">${typeOpts}</select>
            <input type="text" class="prop-input df-m-val" placeholder="Value or {{var}}" value="${_esc(row.value)}" style="flex:3">
            <button class="df-del-btn" title="Remove"><i class="bi-trash3"></i></button>
          </div>
        `);
        $r.find('.df-m-key').on('input', function () {
          items[i].key = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('select').on('change', function () {
          items[i].type = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-m-val').on('input', function () {
          items[i].value = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-del-btn').on('click', () => {
          items.splice(i, 1);
          _renderRows();
          _saveList($list, node.id, field.key, items);
        });
        $rows.append($r);
        VariablePicker.attachSource($r.find('.df-m-val'), node);
      });
    };

    $list.find('.df-add-btn').on('click', () => {
      items.push({ key: '', type: 'string', value: '' });
      _renderRows();
      _saveList($list, node.id, field.key, items);
    });

    _renderRows();
    return $w.append($list);
  }

  // state_update_list — [{role, path, operation, value}]
  const _STATE_OPS   = ['set','append','extend','merge','increment','remove','clear'];
  const _STATE_ROLES = ['system','user','assistant'];
  function _buildStateUpdateList(field, node) {
    const raw   = _get(node, field.key);
    let items   = Array.isArray(raw) ? raw.map(r => ({ role: r.role||'system', path: r.path||'', operation: r.operation||'set', value: r.value||'' })) : [];
    const $w    = _wrap(field);
    const $list = _listContainer('Add Update');
    const $rows = $list.find('.df-list-rows');

    const _renderRows = () => {
      $rows.empty();
      items.forEach((row, i) => {
        const opOpts   = _STATE_OPS.map(o => `<option value="${o}" ${row.operation===o?'selected':''}>${o}</option>`).join('');
        const roleOpts = _STATE_ROLES.map(r => `<option value="${r}" ${row.role===r?'selected':''}>${r}</option>`).join('');
        const $r = $(`
          <div class="df-list-row d-flex gap-1 mb-1 align-items-center">
            <select class="prop-select df-su-role" style="flex:0 0 82px" title="Role">${roleOpts}</select>
            <input type="text" class="prop-input df-su-val" placeholder="Source or {{path}}" value="${_esc(row.value)}" style="flex:2.5">
            <select class="prop-select df-su-op" style="flex:1.5">${opOpts}</select>
            <input type="text" class="prop-input df-su-path" placeholder="target.variable" value="${_esc(row.path)}" style="flex:2">
            <button class="df-del-btn" title="Remove"><i class="bi-trash3"></i></button>
          </div>
        `);
        $r.find('.df-su-role').on('change', function () {
          items[i].role = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-su-path').on('input', function () {
          items[i].path = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-su-op').on('change', function () {
          items[i].operation = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-su-val').on('input', function () {
          items[i].value = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-del-btn').on('click', () => {
          items.splice(i, 1);
          _renderRows();
          _saveList($list, node.id, field.key, items);
        });
        $rows.append($r);
        // Attach pickers after DOM insertion so _wrapInput can use $input.after()
        VariablePicker.attachTarget($r.find('.df-su-path'), node);
        VariablePicker.attachSource($r.find('.df-su-val'), node);
      });
    };

    $list.find('.df-add-btn').on('click', () => {
      items.push({ role: 'system', path: '', operation: 'set', value: '' });
      _renderRows();
      _saveList($list, node.id, field.key, items);
    });

    _renderRows();
    return $w.append($list);
  }

  // tool_list — [{name, type, description, mcp?}]
  const _TOOL_TYPES = ['function','handoff','ui_view','mcp'];

  function _buildMcpLinkRow(row, idx, node) {
    const mcp      = row.mcp;
    const hasCfg   = mcp && mcp.serverName;
    const toolCnt  = (mcp && Array.isArray(mcp.configuredTools)) ? mcp.configuredTools.length : 0;
    const summary  = hasCfg
      ? `MCP: ${_esc(mcp.serverName)} · ${_esc(mcp.transportType || '')} · ${toolCnt} configured tool${toolCnt !== 1 ? 's' : ''}`
      : '';
    const $row = $(`
      <div class="mcp-link-row">
        ${summary ? `<div class="mcp-cfg-summary">${summary}</div>` : ''}
        <a href="javascript:void(0)" class="mcp-configure-link">
          <i class="bi-gear me-1" style="font-size:10px"></i>Configure MCP Tools
        </a>
      </div>
    `);
    $row.find('.mcp-configure-link').on('click', () => {
      if (typeof MCPModal !== 'undefined') MCPModal.open(node.id, idx);
    });
    return $row;
  }

  function _buildToolList(field, node) {
    const raw   = _get(node, field.key);
    // Spread the full row object so the `mcp` property is preserved through saves
    let items   = Array.isArray(raw) ? raw.map(r => ({
      ...r,
      name:        r.name        || '',
      type:        r.type        || 'function',
      description: r.description || '',
    })) : [];
    const $w    = _wrap(field);
    const $list = _listContainer('Add Tool');
    const $rows = $list.find('.df-list-rows');

    const _renderRows = () => {
      $rows.empty();
      items.forEach((row, i) => {
        const typeOpts = _TOOL_TYPES.map(t => `<option value="${t}" ${row.type===t?'selected':''}>${t}</option>`).join('');
        const $r = $(`
          <div class="df-list-row mb-2" style="border:1px solid var(--border-color);border-radius:5px;padding:6px">
            <div class="d-flex gap-1 align-items-center mb-1">
              <input type="text" class="prop-input df-t-name" placeholder="Tool name" value="${_esc(row.name)}" style="flex:2">
              <select class="prop-select" style="flex:1.5">${typeOpts}</select>
              <button class="df-del-btn" title="Remove"><i class="bi-trash3"></i></button>
            </div>
            <input type="text" class="prop-input df-t-desc" placeholder="Description (optional)" value="${_esc(row.description)}">
          </div>
        `);
        // MCP configure link — shown when type is mcp
        if (row.type === 'mcp') {
          $r.append(_buildMcpLinkRow(row, i, node));
        }
        $r.find('.df-t-name').on('input', function () {
          items[i].name = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('select').on('change', function () {
          items[i].type = $(this).val();
          // Show/hide MCP configure link
          $r.find('.mcp-link-row').remove();
          if (items[i].type === 'mcp') {
            $r.append(_buildMcpLinkRow(items[i], i, node));
          }
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-t-desc').on('input', function () {
          items[i].description = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-del-btn').on('click', () => {
          items.splice(i, 1);
          _renderRows();
          _saveList($list, node.id, field.key, items);
        });
        $rows.append($r);
      });
    };

    $list.find('.df-add-btn').on('click', () => {
      items.push({ name: '', type: 'function', description: '' });
      _renderRows();
      _saveList($list, node.id, field.key, items);
    });

    // "Browse Catalog" button — opens ToolModal
    const $browse = $('<button class="df-add-btn mt-1"><i class="bi-grid me-1"></i>Browse Catalog</button>');
    $browse.on('click', () => {
      if (typeof ToolModal !== 'undefined') ToolModal.open(node.id);
    });
    $list.append($browse);

    _renderRows();
    return $w.append($list);
  }

  // schema_builder — [{name, type, required, description}]
  const _SCHEMA_TYPES = ['string','number','integer','boolean','array','object'];
  function _buildSchemaBuilder(field, node) {
    const raw   = _get(node, field.key);
    let items   = Array.isArray(raw) ? raw.map(r => ({
      name:        r.name        || '',
      type:        r.type        || 'string',
      required:    !!r.required,
      description: r.description || '',
    })) : [];
    const $w    = _wrap(field);
    const $list = _listContainer('Add Field');
    const $rows = $list.find('.df-list-rows');

    const _renderRows = () => {
      $rows.empty();
      items.forEach((row, i) => {
        const typeOpts = _SCHEMA_TYPES.map(t => `<option value="${t}" ${row.type===t?'selected':''}>${t}</option>`).join('');
        const $r = $(`
          <div class="df-list-row mb-2" style="border:1px solid var(--border-color);border-radius:5px;padding:6px">
            <div class="d-flex gap-1 align-items-center mb-1">
              <input type="text" class="prop-input df-sb-name" placeholder="Field name" value="${_esc(row.name)}" style="flex:3">
              <select class="prop-select" style="flex:2">${typeOpts}</select>
              <label class="d-flex align-items-center gap-1" style="font-size:11px;white-space:nowrap;cursor:pointer">
                <input type="checkbox" ${row.required?'checked':''}>req
              </label>
              <button class="df-del-btn" title="Remove"><i class="bi-trash3"></i></button>
            </div>
            <input type="text" class="prop-input df-sb-desc" placeholder="Description (optional)" value="${_esc(row.description)}">
          </div>
        `);
        $r.find('.df-sb-name').on('input', function () {
          items[i].name = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('select').on('change', function () {
          items[i].type = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('input[type=checkbox]').on('change', function () {
          items[i].required = $(this).is(':checked');
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-sb-desc').on('input', function () {
          items[i].description = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-del-btn').on('click', () => {
          items.splice(i, 1);
          _renderRows();
          _saveList($list, node.id, field.key, items);
        });
        $rows.append($r);
      });
    };

    $list.find('.df-add-btn').on('click', () => {
      items.push({ name: '', type: 'string', required: false, description: '' });
      _renderRows();
      _saveList($list, node.id, field.key, items);
    });

    _renderRows();
    return $w.append($list);
  }

  // ── Condition builder (Rule node) ─────────────────────────────────────────
  // config.rules = [{ruleId, label, conditions:[{field,op,value,logic}], isDefault, conditionLogic}]

  const _OPS = [
    {v:'eq',      l:'equals'},
    {v:'neq',     l:'≠ not equals'},
    {v:'contains',l:'contains'},
    {v:'gt',      l:'> greater than'},
    {v:'lt',      l:'< less than'},
    {v:'gte',     l:'≥ ≥'},
    {v:'lte',     l:'≤ ≤'},
    {v:'exists',  l:'exists'},
    {v:'empty',   l:'is empty'},
    {v:'notempty',l:'not empty'},
  ];

  function _buildConditionBuilder(field, node) {
    const raw   = _get(node, field.key);
    let rules   = Array.isArray(raw) ? JSON.parse(JSON.stringify(raw)) : [
      { ruleId: `r_${_uid()}`, label: 'True', conditions: [], conditionLogic: 'AND' },
      { ruleId: `r_${_uid()}`, label: 'Else', isDefault: true, conditions: [], conditionLogic: 'AND' },
    ];
    const $w    = _wrap(field);
    const $root = $('<div class="df-cb-wrap"></div>');

    const _save = () => {
      _applyChange(node.id, field.key, JSON.parse(JSON.stringify(rules)));
      Canvas.refreshNode(node.id);  // regenerate rule handles
    };

    const _renderAll = () => {
      $root.empty();
      rules.forEach((rule, ri) => {
        const prefix = ri === 0 ? 'IF' : (rule.isDefault ? 'ELSE' : 'ELSE IF');
        const uid = `cb-${_uid()}`;
        const $rb = $(`
          <div class="df-cb-rule mb-2" data-rule-idx="${ri}">
            <div class="df-cb-rule-header d-flex align-items-center gap-1 mb-1">
              <span class="df-cb-prefix">${_esc(prefix)}</span>
              <input type="text" class="prop-input df-cb-label" value="${_esc(rule.label)}" placeholder="Branch label" style="flex:1">
              ${ri > 0 ? `<button class="df-del-btn df-del-rule" title="Delete rule"><i class="bi-trash3"></i></button>` : ''}
            </div>
            ${!rule.isDefault ? `
              <div class="df-cb-conditions ms-2">
                <div class="df-cb-cond-rows"></div>
                <button type="button" class="df-add-btn df-add-cond" style="margin-top:4px">
                  <i class="bi-plus-lg me-1"></i>Add Condition
                </button>
              </div>
            ` : ''}
          </div>
        `);

        $rb.find('.df-cb-label').on('input', function () {
          rules[ri].label = $(this).val();
          _save();
        });

        if (!rule.isDefault) {
          const $condRows = $rb.find('.df-cb-cond-rows');
          const _renderConds = () => {
            $condRows.empty();
            (rules[ri].conditions || []).forEach((cond, ci) => {
              const opOpts = _OPS.map(o => `<option value="${o.v}" ${cond.op===o.v?'selected':''}>${_esc(o.l)}</option>`).join('');
              const logicSel = ci < (rules[ri].conditions.length - 1) ? `
                <select class="prop-select df-cb-logic" style="flex:0 0 55px;font-size:10px">
                  <option value="AND" ${cond.logic==='AND'?'selected':''}>AND</option>
                  <option value="OR"  ${cond.logic==='OR' ?'selected':''}>OR</option>
                </select>` : '';
              const $cr = $(`
                <div class="df-list-row d-flex gap-1 mb-1 align-items-center flex-wrap">
                  <input type="text" class="prop-input df-cb-f" placeholder="{{var}}" value="${_esc(cond.field||'')}" style="flex:2;min-width:70px">
                  <select class="prop-select" style="flex:1.5;min-width:80px">${opOpts}</select>
                  <input type="text" class="prop-input df-cb-v" placeholder="Value" value="${_esc(cond.value||'')}" style="flex:2;min-width:70px">
                  ${logicSel}
                  <button class="df-del-btn df-del-cond" title="Remove"><i class="bi-trash3"></i></button>
                </div>
              `);
              $cr.find('.df-cb-f').on('input', function () {
                rules[ri].conditions[ci].field = $(this).val();
                _save();
              });
              $cr.find('select:first').on('change', function () {
                rules[ri].conditions[ci].op = $(this).val();
                _save();
              });
              $cr.find('.df-cb-v').on('input', function () {
                rules[ri].conditions[ci].value = $(this).val();
                _save();
              });
              $cr.find('.df-cb-logic').on('change', function () {
                rules[ri].conditions[ci].logic = $(this).val();
                _save();
              });
              $cr.find('.df-del-cond').on('click', () => {
                rules[ri].conditions.splice(ci, 1);
                _renderConds();
                _save();
              });
              const $fi = $cr.find('.df-cb-f');
              VariablePicker.attach($fi, node);
              const $vi = $cr.find('.df-cb-v');
              VariablePicker.attach($vi, node);
              $condRows.append($cr);
            });
          };
          _renderConds();
          $rb.find('.df-add-cond').on('click', () => {
            rules[ri].conditions.push({ field: '', op: 'eq', value: '', logic: 'AND' });
            _renderConds();
            _save();
          });
        }

        if (ri > 0) {
          $rb.find('.df-del-rule').on('click', () => {
            rules.splice(ri, 1);
            _renderAll();
            _save();
          });
        }

        $root.append($rb);
      });

      // Add Rule button (adds ELSE IF before the default/else rule)
      const $addRule = $(`<button type="button" class="df-add-btn mb-2"><i class="bi-plus-lg me-1"></i>Add Branch</button>`);
      $addRule.on('click', () => {
        const newRule = { ruleId: `r_${_uid()}`, label: 'Branch', conditions: [], conditionLogic: 'AND' };
        // Insert before the default (last) rule if one exists
        const defIdx = rules.findIndex(r => r.isDefault);
        if (defIdx > -1) rules.splice(defIdx, 0, newRule);
        else rules.push(newRule);
        _renderAll();
        _save();
      });
      $root.append($addRule);
    };

    _renderAll();
    return $w.append($root);
  }

  // query_var_list — [{name, type, description, defaultValue}]
  // User Query Variables for Agent / LLM nodes.
  // Reference in prompts as {{userQuery.VAR_NAME}}.
  const _QV_TYPES = ['string','number','boolean','array','object','json'];
  function _buildQueryVarList(field, node) {
    const raw   = _get(node, field.key);
    let items   = Array.isArray(raw) ? raw.map(r => ({
      name:         r.name         || '',
      type:         r.type         || 'string',
      description:  r.description  || '',
      defaultValue: r.defaultValue != null ? String(r.defaultValue) : '',
    })) : [];
    const $w    = _wrap(field);
    const $list = _listContainer('Add Variable');
    const $rows = $list.find('.df-list-rows');

    const _renderRows = () => {
      $rows.empty();
      if (!items.length) {
        $rows.append('<div style="font-size:11px;color:var(--text-muted);padding:2px 0">No query variables defined.</div>');
      }
      items.forEach((row, i) => {
        const typeOpts = _QV_TYPES.map(t => `<option value="${t}" ${row.type===t?'selected':''}>${t}</option>`).join('');
        const $r = $(`
          <div class="df-list-row mb-2" style="border:1px solid var(--border-color);border-radius:5px;padding:6px">
            <div class="d-flex gap-1 align-items-center mb-1">
              <input type="text" class="prop-input df-qv-name" placeholder="Variable name" value="${_esc(row.name)}" style="flex:3">
              <select class="prop-select" style="flex:1.5">${typeOpts}</select>
              <button class="df-del-btn" title="Remove"><i class="bi-trash3"></i></button>
            </div>
            <input type="text" class="prop-input df-qv-default mb-1" placeholder="Default value (optional)" value="${_esc(row.defaultValue)}">
            <input type="text" class="prop-input df-qv-desc" placeholder="Description (optional)" value="${_esc(row.description)}">
          </div>
        `);
        $r.find('.df-qv-name').on('input', function () {
          items[i].name = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('select').on('change', function () {
          items[i].type = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-qv-default').on('input', function () {
          items[i].defaultValue = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-qv-desc').on('input', function () {
          items[i].description = $(this).val();
          _saveList($list, node.id, field.key, items);
        });
        $r.find('.df-del-btn').on('click', () => {
          items.splice(i, 1);
          _renderRows();
          _saveList($list, node.id, field.key, items);
        });
        $rows.append($r);
        // Attach variable picker to default value field after DOM insertion
        VariablePicker.attach($r.find('.df-qv-default'), node);
      });
    };

    $list.find('.df-add-btn').on('click', () => {
      items.push({ name: '', type: 'string', description: '', defaultValue: '' });
      _renderRows();
      _saveList($list, node.id, field.key, items);
    });

    _renderRows();
    return $w.append($list);
  }

  // ── Variable Path Reference accordion ────────────────────────────────────
  // Read-only helper panel that lists all {{path}} expressions available to
  // the current node. Clicking any row copies the path to the clipboard.

  function _buildVarPathRefAccordion(node) {
    const uid = `vpr-${_uid()}`;
    const paths = [];

    // System built-ins
    paths.push({ path: '{{system.userQuery}}',    group: 'System', desc: "User's raw input to the workflow" });
    paths.push({ path: '{{system.workflowId}}',   group: 'System', desc: 'Current workflow ID' });
    paths.push({ path: '{{system.sessionId}}',    group: 'System', desc: 'Execution session ID' });

    const agent = WorkflowStore.getCurrentAgent();
    if (agent) {
      // Workflow-level variables
      const vars = agent.variables || {};
      Object.keys(vars).forEach(k => {
        paths.push({ path: `{{variables.${k}}}`, group: 'Workflow Variables', desc: `Workflow variable` });
      });

      // Start node interface inputs
      const startNode = (agent.nodes || []).find(n => n.type === 'start');
      if (startNode) {
        ((startNode.config && startNode.config.interfaceInputs) || []).forEach(f => {
          if (f.name) paths.push({ path: `{{input.${f.name}}}`, group: 'Workflow Inputs', desc: f.description || 'Interface input' });
        });
      }

      // Outputs from other nodes
      (agent.nodes || []).forEach(n => {
        if (n.id === node.id) return;
        const schema = (n.config && n.config.outputSchema) || [];
        if (Array.isArray(schema)) {
          schema.forEach(f => {
            if (f.name) paths.push({
              path: `{{nodes.${n.name}.outputs.${f.name}}}`,
              group: `Node: ${n.name}`,
              desc: f.description || f.type || 'node output',
            });
          });
        }
      });
    }

    // User query vars on this node (accessible in its own prompts)
    const qv = (node.config && node.config.userQueryVars) || [];
    qv.forEach(v => {
      if (v.name) paths.push({ path: `{{userQuery.${v.name}}}`, group: 'User Query Variables', desc: v.description || v.type || '' });
    });

    if (!paths.length) return $();

    const $wrap = $(`
      <div class="prop-section prop-accordion">
        <div class="prop-section-title d-flex align-items-center justify-content-between"
             style="cursor:pointer;color:var(--text-muted)" data-bs-toggle="collapse" data-bs-target="#${uid}">
          <span><i class="bi-braces me-1" style="font-size:10px"></i>Available Variable Paths</span>
          <i class="bi-chevron-down df-chevron" style="font-size:10px;transition:transform .2s"></i>
        </div>
        <div id="${uid}" class="collapse">
          <div class="vpr-body"></div>
        </div>
      </div>
    `);

    $wrap.find('[data-bs-toggle]').on('click', function () {
      const open = $(`#${uid}`).hasClass('show');
      $(this).find('.df-chevron').css('transform', open ? '' : 'rotate(180deg)');
    });

    const $body = $wrap.find('.vpr-body');
    let lastGroup = '';
    paths.forEach(p => {
      if (p.group !== lastGroup) {
        $body.append(`<div style="font-size:10px;font-weight:600;color:var(--text-muted);margin:6px 0 2px">${_esc(p.group)}</div>`);
        lastGroup = p.group;
      }
      const $row = $(`
        <div class="vpr-row d-flex align-items-center gap-1 mb-1" style="cursor:pointer" title="Click to copy">
          <code class="vpr-path" style="font-size:10px;flex:1;background:rgba(137,180,250,.08);
            border-radius:3px;padding:2px 5px;color:var(--accent);word-break:break-all">${_esc(p.path)}</code>
          <span style="font-size:10px;color:var(--text-muted);flex:0 0 auto">${_esc(p.desc)}</span>
        </div>
      `);
      $row.on('click', () => {
        navigator.clipboard.writeText(p.path).catch(() => {});
        $row.find('.vpr-path').css('outline', '1px solid var(--accent)');
        setTimeout(() => $row.find('.vpr-path').css('outline', ''), 800);
      });
      $body.append($row);
    });

    return $wrap;
  }

  // ── Agentic workflow selector ─────────────────────────────────────────────

  function _buildAgentSelector(field, node) {
    const cur    = _get(node, field.key) || '';
    const thisId = WorkflowStore.getCurrentId();
    const $w     = _wrap(field);

    const $row = $('<div class="d-flex gap-1 align-items-center"></div>');
    const $sel = $('<select class="prop-select" style="flex:1;min-width:0"></select>');

    let _currentVal = cur;
    let _fetched = false;

    const _populate = (agents) => {
      $sel.empty().append('<option value="">— Select Child Agent —</option>');
      agents
        .filter(a => a.agenticWorkflowId !== thisId)
        .forEach(a => {
          const label = `${a.displayName || a.name} (${String(a.agenticWorkflowId).slice(0, 8)}…)`;
          $sel.append(`<option value="${_esc(a.agenticWorkflowId)}"${a.agenticWorkflowId === _currentVal ? ' selected' : ''}>${_esc(label)}</option>`);
        });
    };

    const _fetchAndRefresh = () => {
      _fetched = true;
      WorkflowAPI.listAgents().done(resp => {
        const agents = (resp && resp.agents) ? resp.agents : [];
        agents.forEach(a => {
          if (!WorkflowStore.getAgentById(a.agenticWorkflowId)) {
            WorkflowStore.registerAgent(a);
          }
        });
        _populate(agents);
        // Refresh canvas node so the pill shows the resolved child name
        Canvas.refreshNode(node.id);
        // Re-render the panel once so relationship_status shows "Resolved".
        // Safe from infinite loop: after registerAgent, getAgentById(cur) returns
        // the stub, so the re-rendered panel skips this fetch entirely.
        if (cur && WorkflowStore.getSelectedNode() && WorkflowStore.getSelectedNode().id === node.id) {
          PropertiesPanel.showNode(node.id);
        }
      }).fail(() => {
        _fetched = false;
      });
    };

    // Initial render uses whatever is already in the store (no API call)
    _populate(WorkflowStore.getAllAgents());

    // If the currently selected child is not yet registered, fetch stubs immediately
    // so the relationship status and canvas node resolve without waiting for user interaction.
    if (cur && !WorkflowStore.getAgentById(cur)) {
      _fetchAndRefresh();
    }

    const $link = $('<button type="button" class="df-open-btn" title="Open this workflow"><i class="bi-box-arrow-up-right"></i></button>');
    $link.toggle(!!_currentVal);

    $link.on('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (!_currentVal) return;
      window.open(window.location.pathname + '?agentId=' + encodeURIComponent(_currentVal), '_blank');
    });

    // On first dropdown click, refresh the list from the API (lazy update)
    $sel.on('mousedown', function () {
      if (_fetched) return;
      _fetchAndRefresh();
    });

    $sel.on('change', function () {
      _currentVal = $(this).val();
      $link.toggle(!!_currentVal);
      _applyChange(node.id, field.key, _currentVal || null);
      Canvas.refreshNode(node.id);
    });

    $row.append($sel, $link);
    return $w.append($row);
  }

  // ── Relationship status (read-only display) ───────────────────────────────

  function _buildRelStatus(field, node) {
    const childId = _get(node, field.key) || '';
    const child   = childId ? WorkflowStore.getAgentById(childId) : null;
    const $w      = $('<div class="prop-field"></div>');

    if (!childId) {
      $w.append('<div class="prop-hint">No child workflow selected.</div>');
      return $w;
    }

    if (child) {
      $w.append(`
        <div class="relationship-status">
          <div class="rel-label">Child Agent</div>
          <div class="rel-value">${_esc(child.displayName || child.name)}</div>
          <div class="mt-1"><span class="agent-badge badge-sub">Resolved</span></div>
          <button class="btn btn-sm mt-2 df-open-child" style="font-size:11px;background:rgba(137,180,250,.1);
            border:1px solid var(--border-color);color:var(--accent)">
            <i class="bi-box-arrow-in-right me-1"></i>Open Child Agent
          </button>
        </div>
      `);
      $w.find('.df-open-child').on('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        window.open(window.location.pathname + '?agentId=' + encodeURIComponent(childId), '_blank');
      });
    } else {
      $w.append(`
        <div class="relationship-status">
          <div class="rel-label">Child Workflow ID</div>
          <div class="rel-value" style="color:#f38ba8;word-break:break-all">${_esc(childId)}</div>
          <div class="mt-1"><span class="agent-badge badge-missing">Unresolved</span></div>
          <div class="prop-hint mt-1">Import the sub-agent to resolve this reference.</div>
        </div>
      `);
    }
    return $w;
  }

  return { renderSections };
})();
