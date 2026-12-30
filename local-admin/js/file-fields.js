(() => {
  function decorate(root) {
    for (const field of root.querySelectorAll("[data-project-file]")) {
      if (field.querySelector(".project-file-actions")) continue;
      const input = field.querySelector("input");
      const actions = document.createElement("div");
      actions.className = "project-file-actions";
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "admin-button secondary";
      const kind = field.dataset.projectFile;
      choose.textContent = { image: "Scegli immagine", audio: "Scegli audio" }[kind] || "Scegli file locale";
      const clear = document.createElement("button");
      clear.type = "button";
      clear.className = "admin-button secondary";
      clear.textContent = "Rimuovi selezione";
      const status = document.createElement("small");
      status.className = "project-file-status";
      status.setAttribute("role", "status");

      function setValue(value) {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        status.textContent = "";
      }

      choose.addEventListener("click", async () => {
        status.textContent = "";
        try {
          setValue(await LocalRepository.pickFile(kind, field.dataset.projectFolder));
        } catch (error) {
          if (error.name !== "AbortError") status.textContent = error.message;
        }
      });
      clear.addEventListener("click", () => setValue(""));
      actions.append(choose, clear);
      field.append(actions, status);
    }
  }

  window.ProjectFileFields = { decorate };
  document.addEventListener("DOMContentLoaded", () => decorate(document));
  document.addEventListener("reset", event => {
    for (const status of event.target.querySelectorAll(".project-file-status")) status.textContent = "";
  });
})();
