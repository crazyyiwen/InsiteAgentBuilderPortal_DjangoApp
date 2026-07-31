/* mcp_modal.js — MCP Tool Configuration modal */

const MCPModal = (() => {
  'use strict';

  // ── State ──────────────────────────────────────────────────────────────────
  let _nodeId  = null;
  let _toolIdx = null;
  let _cfg     = {};
  let _cms     = {};   // keyed by tool.id (DB script) or 'hb_'+tool.id (HTTP body)
  let _$fpMenu = null; // singleton dropdown for function-payload variable picker

  // ── Utilities ──────────────────────────────────────────────────────────────
  function _uid() { return 'mt' + Math.random().toString(36).slice(2, 9); }

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _defaultCfg() {
    return {
      displayName: '', description: '', serverName: '',
      transportType: 'streamable_http', url: '', headers: {},
      command: '', args: [], env: {},
      configuredTools: [],
    };
  }

  function _defaultDatabaseTool() {
    return {
      id: _uid(), toolType: 'database', enabled: true,
      name: '', displayName: '', description: '',
      databaseType: 'mssql', connectionName: '', scriptSourceType: 'configured_script',
      script: '', fireAndForget: false,
      llmScriptGeneration: {
        instruction: '', schemaContext: '',
        allowedTablesOrCollections: [], allowedFieldsOrColumns: [],
        requiredFilters: [], maxRowLimit: 100,
      },
      approvedTemplateName: '',
      parameters: [],
      result: { format: 'rows', maxRows: 100, queryTimeout: 30, saveToFlowKey: '', saveToCache: false, cacheKeyConfig: { namespace: { source: 'fixed', value: '' }, cacheType: { source: 'fixed', value: '' }, version: { source: 'fixed', value: '' }, digest: [] } },
    };
  }

  function _defaultHttpTool() {
    return {
      id: _uid(), toolType: 'api', enabled: true,
      name: '', displayName: '', description: '',
      method: 'GET', url: '', headers: {}, queryParams: {},
      bodyType: 'none', bodyTemplate: '', bodyFormData: {},
      authType: 'none', credentialName: '', apiKeyHeader: '',
      fireAndForget: false,
      parameters: [],
      result: { format: 'json', saveToFlowKey: '', saveToCache: false, cacheKeyConfig: { namespace: { source: 'fixed', value: '' }, cacheType: { source: 'fixed', value: '' }, version: { source: 'fixed', value: '' }, digest: [] } },
    };
  }

  function _defaultFunctionTool() {
    return {
      id: _uid(), toolType: 'function', enabled: true,
      name: '', displayName: '', description: '',
      functionPath: '',
      payloadType: 'from_llm',
      payloadTemplate: '',
      payloadVariablePath: '',
      fireAndForget: false,
      result: {
        saveToFlowKey: '', saveToCache: false,
        cacheKeyConfig: { namespace: { source: 'fixed', value: '' }, cacheType: { source: 'fixed', value: '' }, version: { source: 'fixed', value: '' }, digest: [] },
      },
    };
  }

  // ── Open / Close ──────────────────────────────────────────────────────────
  function open(nodeId, toolIdx) {
    _nodeId  = nodeId;
    _toolIdx = toolIdx;
    _destroyCms();

    const node  = WorkflowStore.getNode(nodeId);
    const tools = (node && node.config && node.config.tools) || [];
    const tool  = tools[toolIdx] || {};

    // Merge defaults with existing config (JSON round-trip prevents $.extend array issues)
    const base     = _defaultCfg();
    const existing = tool.mcp ? JSON.parse(JSON.stringify(tool.mcp)) : {};
    _cfg = Object.assign(base, existing);
    if (!_cfg.headers)                         _cfg.headers         = {};
    if (!_cfg.env)                             _cfg.env             = {};
    if (!Array.isArray(_cfg.args))             _cfg.args            = [];
    if (!Array.isArray(_cfg.configuredTools))  _cfg.configuredTools = [];

    _renderAll();
    $('#mcp-modal-overlay').css('display', 'flex');
  }

  function _close() {
    _destroyCms();
    if (_$fpMenu) _$fpMenu.hide();
    $('#mcp-modal-overlay').hide();
    _nodeId = null; _toolIdx = null; _cfg = {};
  }

  function _destroyCms() {
    Object.values(_cms).forEach(cm => {
      try { if (cm && cm.getWrapperElement) cm.getWrapperElement().remove(); } catch (_) {}
    });
    _cms = {};
  }

  // ── Render all sections ───────────────────────────────────────────────────
  function _renderAll() {
    _renderServer();
    _renderConfiguredTools();
  }

  // ── Section A: MCP Server Configuration ──────────────────────────────────
  function _renderServer() {
    const $s = $('#mcp-server-cfg');
    $s.empty();

    $s.append(_fld('Tool Display Name',
      `<input type="text" class="prop-input" id="mcp-displayName" value="${_esc(_cfg.displayName)}">`));
    $s.append(_fld('Description',
      `<textarea class="prop-textarea" id="mcp-description" rows="2">${_esc(_cfg.description)}</textarea>`));
    $s.append(_fld('Server Name <span class="mcp-req">*</span>',
      `<input type="text" class="prop-input" id="mcp-serverName" placeholder="e.g. insite-energy-mcp" value="${_esc(_cfg.serverName)}">`));

    const tpOpts = ['streamable_http', 'sse', 'stdio'].map(v =>
      `<option value="${v}" ${_cfg.transportType === v ? 'selected' : ''}>${v}</option>`).join('');
    $s.append(_fld('Transport Type <span class="mcp-req">*</span>',
      `<select class="prop-select" id="mcp-transportType">${tpOpts}</select>`));

    const $cond = $('<div id="mcp-tp-cond"></div>');
    $s.append($cond);
    _renderTpCond($cond, _cfg.transportType);

    $('#mcp-displayName').on('input', function () { _cfg.displayName = $(this).val(); });
    $('#mcp-description').on('input', function () { _cfg.description = $(this).val(); });
    $('#mcp-serverName').on('input',  function () { _cfg.serverName  = $(this).val(); });
    $('#mcp-transportType').on('change', function () {
      _cfg.transportType = $(this).val();
      _renderTpCond($cond, _cfg.transportType);
    });
  }

  function _renderTpCond($c, tp) {
    $c.empty();
    if (tp === 'streamable_http' || tp === 'sse') {
      $c.append(_fld('Server URL <span class="mcp-req">*</span>',
        `<input type="text" class="prop-input" id="mcp-url" placeholder="http://localhost:8001/mcp" value="${_esc(_cfg.url)}">`));
      $c.append(_fld('Headers', _kvEditor(_cfg, 'headers')));
      $('#mcp-url').on('input', function () { _cfg.url = $(this).val(); });
    } else if (tp === 'stdio') {
      $c.append(_fld('Command <span class="mcp-req">*</span>',
        `<input type="text" class="prop-input" id="mcp-command" placeholder="python" value="${_esc(_cfg.command)}">`));
      $c.append(_fld('Arguments', _listEditorArr(_cfg, 'args', 'e.g. -m insite_energy_mcp')));
      $c.append(_fld('Environment Variables', _kvEditor(_cfg, 'env')));
      $('#mcp-command').on('input', function () { _cfg.command = $(this).val(); });
    }
  }

  // ── Section B: Configured Tools ──────────────────────────────────────────
  function _renderConfiguredTools() {
    const $s = $('#mcp-configured-tools');
    $s.empty();

    (_cfg.configuredTools || []).forEach(t => $s.append(_toolCard(t)));

    const $btnRow = $('<div class="mcp-add-btns-row d-flex gap-2 flex-wrap mt-2"></div>');
    const $addDb   = $('<button type="button" class="df-add-btn"><i class="bi-database me-1"></i>Add Database Tool</button>');
    const $addHttp = $('<button type="button" class="df-add-btn"><i class="bi-globe me-1"></i>Add HTTP Tool</button>');
    const $addFn   = $('<button type="button" class="df-add-btn"><i class="bi-braces me-1"></i>Add Function Tool</button>');

    $addDb.on('click', () => {
      const t = _defaultDatabaseTool();
      _cfg.configuredTools = _cfg.configuredTools || [];
      _cfg.configuredTools.push(t);
      $btnRow.before(_toolCard(t));
    });
    $addHttp.on('click', () => {
      const t = _defaultHttpTool();
      _cfg.configuredTools = _cfg.configuredTools || [];
      _cfg.configuredTools.push(t);
      $btnRow.before(_toolCard(t));
    });
    $addFn.on('click', () => {
      const t = _defaultFunctionTool();
      _cfg.configuredTools = _cfg.configuredTools || [];
      _cfg.configuredTools.push(t);
      $btnRow.before(_toolCard(t));
    });

    $btnRow.append($addDb).append($addHttp).append($addFn);
    $s.append($btnRow);
  }

  // ── Tool Card (shared by both types) ─────────────────────────────────────
  function _toolCard(tool) {
    const tid    = tool.id;
    const isHttp = tool.toolType === 'api';
    const isFn   = tool.toolType === 'function';
    const typeBadge = isHttp ? '<span class="mcp-type-badge mcp-badge-http">HTTP</span>'
      : isFn   ? '<span class="mcp-type-badge mcp-badge-fn">FN</span>'
      :           '<span class="mcp-type-badge mcp-badge-db">DB</span>';

    const $card = $(`
      <div class="mcp-tool-card" id="mcp-card-${_esc(tid)}">
        <div class="mcp-card-hdr">
          <label class="prop-switch" for="mcp-en-${_esc(tid)}" title="Enable tool">
            <input type="checkbox" id="mcp-en-${_esc(tid)}" ${tool.enabled !== false ? 'checked' : ''}>
            <span class="prop-switch-track"></span>
          </label>
          ${typeBadge}
          <span class="mcp-card-sum">${_esc(_toolSummary(tool))}</span>
          <div class="mcp-card-btns">
            <button type="button" class="mcp-icon-btn mcp-dup" title="Duplicate"><i class="bi-copy"></i></button>
            <button type="button" class="mcp-icon-btn mcp-del" title="Delete"><i class="bi-trash3" style="color:#f38ba8"></i></button>
            <button type="button" class="mcp-icon-btn mcp-exp" title="Expand / collapse"><i class="bi-chevron-down"></i></button>
          </div>
        </div>
        <div class="mcp-card-body"></div>
      </div>
    `);

    $card.find(`#mcp-en-${tid}`).on('change', function () { tool.enabled = $(this).is(':checked'); });

    $card.find('.mcp-del').on('click', () => {
      const idx = (_cfg.configuredTools || []).findIndex(t => t.id === tid);
      if (idx >= 0) _cfg.configuredTools.splice(idx, 1);
      [tid, 'hb_' + tid, 'fp_' + tid].forEach(k => {
        if (_cms[k]) { try { _cms[k].getWrapperElement().remove(); } catch (_) {} delete _cms[k]; }
      });
      $card.remove();
    });

    $card.find('.mcp-dup').on('click', () => {
      const idx = (_cfg.configuredTools || []).findIndex(t => t.id === tid);
      if (idx < 0) return;
      const copy = JSON.parse(JSON.stringify(_cfg.configuredTools[idx]));
      copy.id    = _uid();
      copy.name  = (copy.name || '') + '_copy';
      if (copy.toolType === 'database') copy.script = copy.script || '';
      _cfg.configuredTools.splice(idx + 1, 0, copy);
      $card.after(_toolCard(copy));
    });

    const $expIcon = $card.find('.mcp-exp i');
    $card.find('.mcp-exp').on('click', () => {
      const $body = $card.find('.mcp-card-body');
      if ($body.is(':visible')) {
        $body.hide();
        $expIcon.removeClass('mcp-chevron-open');
      } else {
        $body.show();
        $expIcon.addClass('mcp-chevron-open');
        if (!$body.data('init')) {
          if (isHttp) _renderHttpToolBody($body, tool);
          else if (isFn) _renderFunctionToolBody($body, tool);
          else        _renderToolBody($body, tool);
          $body.data('init', true);
        } else {
          // Refresh open CodeMirror instances
          [tid, 'hb_' + tid, 'fp_' + tid].forEach(k => {
            if (_cms[k]) setTimeout(() => { try { _cms[k].refresh(); } catch (_) {} }, 10);
          });
        }
      }
    });

    return $card;
  }

  function _toolSummary(tool) {
    if (tool.toolType === 'api') {
      const parts = [tool.name || '(unnamed)', tool.method || 'GET'];
      if (tool.url) parts.push(tool.url.length > 45 ? tool.url.slice(0, 45) + '…' : tool.url);
      if (tool.authType && tool.authType !== 'none') parts.push(tool.authType);
      return parts.filter(Boolean).join(' · ');
    }
    if (tool.toolType === 'function') {
      const parts = [tool.name || '(unnamed)'];
      if (tool.functionPath) parts.push(tool.functionPath);
      parts.push(tool.payloadType === 'from_config' ? 'user config'
        : tool.payloadType === 'from_variables' ? (tool.payloadVariablePath || 'variables')
        : 'llm payload');
      return parts.filter(Boolean).join(' · ');
    }
    const parts = [tool.name || '(unnamed)', tool.databaseType || 'mssql', tool.scriptSourceType || ''];
    if (tool.connectionName) parts.push(tool.connectionName);
    return parts.filter(Boolean).join(' · ');
  }

  function _updateCardSum(tid, tool) {
    $(`#mcp-card-${tid} .mcp-card-sum`).text(_toolSummary(tool));
  }

  // ── Database Tool Body ────────────────────────────────────────────────────
  function _fafField(tool) {
    if (tool.fireAndForget === undefined) tool.fireAndForget = false;
    const $lbl = $(`<label class="mcp-cache-label mct-faf-lbl">
      <input type="checkbox" class="mct-faf"${tool.fireAndForget ? ' checked' : ''}>
      Enable fire-and-forget
    </label>`);
    $lbl.find('.mct-faf').on('change', function () { tool.fireAndForget = $(this).is(':checked'); });
    return $('<div class="prop-field"></div>').append($lbl);
  }

  function _renderToolBody($body, tool) {
    const tid     = tool.id;
    const dbOpts  = ['mssql', 'mysql', 'postgresql', 'mongodb'].map(v =>
      `<option value="${v}" ${tool.databaseType === v ? 'selected' : ''}>${v}</option>`).join('');
    const srcOpts = ['configured_script', 'llm_generated_script', 'approved_template'].map(v =>
      `<option value="${v}" ${tool.scriptSourceType === v ? 'selected' : ''}>${v}</option>`).join('');

    $body.append(_fld('Tool Name <span class="mcp-req">*</span>',
      `<input type="text" class="prop-input mct-name" placeholder="snake_case_name" value="${_esc(tool.name)}">`));
    $body.append(_fld('Display Name',
      `<input type="text" class="prop-input mct-dname" placeholder="Human-readable name" value="${_esc(tool.displayName)}">`));
    $body.append(_fld('Description <span class="mcp-req">*</span>',
      `<textarea class="prop-textarea mct-desc" rows="2">${_esc(tool.description)}</textarea>`));
    $body.append(_fld('Database Type <span class="mcp-req">*</span>',
      `<select class="prop-select mct-dbtype">${dbOpts}</select>`));
    $body.append(_fld('Connection Name <span class="mcp-req">*</span>',
      `<input type="text" class="prop-input mct-conn" placeholder="e.g. bndw_readonly (reference only — no credentials)" value="${_esc(tool.connectionName)}">`));
    $body.append(_fld('Script Source <span class="mcp-req">*</span>',
      `<select class="prop-select mct-src">${srcOpts}</select>`));

    const $srcCond = $('<div class="mct-src-cond"></div>');
    $body.append($srcCond);
    _renderSrcCond($srcCond, tool);

    $body.append(_paramSection(tool));
    $body.append(_resultSection(tool));
    $body.append(_fafField(tool));

    const $test = $('<button type="button" class="df-add-btn mt-2"><i class="bi-check2-circle me-1"></i>Test Tool Configuration</button>');
    $test.on('click', () => _testDbTool(tool));
    $body.append($test);

    $body.find('.mct-name').on('input', function () {
      tool.name = $(this).val(); _updateCardSum(tid, tool);
    });
    $body.find('.mct-dname').on('input', function () { tool.displayName = $(this).val(); });
    $body.find('.mct-desc').on('input',  function () { tool.description = $(this).val(); });
    $body.find('.mct-dbtype').on('change', function () {
      tool.databaseType = $(this).val();
      _updateCardSum(tid, tool);
      if (_cms[tid]) { try { _cms[tid].setOption('mode', _cmMode(tool.databaseType)); } catch (_) {} }
    });
    $body.find('.mct-conn').on('input', function () {
      tool.connectionName = $(this).val(); _updateCardSum(tid, tool);
    });
    $body.find('.mct-src').on('change', function () {
      tool.scriptSourceType = $(this).val();
      _updateCardSum(tid, tool);
      if (_cms[tid]) { try { _cms[tid].getWrapperElement().remove(); } catch (_) {} delete _cms[tid]; }
      _renderSrcCond($srcCond, tool);
    });
  }

  function _cmMode(dbType) {
    return dbType === 'mongodb' ? 'application/json' : 'text/x-sql';
  }

  function _exScript(dbType) {
    if (dbType === 'mongodb')
      return `{\n  "collection": "bill",\n  "operation": "find",\n  "filter": { "ClientCode": "<CLIENT_CODE>" },\n  "limit": <LIMIT>\n}`;
    if (dbType === 'mysql')
      return `SELECT *\nFROM Utility_bill\nWHERE ClientCode = '<CLIENT_CODE>'\nLIMIT <LIMIT>`;
    if (dbType === 'postgresql')
      return `SELECT *\nFROM "Utility"."bill"\nWHERE "ClientCode" = '<CLIENT_CODE>'\nLIMIT <LIMIT>`;
    return `SELECT TOP (<LIMIT>) *\nFROM BNDW.Utility.bill\nWHERE ClientCode = '<CLIENT_CODE>'`;
  }

  // ── Script Source conditional fields ─────────────────────────────────────
  function _renderSrcCond($c, tool) {
    const tid = tool.id;
    $c.empty();

    if (tool.scriptSourceType === 'configured_script') {
      const cmId = `mcp-cm-${tid}`;
      $c.append(`
        <div class="prop-field">
          <label class="prop-label">Script <span class="mcp-req">*</span></label>
          <div id="${cmId}" class="mcp-cm-wrap"></div>
        </div>
      `);
      setTimeout(() => {
        if (!window.CodeMirror) return;
        const el = document.getElementById(cmId);
        if (!el || _cms[tid]) return;
        const cm = CodeMirror(el, {
          value:        tool.script || _exScript(tool.databaseType || 'mssql'),
          mode:         _cmMode(tool.databaseType || 'mssql'),
          theme:        'dracula',
          lineNumbers:  true,
          tabSize:      2,
          lineWrapping: true,
          extraKeys:    { Tab: m => m.replaceSelection('  ') },
        });
        cm.setSize('100%', '180px');
        cm.on('change', () => { tool.script = cm.getValue(); });
        _cms[tid] = cm;
        if (!tool.script) tool.script = cm.getValue();
      }, 60);

    } else if (tool.scriptSourceType === 'llm_generated_script') {
      const llm = tool.llmScriptGeneration || (tool.llmScriptGeneration = {
        instruction: '', schemaContext: '',
        allowedTablesOrCollections: [], allowedFieldsOrColumns: [],
        requiredFilters: [], maxRowLimit: 100,
      });
      $c.append(_fld('LLM Script Instruction <span class="mcp-req">*</span>',
        `<textarea class="prop-textarea mct-llm-instr" rows="3" placeholder="Describe what data to query and how.">${_esc(llm.instruction || '')}</textarea>`));
      $c.append(_fld('Schema Context',
        `<textarea class="prop-textarea mct-llm-schema" rows="2" placeholder="Paste relevant table / column schema here.">${_esc(llm.schemaContext || '')}</textarea>`));
      $c.append(_fld('Allowed Tables / Collections',
        _listEditorArr(llm, 'allowedTablesOrCollections', 'e.g. BNDW.Utility.bill')));
      $c.append(_fld('Allowed Fields / Columns',
        _listEditorArr(llm, 'allowedFieldsOrColumns', 'e.g. BillSk, FacilitySk')));
      $c.append(_fld('Required Filters',
        _listEditorArr(llm, 'requiredFilters', 'e.g. ClientCode = <CLIENT_CODE>')));
      $c.append(_fld('Max Row Limit',
        `<input type="number" class="prop-input mct-llm-limit" value="${llm.maxRowLimit || 100}" min="1" max="10000" style="width:100px">`));

      $c.find('.mct-llm-instr').on('input',  function () { llm.instruction   = $(this).val(); });
      $c.find('.mct-llm-schema').on('input', function () { llm.schemaContext  = $(this).val(); });
      $c.find('.mct-llm-limit').on('input',  function () { llm.maxRowLimit    = parseInt($(this).val()) || 100; });

    } else if (tool.scriptSourceType === 'approved_template') {
      const tpls = [
        'bill_details_by_period', 'bill_summary_by_period', 'missing_bills_by_period',
        'usage_variance_by_period', 'mongodb_bill_details_by_period',
      ];
      const tpOpts = `<option value="">-- select template --</option>` +
        tpls.map(v => `<option value="${v}" ${tool.approvedTemplateName === v ? 'selected' : ''}>${v}</option>`).join('');
      $c.append(_fld('Template Name <span class="mcp-req">*</span>',
        `<select class="prop-select mct-tpl">${tpOpts}</select>`));
      $c.find('.mct-tpl').on('change', function () { tool.approvedTemplateName = $(this).val(); });
    }
  }

  // ── HTTP Tool Body ─────────────────────────────────────────────────────────
  function _renderHttpToolBody($body, tool) {
    const tid      = tool.id;
    const methodOpts = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(v =>
      `<option value="${v}" ${tool.method === v ? 'selected' : ''}>${v}</option>`).join('');
    const authOpts   = ['none', 'bearer_token', 'api_key', 'basic_auth'].map(v =>
      `<option value="${v}" ${tool.authType === v ? 'selected' : ''}>${v}</option>`).join('');

    $body.append(_fld('Tool Name <span class="mcp-req">*</span>',
      `<input type="text" class="prop-input mct-name" placeholder="snake_case_name" value="${_esc(tool.name)}">`));
    $body.append(_fld('Display Name',
      `<input type="text" class="prop-input mct-dname" placeholder="Human-readable name" value="${_esc(tool.displayName)}">`));
    $body.append(_fld('Description <span class="mcp-req">*</span>',
      `<textarea class="prop-textarea mct-desc" rows="2">${_esc(tool.description)}</textarea>`));
    $body.append(_fld('HTTP Method <span class="mcp-req">*</span>',
      `<select class="prop-select mct-method">${methodOpts}</select>`));
    $body.append(_fld('Endpoint URL <span class="mcp-req">*</span>',
      `<input type="text" class="prop-input mct-url" placeholder="https://api.example.com/v1/resource" value="${_esc(tool.url)}">`));
    $body.append(_fld('Request Headers', _kvEditor(tool, 'headers')));
    $body.append(_fld('Query Parameters', _kvEditor(tool, 'queryParams')));

    // Request body (hidden for GET / DELETE)
    const $bodyWrap = $('<div class="mct-body-wrap"></div>');
    $body.append($bodyWrap);
    _renderHttpBodySection($bodyWrap, tool);

    // Authentication
    $body.append(_fld('Authentication',
      `<select class="prop-select mct-auth">${authOpts}</select>`));
    const $authWrap = $('<div class="mct-auth-wrap"></div>');
    $body.append($authWrap);
    _renderHttpAuth($authWrap, tool);

    $body.append(_paramSection(tool));
    $body.append(_httpResultSection(tool));
    $body.append(_fafField(tool));

    const $test = $('<button type="button" class="df-add-btn mt-2"><i class="bi-check2-circle me-1"></i>Test Tool Configuration</button>');
    $test.on('click', () => _testHttpTool(tool));
    $body.append($test);

    $body.find('.mct-name').on('input', function () { tool.name = $(this).val(); _updateCardSum(tid, tool); });
    $body.find('.mct-dname').on('input', function () { tool.displayName = $(this).val(); });
    $body.find('.mct-desc').on('input',  function () { tool.description = $(this).val(); });
    $body.find('.mct-method').on('change', function () {
      tool.method = $(this).val();
      _updateCardSum(tid, tool);
      _renderHttpBodySection($bodyWrap, tool);
    });
    $body.find('.mct-url').on('input', function () { tool.url = $(this).val(); _updateCardSum(tid, tool); });
    $body.find('.mct-auth').on('change', function () {
      tool.authType = $(this).val();
      _renderHttpAuth($authWrap, tool);
    });
  }

  function _renderHttpBodySection($wrap, tool) {
    const tid = tool.id;
    if (_cms['hb_' + tid]) {
      try { _cms['hb_' + tid].getWrapperElement().remove(); } catch (_) {}
      delete _cms['hb_' + tid];
    }
    $wrap.empty();
    if (tool.method === 'GET' || tool.method === 'DELETE') return;

    const btOpts = ['none', 'json', 'form_data', 'raw'].map(v =>
      `<option value="${v}" ${(tool.bodyType || 'none') === v ? 'selected' : ''}>${v}</option>`).join('');
    $wrap.append(_fld('Request Body Type',
      `<select class="prop-select mct-btype">${btOpts}</select>`));

    const $bCond = $('<div class="mct-body-cond"></div>');
    $wrap.append($bCond);
    _renderHttpBodyCond($bCond, tool);

    $wrap.find('.mct-btype').on('change', function () {
      tool.bodyType = $(this).val();
      if (_cms['hb_' + tid]) {
        try { _cms['hb_' + tid].getWrapperElement().remove(); } catch (_) {}
        delete _cms['hb_' + tid];
      }
      _renderHttpBodyCond($bCond, tool);
    });
  }

  function _renderHttpBodyCond($c, tool) {
    const tid = tool.id;
    $c.empty();
    if (!tool.bodyType || tool.bodyType === 'none') return;

    if (tool.bodyType === 'form_data') {
      tool.bodyFormData = tool.bodyFormData || {};
      $c.append(_fld('Form Fields', _kvEditor(tool, 'bodyFormData')));
    } else {
      // json or raw — CodeMirror editor
      const cmId = `mcp-http-cm-${tid}`;
      const mode = tool.bodyType === 'json' ? 'application/json' : 'text/plain';
      $c.append(`
        <div class="prop-field">
          <label class="prop-label">Body Template <small style="color:var(--text-muted)">(use {{param}} placeholders)</small></label>
          <div id="${cmId}" class="mcp-cm-wrap"></div>
        </div>
      `);
      setTimeout(() => {
        if (!window.CodeMirror) return;
        const el = document.getElementById(cmId);
        if (!el || _cms['hb_' + tid]) return;
        const defaultVal = tool.bodyType === 'json' ? '{\n  \n}' : '';
        const cm = CodeMirror(el, {
          value:        tool.bodyTemplate || defaultVal,
          mode,
          theme:        'dracula',
          lineNumbers:  true,
          tabSize:      2,
          lineWrapping: true,
          extraKeys:    { Tab: m => m.replaceSelection('  ') },
        });
        cm.setSize('100%', '160px');
        cm.on('change', () => { tool.bodyTemplate = cm.getValue(); });
        _cms['hb_' + tid] = cm;
        if (!tool.bodyTemplate) tool.bodyTemplate = cm.getValue();
      }, 60);
    }
  }

  function _renderHttpAuth($wrap, tool) {
    $wrap.empty();
    if (!tool.authType || tool.authType === 'none') return;

    if (tool.authType === 'api_key') {
      $wrap.append(_fld('API Key Header Name',
        `<input type="text" class="prop-input mct-apiheader" placeholder="e.g. X-API-Key" value="${_esc(tool.apiKeyHeader || '')}">`));
    }
    $wrap.append(_fld('Credential Reference Name <span class="mcp-req">*</span>',
      `<input type="text" class="prop-input mct-cred" placeholder="Reference name only — do not enter raw secrets" value="${_esc(tool.credentialName || '')}">`));

    $wrap.find('.mct-cred').on('input',    function () { tool.credentialName = $(this).val(); });
    $wrap.find('.mct-apiheader').on('input', function () { tool.apiKeyHeader  = $(this).val(); });
  }

  // ── Function Tool Body ────────────────────────────────────────────────────
  function _renderFunctionToolBody($body, tool) {
    const tid = tool.id;

    $body.append(_fld('Tool Name <span class="mcp-req">*</span>',
      `<input type="text" class="prop-input mct-name" placeholder="snake_case_name" value="${_esc(tool.name)}">`));
    $body.append(_fld('Display Name',
      `<input type="text" class="prop-input mct-dname" placeholder="Human-readable name" value="${_esc(tool.displayName)}">`));
    $body.append(_fld('Description <span class="mcp-req">*</span>',
      `<textarea class="prop-textarea mct-desc" rows="2">${_esc(tool.description)}</textarea>`));
    $body.append(_fld('Function Path <span class="mcp-req">*</span>',
      `<input type="text" class="prop-input mct-fnpath" placeholder="e.g. mymodule.tools.get_weather" value="${_esc(tool.functionPath || '')}">`));

    const ptOpts = [
      { value: 'from_llm',       label: 'Payload from LLM' },
      { value: 'from_config',    label: 'Payload from User Config' },
      { value: 'from_variables', label: 'Payload from Variables' },
    ].map(o => `<option value="${o.value}" ${(tool.payloadType || 'from_llm') === o.value ? 'selected' : ''}>${o.label}</option>`).join('');
    $body.append(_fld('Payload Type', `<select class="prop-select mct-pttype">${ptOpts}</select>`));

    const _payloadVisible = pt => pt === 'from_config' || pt === 'from_variables';
    const $payloadWrap = $('<div class="mct-payload-wrap"></div>').toggle(_payloadVisible(tool.payloadType || 'from_llm'));
    $body.append($payloadWrap);
    if (_payloadVisible(tool.payloadType || 'from_llm')) _renderFunctionPayload($payloadWrap, tool);

    $body.append(_functionResultSection(tool));
    $body.append(_fafField(tool));

    const $test = $('<button type="button" class="df-add-btn mt-2"><i class="bi-check2-circle me-1"></i>Test Tool Configuration</button>');
    $test.on('click', () => _testFunctionTool(tool));
    $body.append($test);

    $body.find('.mct-name').on('input',   function () { tool.name         = $(this).val(); _updateCardSum(tid, tool); });
    $body.find('.mct-dname').on('input',  function () { tool.displayName  = $(this).val(); });
    $body.find('.mct-desc').on('input',   function () { tool.description  = $(this).val(); });
    $body.find('.mct-fnpath').on('input', function () { tool.functionPath = $(this).val(); _updateCardSum(tid, tool); });
    $body.find('.mct-pttype').on('change', function () {
      const prev = tool.payloadType;
      tool.payloadType = $(this).val();
      // Destroy CodeMirror when switching away from from_config
      if (prev === 'from_config' && tool.payloadType !== 'from_config') {
        const cmKey = 'fp_' + tid;
        if (_cms[cmKey]) { try { _cms[cmKey].getWrapperElement().remove(); } catch (_) {} delete _cms[cmKey]; }
      }
      const show = _payloadVisible(tool.payloadType);
      $payloadWrap.toggle(show);
      if (show) {
        _renderFunctionPayload($payloadWrap, tool);
        if (tool.payloadType === 'from_config') {
          setTimeout(() => { if (_cms['fp_' + tid]) _cms['fp_' + tid].refresh(); }, 20);
        }
      }
      _updateCardSum(tid, tool);
    });
  }

  // ── Function-payload variable picker (standalone, no VariablePicker.attach) ─
  function _fpGetMenu() {
    if (!_$fpMenu) {
      _$fpMenu = $(`
        <div class="df-var-menu">
          <input type="search" class="df-var-search prop-input" placeholder="Search…" style="margin-bottom:4px">
          <div class="df-var-list"></div>
        </div>`).hide();
      $('body').append(_$fpMenu);
      $(document).on('click.fppicker', e => {
        if (_$fpMenu &&
            !$(e.target).closest(_$fpMenu).length &&
            !$(e.target).closest('.fp-vpbtn').length)
          _$fpMenu.hide();
      });
    }
    return _$fpMenu;
  }

  function _fpVarList() {
    const items = [
      { token: '{{messages}}',           label: 'messages',           group: 'Messages' },
      { token: '{{system.userQuery}}',   label: 'system.userQuery',   group: 'System'   },
      { token: '{{system.userId}}',      label: 'system.userId',      group: 'System'   },
      { token: '{{system.sessionId}}',   label: 'system.sessionId',   group: 'System'   },
      { token: '{{system.timestamp}}',   label: 'system.timestamp',   group: 'System'   },
      { token: '{{system.locale}}',      label: 'system.locale',      group: 'System'   },
      { token: '{{system.environment}}', label: 'system.environment', group: 'System'   },
      { token: '{{thread.id}}',          label: 'thread.id',          group: 'Thread'   },
      { token: '{{thread.history}}',     label: 'thread.history',     group: 'Thread'   },
      { token: '{{thread.context}}',     label: 'thread.context',     group: 'Thread'   },
      { token: '{{runtime.error}}',      label: 'runtime.error',      group: 'Runtime'  },
    ];
    try {
      const agent = (typeof WorkflowStore !== 'undefined') ? WorkflowStore.getCurrentAgent() : null;
      if (agent && agent.variables) {
        Object.keys(agent.variables).forEach(k =>
          items.push({ token: `{{flow.${k}}}`, label: `flow.${k}`, group: 'Flow Variables' }));
      }
      if (agent && Array.isArray(agent.nodes)) {
        agent.nodes.forEach(n => {
          const name = n.name || n.id;
          const group = `Node: ${name}`;
          const seen = new Set();
          const _add = f => {
            if (!f || seen.has(f)) return;
            seen.add(f);
            items.push({ token: `{{nodes.${name}.output.${f}}}`, label: `nodes.${name}.output.${f}`, group });
          };
          if (n.config && Array.isArray(n.config.outputStructure))
            n.config.outputStructure.forEach(i => _add(i.key));
          if (n.config && Array.isArray(n.config.outputSchema))
            n.config.outputSchema.forEach(i => _add(i.name));
        });
      }
      if (typeof SystemParams !== 'undefined') {
        SystemParams.getCustomTokens().forEach(t => {
          if (!items.find(i => i.token === t.token))
            items.push({ token: t.token, label: t.label || t.token, group: 'System' });
        });
      }
    } catch (_) {}
    return items;
  }

  function _renderFunctionPayloadVars($wrap, tool) {
    $wrap.empty();
    tool.payloadVariablePath = tool.payloadVariablePath || '';

    const $input = $('<input type="text" class="prop-input mct-payload-var" placeholder="e.g. {{flow.myVariable}} or {{system.userQuery}}">');
    $input.val(tool.payloadVariablePath);
    $input.on('input', function () { tool.payloadVariablePath = $(this).val(); });

    const $btn = $('<button type="button" class="df-var-btn fp-vpbtn" title="Insert variable"><i class="bi-braces"></i></button>');

    const _openPicker = () => {
      const $m   = _fpGetMenu();
      const opts = _fpVarList();
      $m.find('.df-var-search').val('');
      const _fill = q => {
        const $list = $m.find('.df-var-list').empty();
        const filtered = q ? opts.filter(o => o.label.toLowerCase().includes(q.toLowerCase())) : opts;
        let lastGroup = null;
        filtered.forEach(o => {
          if (o.group !== lastGroup) {
            $list.append(`<div class="df-var-group">${_esc(o.group)}</div>`);
            lastGroup = o.group;
          }
          $list.append(
            $(`<div class="df-var-item">${_esc(o.label)}</div>`).on('mousedown', ev => {
              ev.preventDefault();
              $input.val(o.token);
              tool.payloadVariablePath = o.token;
              $input.focus();
              $m.hide();
            })
          );
        });
        if (!$list.children().length)
          $list.append('<div class="df-var-empty">No variables available</div>');
      };
      _fill('');
      $m.off('input.fps').find('.df-var-search').on('input.fps', function () { _fill($(this).val()); });
      const rect = $btn[0].getBoundingClientRect();
      $m.css({ top: rect.bottom + 2, left: rect.left, width: Math.max(260, rect.width || 260) }).show();
    };

    $btn.on('click', e => { e.stopPropagation(); _openPicker(); });

    // {{ trigger in the input
    $input.on('input.fpvar', function () {
      const inp = this, val = inp.value, pos = inp.selectionStart;
      if (pos >= 2 && val.substring(pos - 2, pos) === '{{') {
        inp.value = val.slice(0, pos - 2) + val.slice(pos);
        inp.setSelectionRange(pos - 2, pos - 2);
        tool.payloadVariablePath = inp.value;
        _openPicker();
      }
    });

    const $row = $('<div class="d-flex gap-2 align-items-center"></div>').append($input).append($btn);
    $wrap.append(
      $('<div class="prop-field"></div>')
        .append('<label class="prop-label">Variable Path <small style="color:var(--text-muted)">(type {{ or click {} to browse)</small></label>')
        .append($row)
    );
  }

  function _renderFunctionPayload($wrap, tool) {
    if (tool.payloadType === 'from_variables') { _renderFunctionPayloadVars($wrap, tool); return; }
    $wrap.empty();
    const tid   = tool.id;
    const cmKey = 'fp_' + tid;
    const cmId  = `mcp-fp-cm-${tid}`;

    const $btn = $('<button type="button" class="df-var-btn fp-vpbtn" title="Insert variable"><i class="bi-braces"></i></button>');
    const $hdr = $('<div class="d-flex align-items-center gap-2 mb-1"></div>')
      .append('<span class="prop-label mb-0" style="flex:1">Payload JSON <small style="color:var(--text-muted)">(type {{ or click {} to insert a variable)</small></span>')
      .append($btn);
    $wrap.append(
      $('<div class="prop-field"></div>')
        .append($hdr)
        .append(`<div id="${cmId}" class="mcp-cm-wrap"></div>`)
    );

    const _openFpPicker = () => {
      const cm   = _cms[cmKey];
      const $m   = _fpGetMenu();
      const opts = _fpVarList();
      $m.find('.df-var-search').val('');
      const _fill = q => {
        const $list = $m.find('.df-var-list').empty();
        const filtered = q ? opts.filter(o => o.label.toLowerCase().includes(q.toLowerCase())) : opts;
        let lastGroup = null;
        filtered.forEach(o => {
          if (o.group !== lastGroup) {
            $list.append(`<div class="df-var-group">${_esc(o.group)}</div>`);
            lastGroup = o.group;
          }
          $list.append(
            $(`<div class="df-var-item">${_esc(o.label)}</div>`).on('mousedown', ev => {
              ev.preventDefault();
              if (cm) cm.replaceSelection(o.token);
              tool.payloadTemplate = cm ? cm.getValue() : tool.payloadTemplate;
              if (cm) cm.focus();
              $m.hide();
            })
          );
        });
        if (!$list.children().length)
          $list.append('<div class="df-var-empty">No variables available</div>');
      };
      _fill('');
      $m.off('input.fps').find('.df-var-search').on('input.fps', function () { _fill($(this).val()); });
      const rect = $btn[0].getBoundingClientRect();
      $m.css({ top: rect.bottom + 2, left: rect.left, width: Math.max(240, rect.width || 240) }).show();
    };

    $btn.on('click', e => { e.stopPropagation(); _openFpPicker(); });

    setTimeout(() => {
      if (!window.CodeMirror) return;
      if (_cms[cmKey]) return;
      const el = document.getElementById(cmId);
      if (!el) return;
      const cm = CodeMirror(el, {
        value:        tool.payloadTemplate || '{\n  \n}',
        mode:         'application/json',
        theme:        'dracula',
        lineNumbers:  true,
        tabSize:      2,
        lineWrapping: true,
        extraKeys:    { Tab: m => m.replaceSelection('  ') },
      });
      cm.setSize('100%', '200px');
      cm.on('change', () => { tool.payloadTemplate = cm.getValue(); });
      _cms[cmKey] = cm;
      if (!tool.payloadTemplate) tool.payloadTemplate = cm.getValue();

      // {{ trigger → open picker
      cm.on('inputRead', (instance, changeObj) => {
        if (changeObj.text && changeObj.text[0] === '{') {
          const cursor = instance.getCursor();
          const line   = instance.getLine(cursor.line);
          if (cursor.ch >= 2 && line.substring(cursor.ch - 2, cursor.ch) === '{{') {
            instance.replaceRange('', { line: cursor.line, ch: cursor.ch - 2 }, cursor);
            _openFpPicker();
          }
        }
      });
    }, 60);
  }

  // ── Result Settings (Function) ────────────────────────────────────────────
  function _functionResultSection(tool) {
    tool.result = tool.result || { saveToFlowKey: '', saveToCache: false };
    const r = tool.result;

    const $sec  = $('<div class="mcp-subsec"><div class="mcp-subsec-title">Tool Result Settings</div><div class="mcp-subsec-body"></div></div>');
    const $body = $sec.find('.mcp-subsec-body');
    $body.append(_fld('Save Result To Flow Key',
      `<input type="text" class="prop-input mtr-key" placeholder="e.g. flow.functionResult" value="${_esc(r.saveToFlowKey)}">`));
    $body.append(`
      <label class="mcp-cache-label">
        <input type="checkbox" class="mtr-cache"${r.saveToCache ? ' checked' : ''}>
        Save result in cache
      </label>`);
    const $ckcWrap = $('<div class="mtr-cache-key-wrap"></div>').toggle(!!r.saveToCache);
    _buildCacheKeyConfig($ckcWrap, r);
    $body.append($ckcWrap);

    $sec.find('.mtr-key').on('input', function () { r.saveToFlowKey = $(this).val(); });
    $sec.find('.mtr-cache').on('change', function () {
      r.saveToCache = $(this).is(':checked');
      $ckcWrap.toggle(r.saveToCache);
    });
    return $sec;
  }

  function _testFunctionTool(tool) {
    const errs = [];
    if (!tool.name)         errs.push('Tool Name is required.');
    if (!tool.description)  errs.push('Description is required.');
    if (!tool.functionPath) errs.push('Function Path is required.');
    if (tool.payloadType === 'from_config' && !tool.payloadTemplate)
      errs.push('Payload JSON is required when "Payload from User Config" is selected.');
    if (tool.payloadType === 'from_variables' && !tool.payloadVariablePath)
      errs.push('Variable Path is required when "Payload from Variables" is selected.');
    if (errs.length) {
      alert('Configuration issues:\n\n' + errs.join('\n'));
    } else {
      alert('Function tool configuration is valid.');
    }
  }

  // ── Parameter Mapping section ─────────────────────────────────────────────
  function _paramSection(tool) {
    tool.parameters = tool.parameters || [];
    const $sec  = $('<div class="mcp-subsec"><div class="mcp-subsec-title">Dynamic Parameter Mapping</div><div class="mcp-subsec-body"></div></div>');
    const $body = $sec.find('.mcp-subsec-body');
    const $rows = $('<div class="mcp-param-rows"></div>');
    $body.append($rows);

    const _refresh = () => {
      $rows.empty();
      tool.parameters.forEach((p, i) => $rows.append(_paramRow(p, i, tool, _refresh)));
    };
    _refresh();

    const $add = $('<button type="button" class="df-add-btn mt-1"><i class="bi-plus-lg me-1"></i>Add Parameter</button>');
    $add.on('click', () => {
      tool.parameters.push({
        name: '', placeholder: '', source: 'flow', sourcePath: '',
        dataType: 'string', required: false, defaultValue: '', description: '', validationRule: '',
      });
      _refresh();
    });
    $body.append($add);
    return $sec;
  }

  function _paramRow(p, idx, tool, refresh) {
    const srcOpts = ['flow', 'system', 'user_input', 'llm', 'static'].map(v =>
      `<option value="${v}" ${p.source === v ? 'selected' : ''}>${v}</option>`).join('');
    const dtOpts  = ['string', 'integer', 'decimal', 'date', 'datetime', 'boolean', 'json'].map(v =>
      `<option value="${v}" ${p.dataType === v ? 'selected' : ''}>${v}</option>`).join('');

    const $r = $(`
      <div class="mcp-param-row">
        <div class="d-flex gap-1 mb-1 align-items-center flex-wrap">
          <input class="prop-input pr-n"  placeholder="Name"           value="${_esc(p.name)}"        style="flex:1.2;min-width:80px">
          <input class="prop-input pr-ph" placeholder="&lt;HOLDER&gt;" value="${_esc(p.placeholder)}" style="flex:1.2;min-width:80px">
          <select class="prop-select pr-s" style="flex:1;min-width:70px">${srcOpts}</select>
          <input class="prop-input pr-sp" placeholder="Source path"    value="${_esc(p.sourcePath)}"  style="flex:1.5;min-width:90px">
          <select class="prop-select pr-d" style="flex:1;min-width:70px">${dtOpts}</select>
          <label class="mcp-req-lbl"><input type="checkbox" class="pr-r" ${p.required ? 'checked' : ''}> Req</label>
          <button class="df-del-btn pr-del" title="Remove"><i class="bi-trash3"></i></button>
        </div>
        <div class="d-flex gap-1 flex-wrap">
          <input class="prop-input pr-dv"   placeholder="Default value"   value="${_esc(p.defaultValue)}"   style="flex:1;min-width:80px">
          <input class="prop-input pr-desc" placeholder="Description"     value="${_esc(p.description)}"   style="flex:2;min-width:100px">
          <input class="prop-input pr-vr"   placeholder="Validation rule" value="${_esc(p.validationRule)}" style="flex:2;min-width:100px">
        </div>
      </div>
    `);
    $r.find('.pr-n').on('input',    function () { p.name           = $(this).val(); });
    $r.find('.pr-ph').on('input',   function () { p.placeholder    = $(this).val(); });
    $r.find('.pr-s').on('change',   function () { p.source         = $(this).val(); });
    $r.find('.pr-sp').on('input',   function () { p.sourcePath     = $(this).val(); });
    $r.find('.pr-d').on('change',   function () { p.dataType       = $(this).val(); });
    $r.find('.pr-r').on('change',   function () { p.required       = $(this).is(':checked'); });
    $r.find('.pr-dv').on('input',   function () { p.defaultValue   = $(this).val(); });
    $r.find('.pr-desc').on('input', function () { p.description    = $(this).val(); });
    $r.find('.pr-vr').on('input',   function () { p.validationRule = $(this).val(); });
    $r.find('.pr-del').on('click',  () => { tool.parameters.splice(idx, 1); refresh(); });
    return $r;
  }

  // Attach a variable-selector button to a ckc value input.
  // Delegates to VariablePicker.attach so the full variable list (built-ins,
  // flow variables, node outputs) is always available — identical to the
  // Properties Panel variable picker.
  // Must be called AFTER the input is in the DOM.
  // getSrc: zero-arg fn returning current source ("fixed"|"flow"|"system").
  // Returns the $btn so callers can toggle its visibility on source change.
  function _ckcAttachVarBtn($input, getSrc) {
    if (typeof VariablePicker === 'undefined') return null;
    VariablePicker.attach($input, null);
    const $btn = $input.parent('.df-var-wrap').find('.df-var-btn');
    if ($btn.length) $btn.toggle(getSrc() !== 'fixed');
    return $btn.length ? $btn : null;
  }

  // ── Cache Key Config builder ──────────────────────────────────────────────
  function _buildCacheKeyConfig($container, r) {
    if (!r.cacheKeyConfig) {
      r.cacheKeyConfig = {
        namespace: { source: 'fixed', value: '' },
        cacheType: { source: 'fixed', value: '' },
        version:   { source: 'fixed', value: '' },
        digest:    [],
      };
    }
    const ckc = r.cacheKeyConfig;
    const $wrap = $('<div class="ckc-wrap"></div>');

    // Collected for post-DOM-insertion button attachment
    const _pairs = [];   // { $val, getSrc, btnHolder }

    // Namespace / Cache Type / Version — single-value fields
    [
      { key: 'namespace', label: 'Namespace'  },
      { key: 'cacheType', label: 'Cache Type' },
      { key: 'version',   label: 'Version'    },
    ].forEach(({ key, label }) => {
      if (!ckc[key]) ckc[key] = { source: 'fixed', value: '' };
      const fd = ckc[key];
      const srcOpts = ['fixed', 'system', 'flow'].map(v =>
        `<option value="${v}" ${fd.source === v ? 'selected' : ''}>${v}</option>`).join('');
      const $row = $(`
        <div class="ckc-row">
          <span class="ckc-label">${label}</span>
          <div class="ckc-controls">
            <select class="prop-select ckc-src" style="width:80px">${srcOpts}</select>
            <input type="text" class="prop-input ckc-val"
              placeholder="${fd.source === 'fixed' ? 'literal value' : fd.source + '.myVar'}"
              value="${_esc(fd.value || '')}">
          </div>
        </div>
      `);
      const $val = $row.find('.ckc-val');
      const btnHolder = { $btn: null };

      $row.find('.ckc-src').on('change', function () {
        fd.source = $(this).val();
        $val.attr('placeholder', fd.source === 'fixed' ? 'literal value' : fd.source + '.myVar');
        if (btnHolder.$btn) btnHolder.$btn.toggle(fd.source !== 'fixed');
      });
      $val.on('input', function () { fd.value = $(this).val(); });
      _pairs.push({ $val, getSrc: () => fd.source, btnHolder });
      $wrap.append($row);
    });

    // Digest — multi-value, system/flow variables only
    ckc.digest = ckc.digest || [];
    $wrap.append('<div class="ckc-digest-hdr"><span class="ckc-label">Digest</span></div>');
    const $dList = $('<div class="ckc-digest-list"></div>');

    const _renderDigest = () => {
      $dList.empty();
      ckc.digest.forEach((d, i) => {
        const dSrcOpts = ['system', 'flow'].map(v =>
          `<option value="${v}" ${d.source === v ? 'selected' : ''}>${v}</option>`).join('');
        const $dr = $(`
          <div class="ckc-digest-item">
            <select class="prop-select ckc-dsrc" style="width:75px">${dSrcOpts}</select>
            <input type="text" class="prop-input ckc-dval" placeholder="variable path" value="${_esc(d.value || '')}" style="flex:1">
            <button type="button" class="df-del-btn ckc-ddel" title="Remove"><i class="bi-x-lg"></i></button>
          </div>
        `);
        const $dval = $dr.find('.ckc-dval');
        $dr.find('.ckc-dsrc').on('change', function () { d.source = $(this).val(); });
        $dval.on('input', function () { d.value = $(this).val(); });
        $dr.find('.ckc-ddel').on('click', () => { ckc.digest.splice(i, 1); _renderDigest(); });
        $dList.append($dr);
      });
      // Defer so elements are in DOM before attaching (handles both initial render
      // before $container.append and re-renders from Add/Remove).
      setTimeout(() => {
        $dList.find('.ckc-digest-item').each(function () {
          const $dr   = $(this);
          const $dval = $dr.find('.ckc-dval');
          if (!$dval.parent().hasClass('df-var-wrap')) {
            _ckcAttachVarBtn($dval, () => $dr.find('.ckc-dsrc').val());
          }
        });
      }, 0);
    };
    _renderDigest();

    const $dAdd = $('<button type="button" class="df-add-btn mcp-sm-btn mt-1"><i class="bi-plus-lg me-1"></i>Add Digest Variable</button>');
    $dAdd.on('click', () => { ckc.digest.push({ source: 'flow', value: '' }); _renderDigest(); });
    $wrap.append($dList).append($dAdd);

    // Append to container first so elements are in DOM, then attach buttons.
    $container.append($wrap);
    _pairs.forEach(({ $val, getSrc, btnHolder }) => {
      btnHolder.$btn = _ckcAttachVarBtn($val, getSrc);
    });
  }

  // ── Result Settings (Database) ────────────────────────────────────────────
  function _resultSection(tool) {
    tool.result = tool.result || { format: 'rows', maxRows: 100, queryTimeout: 30, saveToFlowKey: '', saveToCache: false };
    const r       = tool.result;
    const fmtOpts = ['rows', 'single_object', 'summary', 'raw'].map(v =>
      `<option value="${v}" ${r.format === v ? 'selected' : ''}>${v}</option>`).join('');

    const $sec  = $('<div class="mcp-subsec"><div class="mcp-subsec-title">Tool Result Settings</div><div class="mcp-subsec-body"></div></div>');
    const $body = $sec.find('.mcp-subsec-body');
    $body.append(_fld('Result Format',
      `<select class="prop-select mtr-fmt">${fmtOpts}</select>`));
    $body.append(_fld('Max Result Rows',
      `<input type="number" class="prop-input mtr-max" value="${r.maxRows || 100}" min="1" max="10000" style="width:100px">`));
    $body.append(_fld('Query Timeout (s)',
      `<input type="number" class="prop-input mtr-timeout" value="${r.queryTimeout || 30}" min="5" max="600" style="width:100px">`));
    $body.append(_fld('Save Result To Flow Key',
      `<input type="text" class="prop-input mtr-key" placeholder="e.g. flow.queryResponse" value="${_esc(r.saveToFlowKey)}">`));
    $body.append(`
      <label class="mcp-cache-label">
        <input type="checkbox" class="mtr-cache"${r.saveToCache ? ' checked' : ''}>
        Save result in cache
      </label>`);
    const $ckcWrap = $('<div class="mtr-cache-key-wrap"></div>').toggle(!!r.saveToCache);
    _buildCacheKeyConfig($ckcWrap, r);
    $body.append($ckcWrap);

    $sec.find('.mtr-fmt').on('change', function () { r.format        = $(this).val(); });
    $sec.find('.mtr-max').on('input',  function () { r.maxRows       = parseInt($(this).val()) || 100; });
    $sec.find('.mtr-timeout').on('input', function () { r.queryTimeout = parseInt($(this).val()) || 30; });
    $sec.find('.mtr-key').on('input',  function () { r.saveToFlowKey = $(this).val(); });
    $sec.find('.mtr-cache').on('change', function () {
      r.saveToCache = $(this).is(':checked');
      $ckcWrap.toggle(r.saveToCache);
    });
    return $sec;
  }

  // ── Result Settings (HTTP) ────────────────────────────────────────────────
  function _httpResultSection(tool) {
    tool.result = tool.result || { format: 'json', saveToFlowKey: '', saveToCache: false };
    const r       = tool.result;
    const fmtOpts = ['json', 'text', 'raw', 'status_only'].map(v =>
      `<option value="${v}" ${r.format === v ? 'selected' : ''}>${v}</option>`).join('');

    const $sec  = $('<div class="mcp-subsec"><div class="mcp-subsec-title">Tool Result Settings</div><div class="mcp-subsec-body"></div></div>');
    const $body = $sec.find('.mcp-subsec-body');
    $body.append(_fld('Result Format',
      `<select class="prop-select mtr-fmt">${fmtOpts}</select>`));
    $body.append(_fld('Save Result To Flow Key',
      `<input type="text" class="prop-input mtr-key" placeholder="e.g. flow.apiResponse" value="${_esc(r.saveToFlowKey)}">`));
    $body.append(`
      <label class="mcp-cache-label">
        <input type="checkbox" class="mtr-cache"${r.saveToCache ? ' checked' : ''}>
        Save result in cache
      </label>`);
    const $ckcWrap = $('<div class="mtr-cache-key-wrap"></div>').toggle(!!r.saveToCache);
    _buildCacheKeyConfig($ckcWrap, r);
    $body.append($ckcWrap);

    $sec.find('.mtr-fmt').on('change', function () { r.format        = $(this).val(); });
    $sec.find('.mtr-key').on('input',  function () { r.saveToFlowKey = $(this).val(); });
    $sec.find('.mtr-cache').on('change', function () {
      r.saveToCache = $(this).is(':checked');
      $ckcWrap.toggle(r.saveToCache);
    });
    return $sec;
  }

  // ── Key-Value editor ─────────────────────────────────────────────────────
  function _kvEditor(obj, key) {
    obj[key] = obj[key] || {};
    let entries = Object.entries(obj[key]).map(([k, v]) => ({ k, v }));

    const _sync = () => {
      obj[key] = {};
      entries.forEach(e => { if (e.k !== '') obj[key][e.k] = e.v; });
    };

    const $wrap = $('<div class="mcp-kv-editor"></div>');
    const $rows = $('<div></div>');
    $wrap.append($rows);

    const _render = () => {
      $rows.empty();
      entries.forEach((e, i) => {
        const $r = $(`
          <div class="d-flex gap-1 mb-1 align-items-center">
            <input type="text" class="prop-input kv-k" placeholder="Key"   value="${_esc(e.k)}" style="flex:1">
            <input type="text" class="prop-input kv-v" placeholder="Value" value="${_esc(e.v)}" style="flex:2">
            <button type="button" class="df-del-btn kv-x" title="Remove"><i class="bi-x-lg"></i></button>
          </div>
        `);
        $r.find('.kv-k').on('input', function () { entries[i].k = $(this).val(); _sync(); });
        $r.find('.kv-v').on('input', function () { entries[i].v = $(this).val(); _sync(); });
        $r.find('.kv-x').on('click', () => { entries.splice(i, 1); _sync(); _render(); });
        $rows.append($r);
      });
    };
    _render();

    const $add = $('<button type="button" class="df-add-btn mt-1 mcp-sm-btn"><i class="bi-plus-lg me-1"></i>Add</button>');
    $add.on('click', () => { entries.push({ k: '', v: '' }); _render(); });
    $wrap.append($add);
    return $wrap;
  }

  // ── List editor ───────────────────────────────────────────────────────────
  function _listEditorArr(obj, key, placeholder) {
    obj[key] = obj[key] || [];
    const arr = obj[key];

    const $wrap = $('<div class="mcp-list-editor"></div>');
    const $rows = $('<div></div>');
    $wrap.append($rows);

    const _render = () => {
      $rows.empty();
      arr.forEach((v, i) => {
        const $r = $(`
          <div class="d-flex gap-1 mb-1 align-items-center">
            <input type="text" class="prop-input lst-v" placeholder="${_esc(placeholder || '')}" value="${_esc(v)}" style="flex:1">
            <button type="button" class="df-del-btn lst-x" title="Remove"><i class="bi-x-lg"></i></button>
          </div>
        `);
        $r.find('.lst-v').on('input', function () { arr[i] = $(this).val(); });
        $r.find('.lst-x').on('click', () => { arr.splice(i, 1); _render(); });
        $rows.append($r);
      });
    };
    _render();

    const $add = $('<button type="button" class="df-add-btn mt-1 mcp-sm-btn"><i class="bi-plus-lg me-1"></i>Add</button>');
    $add.on('click', () => { arr.push(''); _render(); });
    $wrap.append($add);
    return $wrap;
  }

  // ── Field wrapper ─────────────────────────────────────────────────────────
  function _fld(label, content) {
    const $f = $('<div class="prop-field"></div>');
    $f.append(`<label class="prop-label">${label}</label>`);
    $f.append(content);
    return $f;
  }

  // ── Validation ────────────────────────────────────────────────────────────
  function _validate() {
    const errs = [];
    if (!_cfg.serverName)
      errs.push('Server Name is required.');
    if ((_cfg.transportType === 'streamable_http' || _cfg.transportType === 'sse') && !_cfg.url)
      errs.push('Server URL is required for streamable_http / sse transport.');
    if (_cfg.transportType === 'stdio' && !_cfg.command)
      errs.push('Command is required for stdio transport.');

    const names = new Set();
    (_cfg.configuredTools || []).forEach((t, i) => {
      const isHttp = t.toolType === 'api';
      const isFn   = t.toolType === 'function';
      const typeLabel = isHttp ? 'HTTP' : isFn ? 'Function' : 'Database';
      const lbl    = `${typeLabel} Tool ${i + 1} (${t.name || 'unnamed'})`;

      if (!t.name)
        errs.push(`${lbl}: Tool Name is required.`);
      else if (!/^[a-z][a-z0-9_]*$/.test(t.name))
        errs.push(`${lbl}: Tool Name must be lowercase snake_case.`);
      else if (names.has(t.name))
        errs.push(`${lbl}: Tool Name "${t.name}" must be unique.`);
      else
        names.add(t.name);

      if (!t.description) errs.push(`${lbl}: Description is required.`);

      if (isHttp) {
        if (!t.url) errs.push(`${lbl}: Endpoint URL is required.`);
        if (t.authType && t.authType !== 'none' && !t.credentialName)
          errs.push(`${lbl}: Credential Reference Name is required when authentication is enabled.`);
      } else if (isFn) {
        if (!t.functionPath) errs.push(`${lbl}: Function Path is required.`);
        if (t.payloadType === 'from_config' && !t.payloadTemplate)
          errs.push(`${lbl}: Payload JSON is required when "Payload from User Config" is selected.`);
        if (t.payloadType === 'from_variables' && !t.payloadVariablePath)
          errs.push(`${lbl}: Variable Path is required when "Payload from Variables" is selected.`);
      } else {
        if (!t.connectionName) errs.push(`${lbl}: Connection Name is required.`);
        if (t.scriptSourceType === 'configured_script' && !t.script)
          errs.push(`${lbl}: Script is required.`);
        if (t.scriptSourceType === 'approved_template' && !t.approvedTemplateName)
          errs.push(`${lbl}: Template Name is required.`);
        if (t.scriptSourceType === 'llm_generated_script' &&
            !(t.llmScriptGeneration && t.llmScriptGeneration.instruction))
          errs.push(`${lbl}: LLM Script Instruction is required.`);
      }
    });
    return errs;
  }

  // ── Test Tool ─────────────────────────────────────────────────────────────
  function _testDbTool(tool) {
    const errs = [];
    if (!tool.name)           errs.push('Tool Name is required.');
    if (!tool.description)    errs.push('Description is required.');
    if (!tool.connectionName) errs.push('Connection Name is required.');
    if (tool.scriptSourceType === 'configured_script' && !tool.script)
      errs.push('Script is required.');
    if (tool.scriptSourceType === 'approved_template' && !tool.approvedTemplateName)
      errs.push('Template Name is required.');
    if (tool.scriptSourceType === 'llm_generated_script' &&
        !(tool.llmScriptGeneration && tool.llmScriptGeneration.instruction))
      errs.push('LLM Script Instruction is required.');
    (tool.parameters || []).forEach((p, i) => {
      if (!p.name) errs.push(`Parameter ${i + 1}: Name is required.`);
    });
    if (errs.length) {
      alert('Configuration issues:\n\n' + errs.join('\n'));
    } else {
      alert('Database tool configuration is valid.\n\n(Script execution is not performed in this phase.)');
    }
  }

  function _testHttpTool(tool) {
    const errs = [];
    if (!tool.name)        errs.push('Tool Name is required.');
    if (!tool.description) errs.push('Description is required.');
    if (!tool.url)         errs.push('Endpoint URL is required.');
    if (tool.authType && tool.authType !== 'none' && !tool.credentialName)
      errs.push('Credential Reference Name is required when authentication is enabled.');
    (tool.parameters || []).forEach((p, i) => {
      if (!p.name) errs.push(`Parameter ${i + 1}: Name is required.`);
    });
    if (errs.length) {
      alert('Configuration issues:\n\n' + errs.join('\n'));
    } else {
      alert('HTTP tool configuration is valid.\n\n(HTTP request execution is not performed in this phase.)');
    }
  }

  // ── Save ──────────────────────────────────────────────────────────────────
  function _save() {
    const errs = _validate();
    if (errs.length) {
      alert('Please fix the following issues:\n\n' + errs.slice(0, 12).join('\n'));
      return;
    }

    const node = WorkflowStore.getNode(_nodeId);
    if (!node) return;

    const tools = JSON.parse(JSON.stringify((node.config && node.config.tools) || []));
    if (!tools[_toolIdx]) { _close(); return; }

    tools[_toolIdx].mcp = JSON.parse(JSON.stringify(_cfg));
    if (!tools[_toolIdx].name && _cfg.displayName) tools[_toolIdx].name = _cfg.displayName;

    WorkflowStore.updateNodePath(_nodeId, 'config.tools', tools);
    $(document).trigger('workflow-dirty');

    const savedId = _nodeId;
    _close();

    if (window.PropertiesPanel && typeof PropertiesPanel.showNode === 'function') {
      PropertiesPanel.showNode(savedId);
    }
  }

  // ── Init ──────────────────────────────────────────────────────────────────
  $(document).ready(() => {
    $(document).on('click', '#mcp-modal-close, #mcp-modal-cancel', _close);
    $(document).on('click', '#mcp-modal-save', _save);
    $(document).on('click', '#mcp-modal-overlay', function (e) {
      if (e.target === this) _close();
    });
  });

  return { open };
})();
