(() => {
  function readGroups(entry) {
    if (Array.isArray(entry?.sessionGroups)) {
      return entry.sessionGroups.map(group => ({
        adventureId: typeof group?.adventureId === "string" ? group.adventureId : "",
        dates: Array.isArray(group?.dates) ? group.dates.filter(date => typeof date === "string") : []
      }));
    }

    const groups = new Map();
    for (const value of Array.isArray(entry?.sessionDates) ? entry.sessionDates : []) {
      const date = typeof value === "string" ? value : value?.date;
      if (typeof date !== "string" || !date) continue;
      const adventureId = typeof value?.adventureId === "string" ? value.adventureId : "";
      if (!groups.has(adventureId)) groups.set(adventureId, { adventureId, dates: [] });
      groups.get(adventureId).dates.push(date);
    }
    return [...groups.values()];
  }

  window.LetherelCalendarSessions = { readGroups };
})();
