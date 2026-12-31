export function connectWorkspace() {
  const get = id => document.getElementById(id);
  const workspace = get("editor-workspace");
  const inspector = get("inspector");
  const toggle = get("toggle-inspector");
  const narrow = matchMedia("(max-width: 860px)");
  const tabs = [...inspector.querySelectorAll('[role="tab"]')];
  let activeTab = tabs[0];
  let opener;

  function showPanel(name, { open = false, focus = false } = {}) {
    const previous = activeTab;
    activeTab = get(`tab-${name}`);
    const focusPreviousPanel = previous !== activeTab && get(previous.getAttribute("aria-controls")).contains(document.activeElement);
    for (const tab of tabs) {
      const selected = tab === activeTab;
      tab.tabIndex = selected ? 0 : -1;
      tab.setAttribute("aria-selected", selected);
      get(tab.getAttribute("aria-controls")).hidden = !selected;
    }
    if (open && narrow.matches && !workspace.hasAttribute("data-drawer-open")) {
      opener = document.activeElement;
      workspace.setAttribute("data-drawer-open", "");
      toggle.setAttribute("aria-expanded", "true");
    }
    if (focus || focusPreviousPanel) activeTab.focus();
  }

  function closePanel(restoreFocus = true) {
    if (!workspace.hasAttribute("data-drawer-open")) return;
    workspace.removeAttribute("data-drawer-open");
    toggle.setAttribute("aria-expanded", "false");
    if (restoreFocus) (opener?.isConnected ? opener : toggle).focus();
    opener = null;
  }

  for (const tab of tabs) {
    tab.addEventListener("click", () => showPanel(tab.id.slice(4)));
    tab.addEventListener("keydown", event => {
      const index = tabs.indexOf(tab);
      const steps = { ArrowLeft: -1, ArrowRight: 1, Home: -index, End: tabs.length - 1 - index };
      if (!Object.hasOwn(steps, event.key)) return;
      event.preventDefault();
      const next = tabs[(index + steps[event.key] + tabs.length) % tabs.length];
      showPanel(next.id.slice(4), { focus: true });
    });
  }

  toggle.addEventListener("click", () => {
    if (workspace.hasAttribute("data-drawer-open")) closePanel();
    else showPanel(activeTab.id.slice(4), { open: true, focus: true });
  });
  get("close-inspector").addEventListener("click", () => closePanel());
  get("inspector-scrim").addEventListener("click", () => closePanel());
  narrow.addEventListener("change", () => {
    if (!narrow.matches) closePanel(false);
    else if (inspector.contains(document.activeElement)) toggle.focus();
  });
  get("map-info").addEventListener("click", () => {
    showPanel("layers", { open: true, focus: true });
    get("map-settings").open = true;
  });
  get("layer-shortcut").addEventListener("click", () => showPanel("layers", { open: true, focus: true }));
  get("asset-shortcut").addEventListener("click", () => showPanel("assets", { open: true, focus: true }));
  get("asset-properties").addEventListener("click", () => showPanel("properties", { open: true, focus: true }));

  const menu = get("export-menu");
  const summary = menu.querySelector("summary");
  const closeMenu = () => {
    menu.open = false;
    summary.focus();
  };
  for (const id of ["export-png", "send-printer"]) get(id).addEventListener("click", () => {
    if (menu.open) closeMenu();
  });
  document.addEventListener("click", event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (menu.open) closeMenu();
    else if (workspace.hasAttribute("data-drawer-open")) closePanel();
    else return;
    event.preventDefault();
  });

  return { showPanel, closePanel };
}
