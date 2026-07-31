/* system_params.js — System Parameter definition editor (right-side drawer) */

const SystemParams = (() => {

  const _BUILTIN_PARAMS = [
    { name: 'system.userQuery',   description: 'The user query text' },
    { name: 'system.userId',      description: 'Current user identifier' },
    { name: 'system.sessionId',   description: 'Current session identifier' },
    { name: 'system.timestamp',   description: 'Current UTC timestamp (ISO 8601)' },
    { name: 'system.locale',      description: 'User locale (e.g. en-US)' },
    { name: 'system.environment', description: 'Deployment environment (dev / staging / prod)' },
  ];

  let _rows   = [];
  let _isOpen = false;

  // ── Escape helper ─────────────────────────────────────────────────────────

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ── Convert agent.systemParams <-> _rows ──────────────────────────────────

  function _toRows(params) {
    if (!Array.isArray(params)) return [];
    return params.map(p => ({
      name:         (p.name || '').replace(/^system\./, ''),
      defaultValue: p.defaultValue != null ? String(p.defaultValue) : '',
      description:  p.description  || '',
    }));
  }

  function _fromRows(rows) {
    return rows
      .filter(r => (r.name || '').trim())
      .map(r => ({
        name:         'system.' + r.name.trim(),
        defaultValue: r.defaultValue,
        description:  r.description,
      }));
  }

  // ── Build one param card ─────────────────────────────────────────────────

  function _buildCard(idx, row) {
    const $card = $(`
      <div class="fv-card sp-card" data-idx="${idx}">
        <div class="fv-card-top">
          <div class="fv-card-index">${idx + 1}</div>
          <span class="sp-name-prefix">system.</span>
          <input  type="text"
                  class="prop-input sp-name"
                  value="${_esc(row.name)}"
                  placeholder="paramName"
                  style="flex:1;font-size:12px;font-family:monospace">
          <button class="btn btn-icon sp-del-btn" title="Remove parameter" style="padding:2px 6px;flex-shrink:0">
            <i class="bi-trash" style="color:#f38ba8;font-size:13px"></i>
          </button>
        </div>
        <div class="fv-card-bottom">
          <div class="fv-field-wrap">
            <label class="fv-label">Default Value</label>
            <input type="text"
                   class="prop-input sp-default"
                   value="${_esc(row.defaultValue)}"
                   placeholder="Optional"
                   style="font-size:12px">
          </div>
          <div class="fv-field-wrap" style="flex:2">
            <label class="fv-label">Description</label>
            <input type="text"
                   class="prop-input sp-desc"
                   value="${_esc(row.description)}"
                   placeholder="Optional"
                   style="font-size:12px">
          </div>
        </div>
      </div>
    `);

    $card.find('.sp-del-btn').on('click', () => {
      _flushDom();
      _rows.splice(idx, 1);
      _render();
    });

    return $card;
  }

  // ── Render all custom param cards ─────────────────────────────────────────

  function _render() {
    const $body = $('#sp-rows').empty();

    if (!_rows.length) {
      $body.html(`
        <div class="fv-empty">
          <i class="bi-gear" style="font-size:32px;color:var(--text-muted);display:block;margin-bottom:8px"></i>
          No custom parameters yet.<br>
          Click <strong>Add Parameter</strong> to add one.
        </div>
      `);
      return;
    }

    _rows.forEach((row, idx) => $body.append(_buildCard(idx, row)));
  }

  function _flushDom() {
    $('#sp-rows .sp-card').each(function () {
      const idx = parseInt($(this).data('idx'), 10);
      if (isNaN(idx) || !_rows[idx]) return;
      _rows[idx].name         = $(this).find('.sp-name').val()    || '';
      _rows[idx].defaultValue = $(this).find('.sp-default').val() || '';
      _rows[idx].description  = $(this).find('.sp-desc').val()    || '';
    });
  }

  // ── Drawer open / close ───────────────────────────────────────────────────

  function open() {
    if (!WorkflowStore.getCurrentAgent()) return;
    const existing = WorkflowStore.getCurrentAgent().systemParams || [];
    // Seed with built-in defaults the first time (empty agent)
    if (!existing.length) {
      _rows = _BUILTIN_PARAMS.map(p => ({
        name:         p.name.replace(/^system\./, ''),
        defaultValue: '',
        description:  p.description,
      }));
    } else {
      _rows = _toRows(existing);
    }
    _render();
    $('#sp-drawer').addClass('open');
    $('#sp-backdrop').addClass('visible');
    _isOpen = true;
  }

  function close() {
    $('#sp-drawer').removeClass('open');
    $('#sp-backdrop').removeClass('visible');
    _isOpen = false;
  }

  // ── Save ──────────────────────────────────────────────────────────────────

  function _save() {
    _flushDom();

    const names = _rows.map(r => (r.name || '').trim()).filter(Boolean);
    const dupes = names.filter((n, i) => names.indexOf(n) !== i);
    if (dupes.length) {
      alert('Duplicate parameter name(s): ' + dupes.join(', ') + '. Each parameter must be unique.');
      return;
    }
    for (const n of names) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(n)) {
        alert(`"${n}" is not a valid name. Use letters, digits, and underscores (must start with a letter).`);
        return;
      }
    }

    const agent = WorkflowStore.getCurrentAgent();
    if (!agent) return;

    agent.systemParams = _fromRows(_rows);
    WorkflowStore.markDirty();
    $(document).trigger('workflow-dirty');
    close();
  }

  // ── Public: custom tokens for variable picker ─────────────────────────────

  function getCustomTokens() {
    const agent = WorkflowStore.getCurrentAgent();
    if (!agent || !Array.isArray(agent.systemParams)) return [];
    return agent.systemParams
      .filter(p => p.name)
      .map(p => ({
        token: `{{${p.name}}}`,
        label: p.name,
        group: 'System',
      }));
  }

  // ── Init ──────────────────────────────────────────────────────────────────

  function init() {
    $('#btn-system-params').on('click', () => { _isOpen ? close() : open(); });
    $('#btn-sp-close').on('click',   close);
    $('#btn-sp-cancel').on('click',  close);
    $('#sp-backdrop').on('click',    close);

    $('#btn-sp-add').on('click', () => {
      _flushDom();
      _rows.push({ name: '', defaultValue: '', description: '' });
      _render();
      $('#sp-rows .sp-card').last().find('.sp-name').focus();
    });

    $('#btn-sp-save').on('click', _save);

    $(document).on('keydown.sp', e => {
      if (e.key === 'Escape' && _isOpen) close();
    });
  }

  return { init, open, close, getCustomTokens };
})();
