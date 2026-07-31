/* properties_panel.js — right-side node properties panel */

const PropertiesPanel = (() => {

  function init() {
    _initResize();
    hide();   // panel is hidden until a node is explicitly selected
  }

  function show() { $('#properties-panel').removeClass('panel-hidden'); }
  function hide() { $('#properties-panel').addClass('panel-hidden'); }

  // ── Show node properties ────────────────────────────────────────────────

  function showNode(nodeId) {
    const agent = WorkflowStore.getCurrentAgent();
    const node  = agent ? agent.nodes.find(n => n.id === nodeId) : null;
    if (!node) { hide(); return; }
    show();

    const def   = WorkflowStore.getNodeTypeDef(node.type) || {};
    const color = def.color || '#6b7280';
    const icon  = def.icon  || 'bi-circle';

    $('#prop-node-icon').css('background', color).html(`<i class="${icon}"></i>`);
    $('#prop-node-name').text(node.name || def.label || node.type);
    $('#prop-node-type').text(def.label || node.type);
    $('#prop-node-id').text(node.id);

    const $body = $('#properties-body').empty();
    $body.toggleClass('is-readonly', WorkflowStore.isReadOnlyState());

    $body.append(_coreFields(node));

    const $dyn = $('<div id="prop-dynamic-fields"></div>');
    $body.append($dyn);
    DynamicFields.renderSections($dyn, node);
  }

  function showEmpty() {
    $('#prop-node-icon').css('background', '#6b7280').html('<i class="bi-diagram-3"></i>');
    $('#prop-node-name').text('Agent Settings');
    $('#prop-node-type').text('No node selected');
    $('#prop-node-id').text('');
    const $body = $('#properties-body').empty();
    $body.toggleClass('is-readonly', WorkflowStore.isReadOnlyState());
    $body.append(_agentSettingsPanel());
  }

  // ── Core node fields (name, description) ─────────────────────────────────

  function _coreFields(node) {
    const $sec = $('<div class="prop-section"></div>');
    $sec.append('<div class="prop-section-title">Node</div>');

    const $nf = $('<div class="prop-field"></div>').append('<label class="prop-label">Name</label>');
    const $ni = $(`<input type="text" class="prop-input" value="${_esc(node.name)}">`);
    $ni.on('input', function () {
      WorkflowStore.updateNode(node.id, { name: $(this).val() });
      Canvas.refreshNode(node.id);
      $(document).trigger('workflow-dirty');
    });
    $nf.append($ni);

    const $df = $('<div class="prop-field"></div>').append('<label class="prop-label">Description</label>');
    const $di = $(`<textarea class="prop-textarea" rows="2">${_esc(node.description || '')}</textarea>`);
    $di.on('input', function () {
      WorkflowStore.updateNode(node.id, { description: $(this).val() });
      $(document).trigger('workflow-dirty');
    });
    $df.append($di);

    return $sec.append($nf, $df);
  }

  // ── Agent settings panel ──────────────────────────────────────────────────

  function _agentSettingsPanel() {
    const agent = WorkflowStore.getCurrentAgent();
    if (!agent) {
      return $('<div class="p-3" style="font-size:12px;color:var(--text-muted)">No agent loaded. Import or create one.</div>');
    }

    const $root = $('<div></div>');

    // ── Identity section ──────────────────────────────────────────────────
    const $id = $('<div class="prop-section"></div>');
    $id.append('<div class="prop-section-title">Identity</div>');

    // Read-only: agenticWorkflowId
    $id.append(_readonlyField('Workflow ID',
      `<div class="prop-input" style="font-family:monospace;font-size:10px;cursor:default;word-break:break-all;user-select:all" title="Click to copy"
           onclick="navigator.clipboard.writeText('${_esc(agent.agenticWorkflowId || '')}')"
           >${_esc(agent.agenticWorkflowId || '')}</div>`));

    // Editable scalars
    [
      { key: 'displayName', label: 'Display Name' },
      { key: 'name',        label: 'Internal Name' },
      { key: 'bpc',         label: 'BPC' },
    ].forEach(({ key, label }) => {
      const $f = _textField(label, agent[key] || '', val => {
        agent[key] = val;
        WorkflowStore.markDirty();
        if (key === 'displayName') { if (!$('#header-agent-name').is(':focus')) $('#header-agent-name').val(val); }
        $(document).trigger('workflow-dirty');
      });
      $id.append($f);
    });

    // Description (textarea)
    const $descF = $('<div class="prop-field"></div>').append('<label class="prop-label">Description</label>');
    const $descT = $(`<textarea class="prop-textarea" rows="3">${_esc(agent.description || '')}</textarea>`);
    $descT.on('input', function () {
      agent.description = $(this).val();
      WorkflowStore.markDirty();
      $(document).trigger('workflow-dirty');
    });
    $id.append($descF.append($descT));

    // invocationType select
    const invTypes = [
      { value: '',                  label: '— Select —' },
      { value: 'request_response',  label: 'Request / Response' },
      { value: 'event',             label: 'Event' },
      { value: 'scheduled',         label: 'Scheduled' },
    ];
    const $invF = $('<div class="prop-field"></div>').append('<label class="prop-label">Invocation Type</label>');
    const $invS = $('<select class="prop-select"></select>');
    invTypes.forEach(o => $invS.append(`<option value="${_esc(o.value)}" ${agent.invocationType===o.value?'selected':''}>${_esc(o.label)}</option>`));
    $invS.on('change', function () {
      agent.invocationType = $(this).val();
      WorkflowStore.markDirty();
      $(document).trigger('workflow-dirty');
    });
    $id.append($invF.append($invS));

    // editAs text
    $id.append(_textField('Edit As', agent.editAs || '', val => {
      agent.editAs = val;
      WorkflowStore.markDirty();
      $(document).trigger('workflow-dirty');
    }));

    $root.append($id);

    // ── Config flags section ──────────────────────────────────────────────
    const $cfg = $('<div class="prop-section"></div>');
    $cfg.append('<div class="prop-section-title">Configuration</div>');

    [
      { key: 'isDisabled',              label: 'Disabled' },
      { key: 'isAvailableForMigration', label: 'Available for Migration' },
      { key: 'enableForAutoInvoke',     label: 'Enable Auto-Invoke' },
      { key: 'includeThoughts',         label: 'Include Thoughts' },
    ].forEach(({ key, label }) => {
      $cfg.append(_switchField(label, !!agent[key], checked => {
        agent[key] = checked;
        WorkflowStore.markDirty();
        $(document).trigger('workflow-dirty');
      }));
    });

    // Read-only counts
    const nc = (agent.nodes || []).length;
    const ec = (agent.edges || []).length;
    $cfg.append(_readonlyField('Nodes', `<span class="count-badge">${nc} nodes</span>`));
    $cfg.append(_readonlyField('Edges', `<span class="count-badge">${ec} edges</span>`));

    $root.append($cfg);

    // ── Variables section ────────────────────────────────────────────────
    $root.append(_jsonAccordion('Variables', agent, 'variables', obj => {
      agent.variables = obj;
      WorkflowStore.markDirty();
      $(document).trigger('workflow-dirty');
    }));

    // ── Interface section ────────────────────────────────────────────────
    $root.append(_jsonAccordion('Interface', agent, 'interface', obj => {
      agent.interface = obj;
      WorkflowStore.markDirty();
      $(document).trigger('workflow-dirty');
    }));

    // ── Skills section ───────────────────────────────────────────────────
    $root.append(_jsonAccordion('Skills', agent, 'skills', obj => {
      agent.skills = obj;
      WorkflowStore.markDirty();
      $(document).trigger('workflow-dirty');
    }));

    // ── Publish Channels section ─────────────────────────────────────────
    $root.append(_jsonAccordion('Publish Channels', agent, 'publishChannels', obj => {
      agent.publishChannels = obj;
      WorkflowStore.markDirty();
      $(document).trigger('workflow-dirty');
    }));

    // ── Security section ─────────────────────────────────────────────────
    $root.append(_jsonAccordion('Security', agent, 'security', obj => {
      agent.security = obj;
      WorkflowStore.markDirty();
      $(document).trigger('workflow-dirty');
    }));

    return $root;
  }

  // ── Helper builders ───────────────────────────────────────────────────────

  function _readonlyField(label, innerHtml) {
    return $(`
      <div class="prop-field">
        <label class="prop-label">${_esc(label)}</label>
        ${innerHtml}
      </div>
    `);
  }

  function _textField(label, value, onChange) {
    const $f = $('<div class="prop-field"></div>').append(`<label class="prop-label">${_esc(label)}</label>`);
    const $i = $(`<input type="text" class="prop-input" value="${_esc(value)}">`);
    $i.on('input', function () { onChange($(this).val()); });
    return $f.append($i);
  }

  function _switchField(label, checked, onChange) {
    const uid = `sw-as-${Math.random().toString(36).slice(2, 8)}`;
    const $f  = $('<div class="prop-field prop-switch-row"></div>');
    $f.append(`
      <label class="prop-switch" for="${uid}">
        <input type="checkbox" id="${uid}" ${checked ? 'checked' : ''}>
        <span class="prop-switch-track"></span>
      </label>
      <label class="prop-label mb-0 ms-2" for="${uid}" style="cursor:pointer">${_esc(label)}</label>
    `);
    $f.find('input').on('change', function () { onChange($(this).is(':checked')); });
    return $f;
  }

  function _jsonAccordion(title, obj, key, onChange) {
    const uid  = `jas-${Math.random().toString(36).slice(2, 8)}`;
    const str  = JSON.stringify(obj[key] || (Array.isArray(obj[key]) ? [] : {}), null, 2);
    const $sec = $(`
      <div class="prop-section prop-accordion">
        <div class="prop-section-title d-flex align-items-center justify-content-between"
             style="cursor:pointer" data-bs-toggle="collapse" data-bs-target="#${uid}">
          <span>${_esc(title)}</span>
          <i class="bi-chevron-down df-chevron" style="font-size:10px;transition:transform .2s"></i>
        </div>
        <div id="${uid}" class="collapse">
          <textarea class="prop-textarea text-mono" rows="5" style="font-size:10px;margin-top:6px">${_esc(str)}</textarea>
        </div>
      </div>
    `);
    $sec.find('[data-bs-toggle]').on('click', function () {
      const open = $(`#${uid}`).hasClass('show');
      $(this).find('.df-chevron').css('transform', open ? '' : 'rotate(180deg)');
    });
    $sec.find('textarea').on('change', function () {
      try {
        const parsed = JSON.parse($(this).val());
        $(this).css('border-color', '');
        onChange(parsed);
      } catch (_) { $(this).css('border-color', '#f38ba8'); }
    });
    return $sec;
  }

  // ── Resize handle ─────────────────────────────────────────────────────────

  function _initResize() {
    const $panel  = $('#properties-panel');
    const $handle = $('#panel-resize-handle');
    const STORAGE_KEY = 'wb_panel_width';

    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) $panel.width(parseInt(saved, 10));

    let dragging = false, startX, startW;

    $handle.on('mousedown', function (e) {
      dragging = true;
      startX   = e.pageX;
      startW   = $panel.width();
      e.preventDefault();
    });

    $(document).on('mousemove.resize', function (e) {
      if (!dragging) return;
      const delta = startX - e.pageX;
      const minW  = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--panel-min')) || 360;
      const maxW  = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--panel-max')) || 720;
      $panel.width(Math.max(minW, Math.min(maxW, startW + delta)));
    }).on('mouseup.resize', function () {
      if (dragging) { dragging = false; localStorage.setItem(STORAGE_KEY, $panel.width()); }
    });
  }

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  return { init, showNode, showEmpty, show, hide };
})();
