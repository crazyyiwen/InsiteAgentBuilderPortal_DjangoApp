/* canvas.js — node rendering, drag/drop, edge drawing, pan/zoom */

const Canvas = (() => {
  let $wrap, $root, $svg, $nodeLayer;
  let connectingFrom = null;   // { nodeId, handleEl }
  let _edgePreviewPath = null;
  let _nodeDragging = null;    // active node drag state
  let _panState    = null;     // { startX, startY, px, py, moved } or null
  let _edgeBending = null;     // { edge, g, mainPath, hitPath, s, t, startX, startY, startOx, startOy, currentOx, currentOy, moved } or null

  // ── Init ────────────────────────────────────────────────────

  function init() {
    $wrap      = $('#canvas-wrap');
    $root      = $('#canvas-transform-root');
    $svg       = $('#edge-svg');
    $nodeLayer = $('#node-layer');

    _bindCanvasEvents();
    _bindDroppable();
  }

  // ── Full render ─────────────────────────────────────────────

  function render() {
    const agent = WorkflowStore.getCurrentAgent();
    $nodeLayer.empty();
    _clearSvgEdges();

    if (!agent) return;

    // Render nodes first (so we can calculate handle positions for edges)
    (agent.nodes || []).forEach(node => _renderNode(node));
    // Edges after so handle positions are in DOM
    setTimeout(() => {
      (agent.edges || []).forEach(edge => _renderEdge(edge));
      _updateMinimap();
    }, 0);

    _applyTransform();
  }

  // ── Node rendering ──────────────────────────────────────────

  function _renderNode(node) {
    const def    = WorkflowStore.getNodeTypeDef(node.type) || {};
    const color  = def.color || '#6b7280';
    const icon   = def.icon  || 'bi-circle';
    const label  = def.label || node.type;
    const isSelected = node.selected;

    // Resolve child agent for workflow nodes
    let bodyHtml = '';
    const modelText = (node.config && (node.config.model || node.config.toolName)) || '';
    if (modelText) {
      bodyHtml = `<div class="node-pill">${_esc(modelText)}</div>`;
    }
    if (node.type === 'workflow') {
      const child = WorkflowStore.resolveChildForNode(node);
      if (child) {
        bodyHtml = `<div class="node-pill resolved">${_esc(child.displayName || child.name)}</div>`;
      } else if (node.config && node.config.agenticWorkflowId) {
        bodyHtml = `<div class="node-pill unresolved">Unresolved ref</div>`;
      }
    }

    // Start node has no input; Output node has no output
    const hasTarget = node.type !== 'start';
    const hasSource = node.type !== 'output';

    const $node = $(`
      <div class="wf-node${isSelected ? ' selected' : ''}${node.type === 'workflow' && !WorkflowStore.resolveChildForNode(node) && node.config && node.config.agenticWorkflowId ? ' node-missing' : ''}"
           id="node-${node.id}"
           data-node-id="${node.id}"
           style="left:${node.position.x}px;top:${node.position.y}px">
        ${hasTarget ? `<div class="node-handle target" data-node-id="${node.id}" data-handle="default" title="Connect here"></div>` : ''}
        <div class="node-header">
          <div class="node-icon" style="background:${color}">
            <i class="${icon}"></i>
          </div>
          <div class="node-title-block">
            <div class="node-name">${_esc(node.name || label)}</div>
            <div class="node-type-label">${label}</div>
          </div>
        </div>
        ${bodyHtml ? `<div class="node-body">${bodyHtml}</div>` : ''}
        ${hasSource ? `<div class="node-handle source" data-node-id="${node.id}" data-handle="default" title="Drag to connect"></div>` : ''}
      </div>
    `);

    // Rule nodes: one source handle per rule, stacked on the right side
    if (node.type === 'rule') {
      $node.find('.node-handle.source').remove();
      const rules = (node.config && Array.isArray(node.config.rules) && node.config.rules.length)
        ? node.config.rules
        : [{ ruleId: 'default', label: 'True' }, { ruleId: 'else', label: 'Else' }];
      rules.forEach((rule, i) => {
        const pct = Math.round(((i + 1) / (rules.length + 1)) * 100);
        $node.append(`
          <div class="node-handle source" data-node-id="${node.id}" data-handle="${_esc(rule.ruleId)}"
               title="${_esc(rule.label || rule.ruleId)}"
               style="right:-8px;top:${pct}%;transform:translateY(-50%)">
          </div>
        `);
      });
    // Other branching nodes with multiple handles defined in registry
    } else if (def.handles && def.handles.sources && def.handles.sources.length > 1) {
      $node.find('.node-handle.source').remove();
      def.handles.sources.forEach((h, i) => {
        const pct = Math.round(((i + 1) / (def.handles.sources.length + 1)) * 100);
        $node.append(`
          <div class="node-handle source" data-node-id="${node.id}" data-handle="${h.id}"
               title="${h.label || h.id}"
               style="right:-8px;top:${pct}%;transform:translateY(-50%)">
          </div>
        `);
      });
    }

    // Agent nodes: one extra bottom source handle per handoff target
    if (node.type === 'agent' && node.config && Array.isArray(node.config.handoffTarget)) {
      const targets = node.config.handoffTarget.filter(Boolean);
      targets.forEach((targetId, i) => {
        const tNode = (WorkflowStore.getCurrentAgent().nodes || []).find(n => n.id === targetId);
        const label = tNode ? (tNode.name || targetId) : targetId;
        const leftPct = Math.round(((i + 1) / (targets.length + 1)) * 100);
        $node.append(`
          <div class="node-handle source handoff-handle"
               data-node-id="${node.id}"
               data-handle="handoff-${_esc(targetId)}"
               title="Handoff → ${_esc(label)}"
               style="bottom:-8px;left:${leftPct}%;top:auto;right:auto;transform:translateX(-50%)">
          </div>
        `);
      });
    }

    // Node click → select (skip if this node was just dragged)
    $node.on('click', function (e) {
      if ($node.data('node-dragged')) { $node.removeData('node-dragged'); return; }
      if ($(e.target).closest('.node-handle').length) return;
      e.stopPropagation();
      WorkflowStore.selectNode(node.id);
      _refreshNodeSelection();
      $(document).trigger('node-selected', [node.id]);
    });

    // Double-click on workflow node → open child
    if (node.type === 'workflow') {
      $node.on('dblclick', function (e) {
        e.stopPropagation();
        const child = WorkflowStore.resolveChildForNode(node);
        if (child) $(document).trigger('load-agent', [child.agenticWorkflowId]);
      });
    }

    // Delete key
    $node.on('keydown', function (e) {
      if (e.key === 'Delete' || e.key === 'Backspace') _deleteSelectedNode();
    });

    // Source handle → start edge drawing (blocked in read-only)
    $node.find('.node-handle.source').on('mousedown', function (e) {
      if (WorkflowStore.isReadOnlyState()) return;
      e.stopPropagation();
      connectingFrom = { nodeId: node.id, handleId: $(this).data('handle') };
      _startEdgePreview(e);
    });

    // Target handle hover — visual feedback while a new wire is being drawn
    $node.find('.node-handle.target').on('mouseenter', function () {
      if (connectingFrom && connectingFrom.nodeId !== node.id) $(this).addClass('connect-hover');
    }).on('mouseleave', function () {
      $(this).removeClass('connect-hover');
    });

    // Custom zoom-aware node drag (replaces jQuery UI draggable which
    // miscalculates positions when the container has a CSS transform)
    $node.on('mousedown', function (e) {
      if (e.button !== 0) return;
      if ($(e.target).closest('.node-handle').length) return;
      if (WorkflowStore.isReadOnlyState()) return;
      e.stopPropagation();   // prevent canvas pan from starting
      const cur = WorkflowStore.getCurrentAgent().nodes.find(n => n.id === node.id);
      _nodeDragging = {
        nodeId: node.id,
        startX: e.pageX,
        startY: e.pageY,
        origX: cur ? cur.position.x : node.position.x,
        origY: cur ? cur.position.y : node.position.y,
        $el: $node,
        moved: false,
      };
    });

    $nodeLayer.append($node);
  }

  function refreshNode(nodeId) {
    $(`#node-${nodeId}`).remove();
    const node = WorkflowStore.getCurrentAgent().nodes.find(n => n.id === nodeId);
    if (node) {
      _renderNode(node);
      _redrawEdgesForNode(nodeId);
    }
  }

  function _refreshNodeSelection() {
    const sel = WorkflowStore.getSelectedNode();
    $nodeLayer.find('.wf-node').each(function () {
      $(this).toggleClass('selected', !!(sel && $(this).data('node-id') === sel.id));
    });
  }

  // ── Edge rendering ──────────────────────────────────────────

  function _clearSvgEdges() {
    $svg.find('.edge-group').remove();
  }

  function _renderEdge(edge) {
    if (!edge) return;
    const $src = $(`#node-${edge.source} .node-handle.source[data-handle="${edge.sourceHandle || 'default'}"]`);
    const $tgt = $(`#node-${edge.target} .node-handle.target`);

    if (!$src.length || !$tgt.length) return;

    const s      = _handleCenter($src);
    const t      = _handleCenter($tgt);
    const offset = (edge.data && edge.data.offset) || { x: 0, y: 0 };
    const path   = _bezierPath(s, t, offset);
    const mid    = _bezierMid(s, t, offset);
    const midX   = mid.x;
    const midY   = mid.y;

    // Must use createElementNS — jQuery $('<g>') creates HTML-namespace elements
    // that are silently ignored when appended to an SVG.
    const NS = 'http://www.w3.org/2000/svg';
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'edge-group');
    g.dataset.edgeId = edge.id;

    const p = document.createElementNS(NS, 'path');
    p.setAttribute('class', 'wf-edge');
    p.setAttribute('d', path);
    p.setAttribute('marker-end', 'url(#arrowhead)');

    // Wide transparent hit-area path.
    // IMPORTANT: use style.pointerEvents (inline CSS) not setAttribute — the SVG
    // pointer-events attribute cannot override an inherited CSS value, but inline
    // CSS can. #edge-svg has pointer-events:none which would cascade to children
    // via CSS inheritance if only the SVG attribute were used.
    const hitPath = document.createElementNS(NS, 'path');
    hitPath.setAttribute('d', path);
    hitPath.setAttribute('stroke', 'rgba(0,0,0,0)');
    hitPath.setAttribute('stroke-width', '20');
    hitPath.setAttribute('fill', 'none');
    hitPath.style.pointerEvents = 'stroke'; // inline CSS overrides inherited none
    hitPath.style.cursor = 'grab';

    // Delete button circle + × text, hidden by default
    const delCircle = document.createElementNS(NS, 'circle');
    delCircle.setAttribute('cx', String(midX));
    delCircle.setAttribute('cy', String(midY));
    delCircle.setAttribute('r', '9');
    delCircle.setAttribute('class', 'edge-del-circle');
    delCircle.style.pointerEvents = 'all'; // inline CSS overrides inherited none
    delCircle.style.opacity = '0';
    delCircle.style.cursor = 'pointer';

    const delText = document.createElementNS(NS, 'text');
    delText.setAttribute('x', String(midX));
    delText.setAttribute('y', String(midY + 4));
    delText.setAttribute('text-anchor', 'middle');
    delText.setAttribute('class', 'edge-del-text');
    delText.style.pointerEvents = 'none';
    delText.style.opacity = '0';
    delText.textContent = '×';

    g.appendChild(p);
    g.appendChild(hitPath);
    g.appendChild(delCircle);
    g.appendChild(delText);
    $svg[0].appendChild(g);

    // Hover on the group <g> — mouseenter/mouseleave don't bubble, so they
    // fire exactly once when the cursor enters or leaves the whole group.
    // This avoids the flicker that occurs when moving between hit-path and circle.
    const _showDel = () => { delCircle.style.opacity = '1'; delText.style.opacity = '1'; };
    const _hideDel = () => { delCircle.style.opacity = '0'; delText.style.opacity = '0'; };
    g.addEventListener('mouseenter', _showDel);
    g.addEventListener('mouseleave', _hideDel);

    const _deleteEdge = (e) => {
      e.stopPropagation();
      const a = WorkflowStore.getCurrentAgent();
      // Handoff edge: also remove from source node's config.handoffTarget
      if (edge.data && edge.data.handoff === true && a) {
        const srcNode = (a.nodes || []).find(n => n.id === edge.source);
        if (srcNode && srcNode.config && Array.isArray(srcNode.config.handoffTarget)) {
          srcNode.config.handoffTarget = srcNode.config.handoffTarget.filter(id => id !== edge.target);
        }
        WorkflowStore.deleteEdge(edge.id);
        g.remove();
        refreshNode(edge.source);
        const sel = WorkflowStore.getSelectedNode();
        if (sel && sel.id === edge.source) PropertiesPanel.showNode(edge.source);
      } else {
        WorkflowStore.deleteEdge(edge.id);
        g.remove();
        _updateMinimap();
      }
      WorkflowStore.markDirty();
      $(document).trigger('workflow-dirty');
    };
    // Mousedown on hit area: click → select edge, drag → bend the wire path
    hitPath.addEventListener('mousedown', function (e) {
      if (WorkflowStore.isReadOnlyState()) return;
      e.stopPropagation(); // prevent canvas pan; no preventDefault — suppresses mousemove on SVG in Chrome
      const curOffset = (edge.data && edge.data.offset) || { x: 0, y: 0 };
      _edgeBending = {
        edge, g, mainPath: p, hitPath,
        s, t,
        startX: e.pageX, startY: e.pageY,
        startOx: curOffset.x, startOy: curOffset.y,
        currentOx: curOffset.x, currentOy: curOffset.y,
        moved: false,
      };
    });
    // Stop click on wire from bubbling to the canvas deselect handler
    hitPath.addEventListener('click', function (e) {
      e.stopPropagation();
    });
    // Only the × circle deletes the edge
    delCircle.addEventListener('click', _deleteEdge);
  }

  function _redrawEdgesForNode(nodeId) {
    // Remove and re-draw all edges touching this node
    const edges = (WorkflowStore.getCurrentAgent().edges || []).filter(
      e => e.source === nodeId || e.target === nodeId
    );
    edges.forEach(e => {
      $svg.find(`[data-edge-id="${e.id}"]`).remove();
      _renderEdge(e);
    });
  }

  function _refreshEdgeSelection() {
    const sel = WorkflowStore.getSelectedEdge();
    $svg.find('.edge-group path').each(function () {
      const edgeId = $(this).closest('.edge-group').data('edge-id');
      $(this).toggleClass('selected', !!(sel && edgeId === sel.id));
    });
  }

  function _handleCenter($el) {
    // Position relative to #canvas-transform-root
    const rootOff = $root.offset();
    const elOff   = $el.offset();
    const zoom    = WorkflowStore.getZoom();
    return {
      x: (elOff.left - rootOff.left + $el.outerWidth()  / 2) / zoom,
      y: (elOff.top  - rootOff.top  + $el.outerHeight() / 2) / zoom,
    };
  }

  function _bezierPath(s, t, offset) {
    const ox = (offset && offset.x) || 0;
    const oy = (offset && offset.y) || 0;
    const dx = Math.max(Math.abs(t.x - s.x) * 0.5, 60);
    return `M ${s.x} ${s.y} C ${s.x + dx + ox} ${s.y + oy}, ${t.x - dx + ox} ${t.y + oy}, ${t.x} ${t.y}`;
  }

  // Visual midpoint of the bezier at t=0.5 — moves with the bend offset.
  // Derived analytically: P(0.5) = (sx+tx)/2 + (3/4)*ox, same for y.
  function _bezierMid(s, t, offset) {
    const ox = (offset && offset.x) || 0;
    const oy = (offset && offset.y) || 0;
    return { x: (s.x + t.x) / 2 + 0.75 * ox, y: (s.y + t.y) / 2 + 0.75 * oy };
  }

  // ── Edge preview while connecting ───────────────────────────

  function _startEdgePreview(e) {
    if (!_edgePreviewPath) {
      _edgePreviewPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      _edgePreviewPath.setAttribute('id', 'edge-preview');
      _edgePreviewPath.setAttribute('stroke', '#89b4fa');
      _edgePreviewPath.setAttribute('stroke-width', '2');
      _edgePreviewPath.setAttribute('stroke-dasharray', '6 3');
      _edgePreviewPath.setAttribute('fill', 'none');
      $svg[0].appendChild(_edgePreviewPath);
    }
  }

  function _clearEdgePreview() {
    if (_edgePreviewPath) { _edgePreviewPath.remove(); _edgePreviewPath = null; }
  }

  // ── Canvas events (pan, zoom, delete) ───────────────────────

  function _bindCanvasEvents() {
    const wrapEl = $wrap[0];

    // ── Canvas pan — native events bypass jQuery UI interception ──────────
    // capture:true fires before any jQuery bubble-phase handler (incl. jQuery UI)
    wrapEl.addEventListener('mousedown', function (e) {
      if (e.button !== 0 && e.button !== 1) return;
      if (_nodeDragging) return;
      if (connectingFrom) return;
      if (e.target.closest('.wf-node, .node-handle, #canvas-controls, #minimap')) return;
      if (e.target.closest && e.target.closest('.edge-group')) return; // edge click/drag — do not pan
      _panState = {
        startX: e.pageX, startY: e.pageY,
        px: WorkflowStore.getPan().x, py: WorkflowStore.getPan().y,
        moved: false,
      };
      $wrap.addClass('panning');
      e.preventDefault();
    }, { capture: true });

    document.addEventListener('mousemove', function (e) {
      if (!_panState) return;
      const dx = e.pageX - _panState.startX;
      const dy = e.pageY - _panState.startY;
      if (!_panState.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) _panState.moved = true;
      WorkflowStore.setPan(_panState.px + dx, _panState.py + dy);
      _applyTransform();
    }, { passive: true });

    document.addEventListener('mouseup', function () {
      // Clear pan state regardless of where mouse was released
      if (_panState) {
        _panState = null;
        $wrap.removeClass('panning');
      }
      // Cancel any in-progress wire that ended outside the canvas
      if (connectingFrom) {
        $nodeLayer.find('.connect-hover').removeClass('connect-hover');
        connectingFrom = null;
        _clearEdgePreview();
      }
    });

    // Click on canvas background → deselect (only if mouse did not pan)
    $wrap.on('click', function (e) {
      // If a pan drag just finished, _panState is already null but we can check
      // if the mouseup-to-click distance was trivial via the absence of 'panning' class
      if ($(e.target).closest('.wf-node').length) return;
      // Suppress click that followed a pan drag (pan sets moved flag before clearing state)
      if ($wrap.data('pan-was-drag')) { $wrap.removeData('pan-was-drag'); return; }
      WorkflowStore.clearSelection();
      _refreshNodeSelection();
      _refreshEdgeSelection();
      $(document).trigger('node-deselected');
    });

    // Edge preview while drawing a new wire OR dragging an existing wire to reconnect
    $wrap.on('mousemove', function (e) {
      const rootOff = $root.offset();
      const zoom    = WorkflowStore.getZoom();

      // ── New-wire preview ─────────────────────────────────────
      if (connectingFrom && _edgePreviewPath) {
        const handleSel = connectingFrom.handleId
          ? `#node-${connectingFrom.nodeId} .node-handle.source[data-handle="${connectingFrom.handleId}"]`
          : `#node-${connectingFrom.nodeId} .node-handle.source`;
        const $srcH = $(handleSel);
        if (!$srcH.length) return;
        const s = _handleCenter($srcH.first());
        const t = { x: (e.pageX - rootOff.left) / zoom, y: (e.pageY - rootOff.top) / zoom };
        _edgePreviewPath.setAttribute('d', _bezierPath(s, t));

      // ── Edge bend (reshape wire path) ────────────────────────
      } else if (_edgeBending) {
        const dx = e.pageX - _edgeBending.startX;
        const dy = e.pageY - _edgeBending.startY;
        if (!_edgeBending.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
          _edgeBending.moved = true;
          _edgeBending.hitPath.style.cursor = 'grabbing';
        }
        if (_edgeBending.moved) {
          const newOx = _edgeBending.startOx + dx / zoom;
          const newOy = _edgeBending.startOy + dy / zoom;
          _edgeBending.currentOx = newOx;
          _edgeBending.currentOy = newOy;
          const newPath = _bezierPath(_edgeBending.s, _edgeBending.t, { x: newOx, y: newOy });
          _edgeBending.mainPath.setAttribute('d', newPath);
          _edgeBending.hitPath.setAttribute('d', newPath);
          // Keep the delete button at the visual wire midpoint
          const mid = _bezierMid(_edgeBending.s, _edgeBending.t, { x: newOx, y: newOy });
          const delC = _edgeBending.g.querySelector('.edge-del-circle');
          const delT = _edgeBending.g.querySelector('.edge-del-text');
          if (delC) { delC.setAttribute('cx', String(mid.x)); delC.setAttribute('cy', String(mid.y)); }
          if (delT) { delT.setAttribute('x',  String(mid.x)); delT.setAttribute('y',  String(mid.y + 4)); }
        }
      }
    });

    // Mouseup inside canvas — complete edge reconnect OR new-wire connection OR cancel
    $wrap.on('mouseup', function (e) {
      if (_panState && _panState.moved) $wrap.data('pan-was-drag', true);

      // ── Edge bend commit ──────────────────────────────────────
      if (_edgeBending) {
        if (_edgeBending.moved) {
          const savedEdge = _edgeBending.edge;
          const newOx = _edgeBending.currentOx;
          const newOy = _edgeBending.currentOy;
          _edgeBending.hitPath.style.cursor = 'grab';
          _edgeBending = null;
          // Write offset into edge.data so it is serialised on save
          savedEdge.data = Object.assign({}, savedEdge.data || {}, { offset: { x: newOx, y: newOy } });
          WorkflowStore.updateEdge(savedEdge.id, { data: savedEdge.data });
          WorkflowStore.markDirty();
          $(document).trigger('workflow-dirty');
        } else {
          // No movement — click: select the edge
          const edgeId = _edgeBending.edge.id;
          _edgeBending = null;
          WorkflowStore.selectEdge(edgeId);
          _refreshEdgeSelection();
        }
        return;
      }

      // ── New-wire connection completion ─────────────────────────
      if (connectingFrom) {
        // Check if released on (or very near) a target handle on a different node
        const $tgt = $(e.target).closest('.node-handle.target');
        if ($tgt.length) {
          const targetNodeId = $tgt.data('node-id');
          if (targetNodeId && targetNodeId !== connectingFrom.nodeId) {
            const newEdge = WorkflowStore.addEdge(
              connectingFrom.nodeId, connectingFrom.handleId, targetNodeId, 'default'
            );
            if (newEdge) {
              _renderEdge(newEdge);
              _updateMinimap();
              $(document).trigger('workflow-dirty');
            }
          }
        }
        $nodeLayer.find('.connect-hover').removeClass('connect-hover');
        connectingFrom = null;
        _clearEdgePreview();
      }
    });

    // Keyboard
    $(document).on('keydown', function (e) {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const focus = document.activeElement;
        if (focus && (focus.tagName === 'INPUT' || focus.tagName === 'TEXTAREA')) return;
        if (WorkflowStore.isReadOnlyState()) return;
        _deleteSelectedNode();
        _deleteSelectedEdge();
      }
    });

    // Node drag — document-level handlers for zoom-aware dragging
    $(document).on('mousemove.nodedrag', function (e) {
      if (!_nodeDragging) return;
      const dx = e.pageX - _nodeDragging.startX;
      const dy = e.pageY - _nodeDragging.startY;
      if (!_nodeDragging.moved) {
        if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
        _nodeDragging.moved = true;
      }
      const zoom = WorkflowStore.getZoom();
      const x = _nodeDragging.origX + dx / zoom;
      const y = _nodeDragging.origY + dy / zoom;
      WorkflowStore.updateNode(_nodeDragging.nodeId, { position: { x, y }, positionAbsolute: { x, y } });
      _nodeDragging.$el.css({ left: x + 'px', top: y + 'px' });
      _redrawEdgesForNode(_nodeDragging.nodeId);
      _updateMinimap();
    }).on('mouseup.nodedrag', function () {
      if (!_nodeDragging) return;
      if (_nodeDragging.moved) {
        _nodeDragging.$el.data('node-dragged', true);
        $(document).trigger('workflow-dirty');
      }
      _nodeDragging = null;
    });

    // Edge bend cleanup — fires when mouse released outside canvas wrap
    // (no-op if $wrap.on('mouseup') already committed the bend)
    $(document).on('mouseup.edgebend', function () {
      if (!_edgeBending) return;
      if (_edgeBending.moved) {
        // Commit whatever offset was accumulated so far
        const savedEdge = _edgeBending.edge;
        const newOx = _edgeBending.currentOx;
        const newOy = _edgeBending.currentOy;
        _edgeBending.hitPath.style.cursor = 'grab';
        _edgeBending = null;
        savedEdge.data = Object.assign({}, savedEdge.data || {}, { offset: { x: newOx, y: newOy } });
        WorkflowStore.updateEdge(savedEdge.id, { data: savedEdge.data });
        WorkflowStore.markDirty();
        $(document).trigger('workflow-dirty');
      } else {
        const edgeId = _edgeBending.edge.id;
        _edgeBending = null;
        WorkflowStore.selectEdge(edgeId);
        _refreshEdgeSelection();
      }
    });

    // Zoom on wheel — centered on cursor position
    $wrap.on('wheel', function (e) {
      e.preventDefault();
      const oldZoom = WorkflowStore.getZoom();
      const step    = e.originalEvent.deltaY > 0 ? -0.08 : 0.08;
      const newZoom = Math.max(0.15, Math.min(2.5, oldZoom + step));

      // Keep the canvas point under the cursor fixed while zooming
      const wrapOff = $wrap.offset();
      const mx = e.pageX - wrapOff.left;   // mouse x relative to canvas wrapper
      const my = e.pageY - wrapOff.top;
      const pan = WorkflowStore.getPan();
      const ratio = newZoom / oldZoom;
      WorkflowStore.setPan(mx - (mx - pan.x) * ratio, my - (my - pan.y) * ratio);
      WorkflowStore.setZoom(newZoom);
      _applyTransform();
      _updateZoomLabel();
    });
  }

  function _bindDroppable() {
    $wrap.droppable({
      accept: '.palette-item',
      tolerance: 'pointer',
      over() {
        $wrap.addClass('dragging-over');
      },
      out() {
        $wrap.removeClass('dragging-over');
      },
      drop(event, ui) {
        $wrap.removeClass('dragging-over');
        const type = ui.draggable.attr('data-node-type');
        if (!type) return;
        if (WorkflowStore.isReadOnlyState()) { _toast('Enable editing to add nodes.', 'warning'); return; }

        if (!WorkflowStore.getCurrentAgent()) {
          WorkflowStore.initEmptyAgentWorkflow();
          WorkflowStore.registerAgent(WorkflowStore.getCurrentAgent());
          WorkflowStore.setRootId(WorkflowStore.getCurrentId());
          $(document).trigger('agent-auto-created');
        }

        const rootOff = $root.offset();
        const zoom    = WorkflowStore.getZoom();
        const x = (event.pageX - rootOff.left) / zoom;
        const y = (event.pageY - rootOff.top)  / zoom;

        const node = WorkflowStore.addNode(type, x, y);
        _renderNode(node);
        _updateMinimap();
        WorkflowStore.selectNode(node.id);
        _refreshNodeSelection();
        $(document).trigger('node-selected', [node.id]);
        $(document).trigger('workflow-dirty');
      },
    });
  }

  // ── Helpers ──────────────────────────────────────────────────

  function _deleteSelectedNode() {
    const sel = WorkflowStore.getSelectedNode();
    if (!sel || WorkflowStore.isReadOnlyState()) return;

    const connectedEdges = (WorkflowStore.getCurrentAgent().edges || []).filter(
      e => e.source === sel.id || e.target === sel.id
    );
    if (connectedEdges.length > 0) {
      const msg = `Delete "${sel.name || sel.id}" and remove its ${connectedEdges.length} connected edge(s)?`;
      if (!window.confirm(msg)) return;
    }

    WorkflowStore.deleteNode(sel.id);
    $(`#node-${sel.id}`).remove();
    _clearSvgEdges();
    (WorkflowStore.getCurrentAgent().edges || []).forEach(_renderEdge);
    _updateMinimap();
    $(document).trigger('node-deselected');
    $(document).trigger('workflow-dirty');
  }

  function _deleteSelectedEdge() {
    const sel = WorkflowStore.getSelectedEdge();
    if (!sel) return;
    WorkflowStore.deleteEdge(sel.id);
    $svg.find(`[data-edge-id="${sel.id}"]`).remove();
    $(document).trigger('workflow-dirty');
  }

  function _applyTransform() {
    const { x, y } = WorkflowStore.getPan();
    const z = WorkflowStore.getZoom();
    $root.css('transform', `translate(${x}px,${y}px) scale(${z})`);
    // Scroll the dot-grid background so it moves with the canvas
    const gs  = 24 * z;
    const bgX = ((x % gs) + gs) % gs;
    const bgY = ((y % gs) + gs) % gs;
    $wrap.css({ 'background-size': `${gs}px ${gs}px`, 'background-position': `${bgX}px ${bgY}px` });
    _updateMinimap();
  }

  function _updateZoomLabel() {
    $('#zoom-level').text(Math.round(WorkflowStore.getZoom() * 100) + '%');
  }

  // ── Minimap ──────────────────────────────────────────────────

  function _updateMinimap() {
    const canvas = document.getElementById('minimap-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W   = canvas.width  = canvas.offsetWidth;
    const H   = canvas.height = canvas.offsetHeight;
    ctx.clearRect(0, 0, W, H);

    const agent = WorkflowStore.getCurrentAgent();
    if (!agent || !agent.nodes.length) return;

    // Node bounding box
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    agent.nodes.forEach(n => {
      minX = Math.min(minX, n.position.x);
      minY = Math.min(minY, n.position.y);
      maxX = Math.max(maxX, n.position.x + 200);
      maxY = Math.max(maxY, n.position.y + 80);
    });

    // Scene: padded bounding box with a minimum canvas size so a single
    // node doesn't fill the entire minimap
    const pad   = 150;
    const sX    = Math.min(minX - pad, 0);
    const sY    = Math.min(minY - pad, 0);
    const sW    = Math.max(maxX + pad - sX, 900);
    const sH    = Math.max(maxY + pad - sY, 650);
    const sc    = Math.min(W / sW, H / sH) * 0.92;
    const ox    = (W - sW * sc) / 2 - sX * sc;
    const oy    = (H - sH * sc) / 2 - sY * sc;

    const tx = cx => cx * sc + ox;
    const ty = cy => cy * sc + oy;

    // Edges (center-to-center lines)
    ctx.strokeStyle = '#585b70';
    ctx.lineWidth = 1;
    agent.edges.forEach(e => {
      const sn = agent.nodes.find(n => n.id === e.source);
      const tn = agent.nodes.find(n => n.id === e.target);
      if (!sn || !tn) return;
      ctx.beginPath();
      ctx.moveTo(tx(sn.position.x + 100), ty(sn.position.y + 30));
      ctx.lineTo(tx(tn.position.x + 100), ty(tn.position.y + 30));
      ctx.stroke();
    });

    // Nodes
    agent.nodes.forEach(n => {
      const def = WorkflowStore.getNodeTypeDef(n.type) || {};
      ctx.fillStyle = def.color || '#6b7280';
      ctx.beginPath();
      ctx.roundRect(tx(n.position.x), ty(n.position.y), 200 * sc, 60 * sc, 2);
      ctx.fill();
    });

    // Viewport indicator — blue rectangle showing the currently visible area
    const zoom = WorkflowStore.getZoom();
    const pan  = WorkflowStore.getPan();
    const vpX  = -pan.x / zoom;
    const vpY  = -pan.y / zoom;
    const vpW  = $wrap.width()  / zoom;
    const vpH  = $wrap.height() / zoom;
    ctx.strokeStyle = 'rgba(137,180,250,0.75)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tx(vpX), ty(vpY), vpW * sc, vpH * sc);
  }

  // ── Zoom controls ────────────────────────────────────────────

  function zoomIn()  { WorkflowStore.setZoom(WorkflowStore.getZoom() + 0.15); _applyTransform(); _updateZoomLabel(); }
  function zoomOut() { WorkflowStore.setZoom(WorkflowStore.getZoom() - 0.15); _applyTransform(); _updateZoomLabel(); }
  function zoomFit() {
    WorkflowStore.setZoom(1); WorkflowStore.setPan(40, 40);
    _applyTransform(); _updateZoomLabel();
  }

  function _esc(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  function _toast(msg, type) {
    $(document).trigger('show-toast', [msg, type]);
  }

  function deselect() {
    WorkflowStore.clearSelection();
    _refreshNodeSelection();
    _refreshEdgeSelection();
    $(document).trigger('node-deselected');
  }

  function removeEdge(edgeId) {
    $svg[0].querySelectorAll(`[data-edge-id="${edgeId}"]`).forEach(el => el.remove());
    _updateMinimap();
  }

  return { init, render, refreshNode, renderEdge: _renderEdge, removeEdge, zoomIn, zoomOut, zoomFit, deselect };
})();
