/* variable_picker.js — variable reference picker for text/textarea inputs */

const VariablePicker = (() => {

  // ── Built-in variable catalog ────────────────────────────────────────────

  const _BUILTINS = [
    { token: '{{messages}}',             label: 'messages',              group: 'Messages'},
    { token: '{{system.userQuery}}',     label: 'system.userQuery',      group: 'System' },
    { token: '{{system.userId}}',        label: 'system.userId',         group: 'System' },
    { token: '{{system.sessionId}}',     label: 'system.sessionId',      group: 'System' },
    { token: '{{system.timestamp}}',     label: 'system.timestamp',      group: 'System' },
    { token: '{{system.locale}}',        label: 'system.locale',         group: 'System' },
    { token: '{{system.environment}}',   label: 'system.environment',    group: 'System' },
    { token: '{{thread.id}}',            label: 'thread.id',             group: 'Thread' },
    { token: '{{thread.history}}',       label: 'thread.history',        group: 'Thread' },
    { token: '{{thread.turnCount}}',     label: 'thread.turnCount',      group: 'Thread' },
    { token: '{{runtime.nodeId}}',       label: 'runtime.nodeId',        group: 'Runtime'},
    { token: '{{runtime.iteration}}',    label: 'runtime.iteration',     group: 'Runtime'},
    { token: '{{runtime.error}}',        label: 'runtime.error',         group: 'Runtime'},
  ];

  // ── Options builders ─────────────────────────────────────────────────────

  // Expand all named output fields for a single node into opts[].
  // Reads config.outputStructure (key_value_list → item.key)
  // and config.outputSchema (schema_builder → item.name).
  // Always appends the bare {{nodes.NAME.output}} entry last so users can
  // reference the whole output object when no specific field is needed.
  function _expandNodeOutputs(n, opts, labelSuffix) {
    const name  = n.name || n.id;
    const group = `Node: ${name}`;
    const seen  = new Set();

    const _add = field => {
      if (!field || seen.has(field)) return;
      seen.add(field);
      opts.push({
        token: `{{nodes.${name}.output.${field}}}`,
        label: `nodes.${name}.output.${field}`,
        group,
      });
    };

    // key_value_list items: { key, type, value }
    if (n.config && Array.isArray(n.config.outputStructure)) {
      n.config.outputStructure.forEach(item => _add(item.key));
    }

    // schema_builder items: { name, type, required, description }
    if (n.config && Array.isArray(n.config.outputSchema)) {
      n.config.outputSchema.forEach(item => _add(item.name));
    }

    // Top-level reference (whole output object)
    opts.push({
      token: `{{nodes.${name}.output}}`,
      label: `nodes.${name}.output${labelSuffix || ''}`,
      group,
    });
  }

  // Standard source options: built-ins + custom system params + workflow vars + all other nodes' outputs
  function _buildOptions(node) {
    const opts  = [
      ..._BUILTINS,
      ...(window.SystemParams ? SystemParams.getCustomTokens() : []),
    ];
    const agent = WorkflowStore.getCurrentAgent();

    if (agent && agent.variables) {
      Object.keys(agent.variables).forEach(k => {
        opts.push({ token: `{{flow.${k}}}`, label: `flow.${k}`, group: 'Flow' });
      });
    }

    if (agent && agent.nodes) {
      agent.nodes
        .filter(n => n.id !== (node && node.id))
        .forEach(n => _expandNodeOutputs(n, opts));
    }

    return opts;
  }

  // Extended source options: built-ins + custom system params + workflow vars + this node's own type outputs + all nodes
  function _buildSourceOptions(node) {
    const opts  = [
      ..._BUILTINS,
      ...(window.SystemParams ? SystemParams.getCustomTokens() : []),
    ];
    const agent = WorkflowStore.getCurrentAgent();

    if (agent && agent.variables) {
      Object.keys(agent.variables).forEach(k => {
        opts.push({ token: `{{flow.${k}}}`, label: `flow.${k}`, group: 'Flow' });
      });
    }

    // Current node — registry-level type schema first, then instance outputStructure
    if (node) {
      const nodeName  = node.name || node.id;
      const groupName = `Node: ${nodeName} (this node)`;
      const seen      = new Set();
      const _addSelf  = k => {
        if (!k || seen.has(k)) return;
        seen.add(k);
        opts.push({
          token: `{{nodes.${nodeName}.output.${k}}}`,
          label: `nodes.${nodeName}.output.${k}`,
          group: groupName,
        });
      };

      const def = WorkflowStore.getNodeTypeDef(node.type);
      if (def && def.outputSchema && def.outputSchema.properties) {
        Object.keys(def.outputSchema.properties).forEach(_addSelf);
      }
      if (node.config && Array.isArray(node.config.outputStructure)) {
        node.config.outputStructure.forEach(item => _addSelf(item.key));
      }
      if (node.config && Array.isArray(node.config.outputSchema)) {
        node.config.outputSchema.forEach(item => _addSelf(item.name));
      }
      opts.push({
        token: `{{nodes.${nodeName}.output}}`,
        label: `nodes.${nodeName}.output (this node)`,
        group: groupName,
      });
    }

    // All other nodes
    if (agent && agent.nodes) {
      agent.nodes
        .filter(n => n.id !== (node && node.id))
        .forEach(n => _expandNodeOutputs(n, opts));
    }

    return opts;
  }

  // Writable dot-path destinations for Variable Update target fields (no {{}} wrappers)
  function _buildTargetOptions(node) {
    const opts = [];
    // Built-in messages array — accumulates {role, content} entries across nodes
    opts.push({ token: 'messages', label: 'messages', group: 'Messages' });
    const agent = WorkflowStore.getCurrentAgent();
    if (agent && agent.variables) {
      Object.keys(agent.variables).forEach(k => {
        opts.push({ token: `flow.${k}`, label: `flow.${k}`, group: 'Flow' });
      });
    }
    [
      { token: 'thread.context', label: 'thread.context', group: 'Thread'  },
      { token: 'runtime.error',  label: 'runtime.error',  group: 'Runtime' },
    ].forEach(o => opts.push(o));
    return opts;
  }

  // ── Shared UI helpers ────────────────────────────────────────────────────

  function _buildMenu() {
    const $menu = $(`
      <div class="df-var-menu">
        <input type="search" class="df-var-search prop-input" placeholder="Search…" style="margin-bottom:4px">
        <div class="df-var-list"></div>
      </div>
    `).hide();
    $('body').append($menu);
    return $menu;
  }

  function _renderList($menu, opts, filter, onSelect) {
    const $list = $menu.find('.df-var-list').empty();
    const q = (filter || '').toLowerCase();
    let lastGroup = null;
    opts
      .filter(o => !q || o.label.toLowerCase().includes(q) || o.token.toLowerCase().includes(q))
      .forEach(o => {
        if (o.group !== lastGroup) {
          $list.append(`<div class="df-var-group">${_esc(o.group)}</div>`);
          lastGroup = o.group;
        }
        $list.append(
          $(`<div class="df-var-item" title="${_esc(o.token)}">${_esc(o.token)}</div>`)
            .on('mousedown', e => {
              e.preventDefault();
              onSelect(o.token);
              $menu.hide();
            })
        );
      });
    if (!$list.children().length) {
      $list.append('<div class="df-var-empty">No matches</div>');
    }
  }

  function _positionMenu($menu, $anchor) {
    const rect  = $anchor[0].getBoundingClientRect();
    const menuW = Math.max(240, $anchor.outerWidth());
    // Use actual rendered height if visible, otherwise fall back to estimate
    const menuH = ($menu.is(':visible') ? $menu.outerHeight() : 0) || 260;
    const winW  = window.innerWidth;
    const winH  = window.innerHeight;

    // Default: open below anchor
    let top  = rect.bottom + 2;
    let left = rect.left;

    // Flip up if the menu would overflow the viewport bottom
    if (top + menuH > winH - 8) {
      const above = rect.top - menuH - 2;
      top = above >= 0 ? above : Math.max(4, winH - menuH - 4);
    }

    // Shift left if the menu would overflow the viewport right
    if (left + menuW > winW - 8) {
      left = Math.max(4, winW - menuW - 8);
    }

    $menu.css({ top, left, width: menuW });
  }

  // Wrap the input in a df-var-wrap div with the button. Transfers inline flex
  // sizing from the input to the wrapper so parent flex containers are not broken.
  function _wrapInput($input, $btn) {
    if ($input.parent().hasClass('df-var-wrap')) {
      $input.parent().append($btn);
      return;
    }
    const $wrap = $('<div class="df-var-wrap"></div>');
    const style = $input[0] && $input[0].style;
    if (style) {
      if (style.flex)     { $wrap.css('flex',      style.flex);     $input.css('flex',      ''); }
      if (style.minWidth) { $wrap.css('min-width', style.minWidth); $input.css('min-width', ''); }
    }
    $input.after($wrap);
    $wrap.append($input.detach()).append($btn);
  }

  // ── Core attach implementations ──────────────────────────────────────────

  // Source attach: {{ triggers dropdown, button inserts at cursor.
  // opts may be an array (static) or a zero-arg factory () => array (evaluated lazily on each open).
  function _attachSource($input, opts) {
    const $btn  = $(`<button type="button" class="df-var-btn" title="Insert variable"><i class="bi-braces"></i></button>`);
    const $menu = _buildMenu();
    let triggerPos = -1;
    // Resolve opts at open time so factory functions pick up any changes made after attach.
    const _opts = () => typeof opts === 'function' ? opts() : opts;

    _wrapInput($input, $btn);

    const _insert = (token) => {
      if (triggerPos >= 0) {
        const el  = $input[0];
        const cur = $input.val();
        const end = el.selectionStart != null ? el.selectionStart : cur.length;
        $input.val(cur.slice(0, triggerPos) + token + cur.slice(end));
        const pos = triggerPos + token.length;
        if (el.setSelectionRange) { el.focus(); el.setSelectionRange(pos, pos); }
        $input.trigger('input');
        triggerPos = -1;
      } else {
        _insertToken($input, token);
      }
    };

    $btn.on('click', e => {
      e.stopPropagation();
      _renderList($menu, _opts(), '', _insert);
      $menu.find('.df-var-search').val('');
      $menu.show();
      _positionMenu($menu, $btn);
    });

    // {{ typing trigger — also filters as user types after {{
    $input.on('input.vpTrigger', function () {
      const el  = this;
      const pos = el.selectionStart;
      const val = $(this).val();
      if (pos >= 2 && val.substring(pos - 2, pos) === '{{') {
        triggerPos = pos - 2;
        _renderList($menu, _opts(), '', _insert);
        $menu.find('.df-var-search').val('');
        $menu.show();
        _positionMenu($menu, $input);
      } else if (triggerPos >= 0 && $menu.is(':visible')) {
        if (pos <= triggerPos) {
          // Backspaced past the {{ — close
          $menu.hide();
          triggerPos = -1;
        } else {
          const typed = val.substring(triggerPos + 2, pos);
          _renderList($menu, _opts(), typed, _insert);
          $menu.find('.df-var-search').val(typed);
        }
      } else {
        triggerPos = -1;
      }
    });

    $input.on('keydown.vpEsc', e => {
      if (e.key === 'Escape') { $menu.hide(); triggerPos = -1; }
    });

    $menu.find('.df-var-search').on('input', function () {
      _renderList($menu, _opts(), $(this).val(), _insert);
    });

    $(document).on('click.vp', e => {
      if (!$(e.target).closest($menu).length && !$(e.target).closest($btn).length) {
        $menu.hide();
      }
    });
  }

  // Target attach: button-only, replaces the full field value with the selected dot-path
  function _attachTarget($input, opts) {
    const $btn  = $(`<button type="button" class="df-var-btn df-var-btn-target" title="Select target variable"><i class="bi-box-arrow-in-down-right"></i></button>`);
    const $menu = _buildMenu();

    _wrapInput($input, $btn);

    const _pick = (token) => {
      $input.val(token).trigger('input');
    };

    $btn.on('click', e => {
      e.stopPropagation();
      _renderList($menu, opts, '', _pick);
      $menu.find('.df-var-search').val('');
      $menu.show();
      _positionMenu($menu, $btn);
    });

    $menu.find('.df-var-search').on('input', function () {
      _renderList($menu, opts, $(this).val(), _pick);
    });

    $(document).on('click.vp', e => {
      if (!$(e.target).closest($menu).length && !$(e.target).closest($btn).length) {
        $menu.hide();
      }
    });
  }

  // ── Public API ───────────────────────────────────────────────────────────

  // Standard: built-ins + workflow vars + other nodes. Adds {{ trigger.
  function attach($input, node) {
    _attachSource($input, () => _buildOptions(node));
  }

  // Source: like attach() but also includes this node's own type-level outputs.
  // Use for Variable Updates value fields. Options are rebuilt lazily on each open
  // so Output Structure fields added after the panel renders are always visible.
  function attachSource($input, node) {
    _attachSource($input, () => _buildSourceOptions(node));
  }

  // Target: writable dot-path destinations (no {{}} wrappers). Button-only, no {{ trigger.
  // Use for Variable Updates path fields.
  function attachTarget($input, node) {
    _attachTarget($input, _buildTargetOptions(node));
  }

  // EasyMDE / CodeMirror attach: polls cm.getValue() every 100 ms instead of
  // relying on CodeMirror or DOM events. Event propagation inside EasyMDE is
  // unreliable across versions; polling is guaranteed to detect any keystroke.
  // The interval self-destructs when the editor wrapper leaves the DOM.
  function attachMde(mde, node) {
    const cm = mde.codemirror;
    if (!cm || typeof cm.getCursor !== 'function') return;

    const $menu   = _buildMenu();
    const _opts   = () => _buildOptions(node);
    let triggerPos = null;

    const _insert = token => {
      if (triggerPos) {
        cm.replaceRange(token, triggerPos, cm.getCursor());
      } else {
        cm.replaceRange(token, cm.getCursor());
      }
      triggerPos = null;
      $menu.hide();
      cm.focus();
    };

    const _reposition = () => {
      const rect  = cm.getWrapperElement().getBoundingClientRect();
      const menuW = 240;
      const menuH = 260;
      const winW  = window.innerWidth;
      const winH  = window.innerHeight;
      let top  = rect.bottom + 4;
      let left = rect.left;
      if (top + menuH > winH - 8) {
        const above = rect.top - menuH - 4;
        top = above >= 0 ? above : Math.max(4, winH - menuH - 4);
      }
      if (left + menuW > winW - 8) left = Math.max(4, winW - menuW - 8);
      $menu.css({ top, left, width: menuW });
    };

    const _check = () => {
      try {
        const cursor = cm.getCursor();
        const line   = cm.getLine(cursor.line) || '';
        const ch     = cursor.ch;

        if (ch >= 2 && line.substring(ch - 2, ch) === '{{') {
          triggerPos = { line: cursor.line, ch: ch - 2 };
          _renderList($menu, _opts(), '', _insert);
          $menu.find('.df-var-search').val('');
          _reposition();
          $menu.show();
        } else if (triggerPos && $menu.is(':visible')) {
          if (cursor.line !== triggerPos.line || ch <= triggerPos.ch) {
            $menu.hide();
            triggerPos = null;
          } else {
            const typed = cm.getRange(
              { line: triggerPos.line, ch: triggerPos.ch + 2 },
              cursor
            );
            _renderList($menu, _opts(), typed, _insert);
            $menu.find('.df-var-search').val(typed);
          }
        } else if ($menu.is(':visible')) {
          $menu.hide();
          triggerPos = null;
        }
      } catch (_) {}
    };

    // Poll every 100 ms for value changes. When the value changes, run _check()
    // so {{ detection is independent of CodeMirror's internal event system.
    let _lastVal  = cm.getValue();
    const _wrapper = cm.getWrapperElement();
    const _pollId  = setInterval(() => {
      if (!document.body.contains(_wrapper)) { clearInterval(_pollId); return; }
      try {
        const val = cm.getValue();
        if (val !== _lastVal) { _lastVal = val; _check(); }
      } catch (_) { clearInterval(_pollId); }
    }, 100);

    // Escape key: dismiss the menu
    $(cm.getInputField()).on('keydown.mdevp', e => {
      if (e.key === 'Escape') { $menu.hide(); triggerPos = null; }
    });

    $menu.find('.df-var-search').on('input', function () {
      _renderList($menu, _opts(), $(this).val(), _insert);
    });

    $(document).on('click.vp', e => {
      if (!$(e.target).closest($menu).length) {
        $menu.hide();
        triggerPos = null;
      }
    });
  }

  // ── Internals ────────────────────────────────────────────────────────────

  function _insertToken($input, token) {
    const el  = $input[0];
    const cur = $input.val();
    const s   = el.selectionStart != null ? el.selectionStart : cur.length;
    const e   = el.selectionEnd   != null ? el.selectionEnd   : cur.length;
    $input.val(cur.slice(0, s) + token + cur.slice(e));
    const pos = s + token.length;
    if (el.setSelectionRange) { el.focus(); el.setSelectionRange(pos, pos); }
    $input.trigger('input');
  }

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  return { attach, attachSource, attachTarget, attachMde };
})();
