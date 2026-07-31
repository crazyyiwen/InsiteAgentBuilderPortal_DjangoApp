/* runtime_mock.js — client-side mock execution engine */

const RuntimeMock = (() => {

  // ── Variable resolution ───────────────────────────────────────────────────
  // Resolves {{dot.path}} tokens against a flat context object.
  function _resolveVars(value, ctx) {
    if (typeof value !== 'string') return value;
    return value.replace(/\{\{([^}]+)\}\}/g, (_, path) => {
      const parts = path.trim().split('.');
      let cur = ctx;
      for (const p of parts) {
        if (cur == null) return `{{${path}}}`;
        cur = cur[p];
      }
      return cur != null ? String(cur) : `{{${path}}}`;
    });
  }

  function _resolveObj(obj, ctx) {
    if (typeof obj === 'string') return _resolveVars(obj, ctx);
    if (Array.isArray(obj)) return obj.map(v => _resolveObj(v, ctx));
    if (obj && typeof obj === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(obj)) out[k] = _resolveObj(v, ctx);
      return out;
    }
    return obj;
  }

  // ── Node executors ────────────────────────────────────────────────────────
  // Each returns a Promise<{output, log}> or throws.

  const _executors = {
    start(node, ctx) {
      return Promise.resolve({
        output: { result: ctx.flow && ctx.flow.input || '' },
        log: 'START — workflow execution began',
      });
    },

    llm(node, ctx) {
      const cfg = node.config || {};
      const model = cfg.model || 'mock-model';
      const prompt = _resolveVars(cfg.systemPrompt || cfg.prompt || '', ctx);
      return Promise.resolve({
        output: { result: `[MOCK LLM response from ${model}]`, prompt },
        log: `LLM — model: ${model}`,
      });
    },

    agent(node, ctx) {
      const cfg = node.config || {};
      const model = cfg.model || 'mock-model';
      return Promise.resolve({
        output: { result: `[MOCK Agent response via ${model}]` },
        log: `AGENT — model: ${model}`,
      });
    },

    rule(node, ctx) {
      const rules = (node.config || {}).rules || [];
      // Find the first non-default rule (mock always picks first, or default)
      const matched = rules.find(r => !r.isDefault) || rules[0];
      const ruleId  = matched ? matched.ruleId : 'default';
      return Promise.resolve({
        output: { result: ruleId, _ruleId: ruleId },
        log: `RULE — matched branch: ${ruleId} (mock always picks first)`,
      });
    },

    script(node, ctx) {
      const cfg  = node.config || {};
      const code = cfg.code || '';
      return Promise.resolve({
        output: { result: '[MOCK script output]', code: code.slice(0, 80) },
        log: `SCRIPT — ${code ? 'code present' : 'no code defined'}`,
      });
    },

    variable(node, ctx) {
      const updates = (node.config || {}).updates || [];
      updates.forEach(upd => {
        if (upd.path) {
          const parts = upd.path.split('.');
          let cur = ctx;
          for (let i = 0; i < parts.length - 1; i++) {
            if (cur[parts[i]] == null) cur[parts[i]] = {};
            cur = cur[parts[i]];
          }
          cur[parts[parts.length - 1]] = _resolveVars(String(upd.value || ''), ctx);
        }
      });
      return Promise.resolve({
        output: { result: 'variables updated' },
        log: `VARIABLE — ${updates.length} update(s) applied`,
      });
    },

    workflow(node, ctx) {
      const cfg     = node.config || {};
      const childId = cfg.agenticWorkflowId || null;
      const child   = childId ? WorkflowStore.getAgentById(childId) : null;
      if (!child) {
        return Promise.resolve({
          output: { result: '[MOCK sub-flow: child not loaded]' },
          log: `SUB FLOW — child ${childId || 'unknown'} not available`,
        });
      }
      // Recurse into child — shallow mock, not full recursion
      return Promise.resolve({
        output: { result: '[MOCK sub-flow completed]', childId },
        log: `SUB FLOW — executed child ${child.name || childId} (mock, no deep recursion)`,
      });
    },

    http_request(node, ctx) {
      const cfg = node.config || {};
      const url = _resolveVars(cfg.url || '', ctx);
      return Promise.resolve({
        output: { statusCode: 200, body: { mock: true }, url },
        log: `HTTP — ${cfg.method || 'GET'} ${url || '(no URL)'}`,
      });
    },

    human_input: _humanInputExecutor,

    approval(node, ctx) {
      return Promise.resolve({
        output: { approved: true, result: '[MOCK approval granted]' },
        log: 'APPROVAL — auto-approved in mock mode',
      });
    },

    output(node, ctx) {
      const mappings = (node.config || {}).outputMapping || [];
      const out = {};
      mappings.forEach(m => {
        if (m.target) out[m.target] = _resolveVars(m.source || '', ctx);
      });
      return Promise.resolve({
        output: out,
        log: `OUTPUT — ${mappings.length} mapping(s) applied`,
      });
    },

    note(node, ctx) {
      return Promise.resolve({
        output: {},
        log: `NOTE — ${(node.config || {}).text || '(empty note)'}`,
      });
    },

    tool(node, ctx) {
      const cfg = node.config || {};
      return Promise.resolve({
        output: { result: `[MOCK tool result for ${cfg.toolName || 'unknown'}]` },
        log: `TOOL — ${cfg.toolName || 'unknown'}`,
      });
    },
  };

  // human_input pauses execution and shows the modal
  function _humanInputExecutor(node, ctx) {
    return new Promise(resolve => {
      const cfg    = node.config || {};
      const prompt = _resolveVars(cfg.prompt || 'Please enter input:', ctx);
      const $modal = $('#human-input-modal');

      $modal.find('#human-input-prompt').text(prompt);
      $modal.find('#human-input-value').val('');

      const modal = new bootstrap.Modal($modal[0]);
      modal.show();

      // One-shot submit handler
      $modal.find('#human-input-submit').off('click.mock').on('click.mock', () => {
        const val = $modal.find('#human-input-value').val() || '';
        modal.hide();
        resolve({
          output: { result: val, userInput: val },
          log: `HUMAN INPUT — user provided: "${val}"`,
        });
      });
    });
  }

  // ── Topology helpers ──────────────────────────────────────────────────────
  function _buildAdjacency(nodes, edges) {
    const adj = {};
    nodes.forEach(n => { adj[n.id] = []; });
    edges.forEach(e => {
      if (adj[e.source]) adj[e.source].push({ target: e.target, handle: e.sourceHandle });
    });
    return adj;
  }

  function _findStartNode(nodes) {
    return nodes.find(n => n.type === 'start') || nodes[0] || null;
  }

  // ── Execution engine ──────────────────────────────────────────────────────
  async function _execute(agentJson, initialInput) {
    const nodes = agentJson.nodes || [];
    const edges = agentJson.edges || [];
    const adj   = _buildAdjacency(nodes, edges);
    const byId  = {};
    nodes.forEach(n => { byId[n.id] = n; });

    const ctx = {
      system: { userQuery: initialInput, sessionId: 'mock-session', timestamp: new Date().toISOString() },
      flow:   { input: initialInput, output: null, status: 'running' },
      thread: { id: 'mock-thread', turnCount: 1 },
      runtime:{ nodeId: null, iteration: 0, error: null },
      vars:   {},
    };

    const trace      = [];
    const visited    = new Set();
    const MAX_STEPS  = 50;

    let current = _findStartNode(nodes);

    while (current && trace.length < MAX_STEPS) {
      if (visited.has(current.id)) {
        trace.push({ nodeId: current.id, nodeName: current.name || current.id, nodeType: current.type, status: 'cycle_detected', log: 'Cycle detected — halted' });
        break;
      }
      visited.add(current.id);
      ctx.runtime.nodeId = current.id;

      const executor = _executors[current.type] || _executors.note;
      let output, log;
      try {
        ({ output, log } = await executor(current, ctx));
      } catch (err) {
        output = { error: String(err) };
        log    = `ERROR in ${current.type}: ${err}`;
        trace.push({ nodeId: current.id, nodeName: current.name || current.id, nodeType: current.type, status: 'error', log, output });
        break;
      }

      // Merge node output into context
      if (output) {
        ctx.vars[current.name || current.id] = output;
        if (current.type === 'output') ctx.flow.output = output;
      }

      trace.push({
        nodeId:   current.id,
        nodeName: current.name || current.id,
        nodeType: current.type,
        status:   'mock_executed',
        log,
        output,
      });

      // Determine next node
      const nexts = adj[current.id] || [];
      if (current.type === 'rule' && output && output._ruleId) {
        const branch = nexts.find(nx => nx.handle === output._ruleId) || nexts[0];
        current = branch ? byId[branch.target] : null;
      } else {
        current = nexts[0] ? byId[nexts[0].target] : null;
      }
    }

    if (trace.length >= MAX_STEPS) {
      trace.push({ nodeId: 'engine', nodeName: 'Engine', nodeType: 'limit', status: 'halted', log: `Halted after ${MAX_STEPS} steps`, output: {} });
    }

    return { trace, finalOutput: ctx.flow.output, context: ctx };
  }

  // ── UI ────────────────────────────────────────────────────────────────────
  function run() {
    const agent = WorkflowStore.toCurrentAgentJson();
    if (!agent) return;

    const $body = $('#mock-run-body').empty();
    $body.html('<div class="text-muted"><i class="bi-hourglass-split me-1"></i>Running mock execution…</div>');
    new bootstrap.Modal('#mock-run-modal').show();

    const input = prompt('Mock input (system.userQuery):', '') || '';

    _execute(agent, input)
      .then(result => _renderResult(result, agent))
      .catch(err => {
        $('#mock-run-body').html(`<div style="color:#f38ba8">Execution error: ${_esc(String(err))}</div>`);
      });
  }

  function _renderResult(result, agent) {
    const $body = $('#mock-run-body').empty();

    const nodeCount = (result.trace || []).filter(t => t.status !== 'halted').length;

    $body.append(`
      <div class="d-flex align-items-center gap-2 mb-3" style="color:#a6e3a1">
        <i class="bi-play-circle-fill fs-5"></i>
        <strong>Mock execution completed — ${nodeCount} node(s) visited</strong>
      </div>
    `);

    if (result.finalOutput) {
      $body.append(`
        <div class="mb-3">
          <div class="val-group-header" style="color:#89b4fa">Final Output</div>
          <pre class="mock-output-pre">${_esc(JSON.stringify(result.finalOutput, null, 2))}</pre>
        </div>`);
    }

    $body.append('<div class="val-group-header mb-2" style="color:#cdd6f4">Execution Trace</div>');

    const $trace = $('<div class="mock-trace"></div>');
    (result.trace || []).forEach(t => {
      const statusColor = t.status === 'error' ? '#f38ba8' : t.status === 'cycle_detected' ? '#fab387' : '#a6e3a1';
      $trace.append(`
        <div class="mock-trace-row">
          <span class="mock-trace-type" style="color:var(--accent)">${_esc(t.nodeType)}</span>
          <span class="mock-trace-name">${_esc(t.nodeName)}</span>
          <span class="mock-trace-status" style="color:${statusColor}">${_esc(t.status)}</span>
          <span class="mock-trace-log text-muted">${_esc(t.log || '')}</span>
        </div>
      `);
    });
    $body.append($trace);
  }

  function _esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  return { run };
})();
