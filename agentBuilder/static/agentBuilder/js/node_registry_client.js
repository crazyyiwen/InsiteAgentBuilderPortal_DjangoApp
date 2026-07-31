/* node_registry_client.js — loads node types and builds the palette */

const NodeRegistryClient = (() => {
  function iconStyle(def) {
    return `background:${def.color || '#6b7280'};`;
  }

  return {
    load() {
      return WorkflowAPI.getNodeTypes().then(resp => {
        const types = resp.nodeTypes || [];
        WorkflowStore.setNodeRegistry(types);
        return types;
      });
    },

    buildPalette(container, filterText) {
      const types  = WorkflowStore.getNodeRegistry();
      const query  = (filterText || '').toLowerCase();
      const $list  = $(container).empty();

      types.forEach(def => {
        if (query && !def.label.toLowerCase().includes(query) &&
                     !def.type.toLowerCase().includes(query)) return;

        const $item = $(`
          <div class="palette-item"
               data-node-type="${def.type}"
               title="${def.description || def.label}">
            <div class="palette-icon" style="${iconStyle(def)}">
              <i class="${def.icon || 'bi-circle'}"></i>
            </div>
            <span class="palette-label">${def.label}</span>
          </div>
        `);

        $item.draggable({
          helper: 'clone',
          appendTo: 'body',
          revert: 'invalid',
          zIndex: 9999,
          opacity: 0.88,
          cursor: 'grabbing',
          cursorAt: { top: 18, left: 18 },
        });

        $list.append($item);
      });
    },
  };
})();
