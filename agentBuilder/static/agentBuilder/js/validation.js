/* validation.js — client-side validation UI wrapper */

const ValidationUI = (() => {

  // ── Category classifier ───────────────────────────────────────────────────
  // Groups flat errors/warnings from the backend into display categories.
  const _RELATIONSHIP_KEYWORDS = ['unresolved', 'unreferenced', 'relationship', 'sub-agent', 'sub flow', 'child workflow'];
  const _PACKAGE_KEYWORDS      = ['package', 'import', 'export'];

  function _classify(messages, baseCategory) {
    const categories = {
      agentErrors:          [],
      agentWarnings:        [],
      packageRelationships: [],
      missingSub:           [],
      unreferencedSub:      [],
    };

    messages.forEach(msg => {
      const lower = msg.toLowerCase();
      if (lower.includes('unreferenced')) {
        categories.unreferencedSub.push(msg);
      } else if (lower.includes('unresolved') || lower.includes('missing') && lower.includes('child')) {
        categories.missingSub.push(msg);
      } else if (_RELATIONSHIP_KEYWORDS.some(k => lower.includes(k))) {
        categories.packageRelationships.push(msg);
      } else if (baseCategory === 'error') {
        categories.agentErrors.push(msg);
      } else {
        categories.agentWarnings.push(msg);
      }
    });

    return categories;
  }

  // ── Public run ────────────────────────────────────────────────────────────
  function run() {
    const agent = WorkflowStore.toCurrentAgentJson();
    if (!agent) return;

    WorkflowAPI.validateWorkflow(agent)
      .done(result => _showResult(result))
      .fail(xhr  => _showResult({
        valid: false,
        errors: ['Backend validation failed: ' + (xhr.responseText || xhr.statusText)],
        warnings: [],
        node_count: 0,
        edge_count: 0,
      }));
  }

  // ── Render ────────────────────────────────────────────────────────────────
  function _showResult(result) {
    const $body = $('#validation-body').empty();

    // Summary header
    const errorCount   = (result.errors   || []).length;
    const warningCount = (result.warnings || []).length;

    if (result.valid && warningCount === 0) {
      $body.append(_badge('check-circle-fill', 'Workflow is valid — no issues found.', 'success'));
    } else if (!result.valid) {
      $body.append(_badge('x-circle-fill', `${errorCount} error${errorCount !== 1 ? 's' : ''} found.`, 'danger'));
    } else {
      $body.append(_badge('exclamation-triangle-fill', 'Valid with warnings.', 'warning'));
    }

    // Classify errors
    const errCats  = _classify(result.errors   || [], 'error');
    const warnCats = _classify(result.warnings || [], 'warning');

    // Merge by category
    const merged = {
      agentErrors:          errCats.agentErrors,
      agentWarnings:        warnCats.agentWarnings,
      packageRelationships: [...errCats.packageRelationships, ...warnCats.packageRelationships],
      missingSub:           [...errCats.missingSub,           ...warnCats.missingSub],
      unreferencedSub:      [...errCats.unreferencedSub,      ...warnCats.unreferencedSub],
    };

    _renderGroup($body, 'Current Agent Errors',             merged.agentErrors,          'bi-x-circle',              '#f38ba8');
    _renderGroup($body, 'Current Agent Warnings',           merged.agentWarnings,        'bi-exclamation-triangle',  '#f9e2af');
    _renderGroup($body, 'Package Relationship Warnings',    merged.packageRelationships, 'bi-diagram-3',             '#89b4fa');
    _renderGroup($body, 'Missing Sub Agents',               merged.missingSub,           'bi-node-minus',            '#fab387');
    _renderGroup($body, 'Unreferenced Sub Agents',          merged.unreferencedSub,      'bi-node-plus',             '#a6e3a1');

    // Footer count
    $body.append(`
      <div class="mt-3 text-muted" style="font-size:11px">
        ${result.node_count || 0} nodes &middot; ${result.edge_count || 0} edges
      </div>
    `);

    new bootstrap.Modal('#validation-modal').show();
  }

  function _badge(icon, text, type) {
    const colors = { success: '#a6e3a1', danger: '#f38ba8', warning: '#f9e2af' };
    const color  = colors[type] || '#cdd6f4';
    return `
      <div class="d-flex align-items-center gap-2 mb-3" style="color:${color}">
        <i class="bi-${icon} fs-5"></i>
        <strong>${_esc(text)}</strong>
      </div>`;
  }

  function _renderGroup($body, title, items, icon, color) {
    if (!items || items.length === 0) return;
    $body.append(`
      <div class="val-group mt-3">
        <div class="val-group-header" style="color:${color}">
          <i class="${icon} me-1"></i>${_esc(title)} (${items.length})
        </div>
        <div class="val-group-body">
          ${items.map(m => `<div class="val-item"><i class="${icon} me-1"></i>${_esc(m)}</div>`).join('')}
        </div>
      </div>`);
  }

  function _esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  return { run };
})();
