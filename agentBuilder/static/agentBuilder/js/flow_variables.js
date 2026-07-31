/* flow_variables.js — Flow Variable definition editor (right-side drawer) */

const FlowVariables = (() => {

  const TYPES = [
    'string', 'integer', 'number', 'boolean',
    'object', 'array', 'json',
    'enum', 'date', 'datetime',
    'file', 'url', 'secret',
    'message', 'message_list',
  ];

  const TYPE_COLOR = {
    string:       '#89b4fa',
    integer:      '#a6e3a1',
    number:       '#a6e3a1',
    boolean:      '#f9e2af',
    object:       '#cba6f7',
    array:        '#cba6f7',
    json:         '#cba6f7',
    enum:         '#f38ba8',
    date:         '#94e2d5',
    datetime:     '#94e2d5',
    file:         '#fab387',
    url:          '#89dceb',
    secret:       '#f38ba8',
    message:      '#89b4fa',
    message_list: '#89b4fa',
  };

  // Working copy while drawer is open
  let _rows = [];
  let _isOpen = false;

  // ── Escape helper ────────────────────────────────────────────────────────

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ── Convert agent.variables (object) <-> _rows (array) ──────────────────

  function _varsToRows(vars) {
    if (!vars || typeof vars !== 'object' || Array.isArray(vars)) return [];
    return Object.entries(vars).map(([name, def]) => ({
      name,
      type:        (def && def.type)                    || 'string',
      default:     (def && def.default != null)  ? String(def.default) : '',
      description: (def && def.description)             || '',
    }));
  }

  function _rowsToVars(rows) {
    const out = {};
    rows.forEach(r => {
      const key = (r.name || '').trim();
      if (!key) return;
      const entry = { type: r.type || 'string' };
      if (r.default     !== '') entry.default     = r.default;
      if (r.description !== '') entry.description = r.description;
      out[key] = entry;
    });
    return out;
  }

  // ── Build one variable card ──────────────────────────────────────────────

  function _typeOptions(selected) {
    return TYPES.map(t =>
      `<option value="${t}"${t === selected ? ' selected' : ''}>${t}</option>`
    ).join('');
  }

  function _buildCard(idx, row) {
    const color = TYPE_COLOR[row.type] || '#6c7086';

    const $card = $(`
      <div class="fv-card" data-idx="${idx}">
        <div class="fv-card-top">
          <div class="fv-card-index">${idx + 1}</div>
          <input  type="text"
                  class="prop-input fv-name"
                  value="${_esc(row.name)}"
                  placeholder="variableName"
                  style="flex:1;font-size:12px;font-family:monospace">
          <select class="prop-select fv-type" style="width:130px;font-size:12px">
            ${_typeOptions(row.type)}
          </select>
          <button class="btn btn-icon fv-del-btn" title="Remove variable" style="padding:2px 6px;flex-shrink:0">
            <i class="bi-trash" style="color:#f38ba8;font-size:13px"></i>
          </button>
        </div>
        <div class="fv-card-bottom">
          <div class="fv-field-wrap">
            <label class="fv-label">Default Value</label>
            <input type="text"
                   class="prop-input fv-default"
                   value="${_esc(row.default)}"
                   placeholder="Optional"
                   style="font-size:12px">
          </div>
          <div class="fv-field-wrap" style="flex:2">
            <label class="fv-label">Description</label>
            <input type="text"
                   class="prop-input fv-desc"
                   value="${_esc(row.description)}"
                   placeholder="Optional"
                   style="font-size:12px">
          </div>
        </div>
      </div>
    `);

    // Colour chip on the type select
    const $sel = $card.find('.fv-type');
    $sel.css('border-left', `3px solid ${color}`);
    $sel.on('change', function () {
      const newColor = TYPE_COLOR[$(this).val()] || '#6c7086';
      $(this).css('border-left-color', newColor);
    });

    $card.find('.fv-del-btn').on('click', () => {
      _flushDom();
      _rows.splice(idx, 1);
      _render();
    });

    return $card;
  }

  // ── Render all variable cards ────────────────────────────────────────────

  function _render() {
    const $body = $('#fv-rows').empty();

    if (!_rows.length) {
      $body.html(`
        <div class="fv-empty">
          <i class="bi-database" style="font-size:32px;color:var(--text-muted);display:block;margin-bottom:8px"></i>
          No variables defined yet.<br>
          Click <strong>Add Variable</strong> to get started.
        </div>
      `);
      return;
    }

    _rows.forEach((row, idx) => $body.append(_buildCard(idx, row)));
  }

  // Read current DOM inputs back into _rows (before re-render or save)
  function _flushDom() {
    $('#fv-rows .fv-card').each(function () {
      const idx = parseInt($(this).data('idx'), 10);
      if (isNaN(idx) || !_rows[idx]) return;
      _rows[idx].name        = $(this).find('.fv-name').val()    || '';
      _rows[idx].type        = $(this).find('.fv-type').val()    || 'string';
      _rows[idx].default     = $(this).find('.fv-default').val() || '';
      _rows[idx].description = $(this).find('.fv-desc').val()    || '';
    });
  }

  // ── Drawer open / close ──────────────────────────────────────────────────

  function open() {
    if (!WorkflowStore.getCurrentAgent()) return;
    _rows = _varsToRows(WorkflowStore.getCurrentAgent().variables);
    _render();
    $('#flow-vars-drawer').addClass('open');
    $('#flow-vars-backdrop').addClass('visible');
    _isOpen = true;
  }

  function close() {
    $('#flow-vars-drawer').removeClass('open');
    $('#flow-vars-backdrop').removeClass('visible');
    _isOpen = false;
  }

  // ── Save ─────────────────────────────────────────────────────────────────

  function _save() {
    _flushDom();

    const names = _rows.map(r => (r.name || '').trim()).filter(Boolean);
    const dupes  = names.filter((n, i) => names.indexOf(n) !== i);
    if (dupes.length) {
      alert('Duplicate variable name(s): ' + dupes.join(', ') + '. Each variable must have a unique name.');
      return;
    }

    const agent = WorkflowStore.getCurrentAgent();
    if (!agent) return;

    agent.variables = _rowsToVars(_rows);
    WorkflowStore.markDirty();
    $(document).trigger('workflow-dirty');
    close();
  }

  // ── Public API ───────────────────────────────────────────────────────────

  function init() {
    $('#btn-flow-vars').on('click', () => { _isOpen ? close() : open(); });
    $('#btn-fv-close').on('click',  close);
    $('#btn-fv-cancel').on('click', close);
    $('#flow-vars-backdrop').on('click', close);

    $('#btn-fv-add').on('click', () => {
      _flushDom();
      _rows.push({ name: '', type: 'string', default: '', description: '' });
      _render();
      // Focus the name input of the new card
      $('#fv-rows .fv-card').last().find('.fv-name').focus();
    });

    $('#btn-fv-save').on('click', _save);

    // Close on Escape
    $(document).on('keydown.fv', e => {
      if (e.key === 'Escape' && _isOpen) close();
    });
  }

  return { init, open, close };
})();
