(function () {
  "use strict";

  window.CorexScreens = window.CorexScreens || {};

  function render(context) {
    context.clear(context.workspace);
    context.workspace.appendChild(context.make("div", "empty-state", "Nenhum lançamento"));
  }

  window.CorexScreens.entries = Object.freeze({ render });
})();
