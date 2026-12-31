export function createProjectHistory(limit) {
  const past = [];
  const future = [];

  return {
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    record(project) {
      past.push(project);
      if (past.length > limit) past.shift();
      future.length = 0;
    },
    undo(project) {
      if (!past.length) return undefined;
      future.push(project);
      return past.pop();
    },
    redo(project) {
      if (!future.length) return undefined;
      past.push(project);
      return future.pop();
    },
    clear() {
      past.length = 0;
      future.length = 0;
    }
  };
}
