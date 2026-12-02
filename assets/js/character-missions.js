(() => {
  const { showsMissionCharacters } = window.LetherelContent;

  function collect(adventures) {
    const missions = new Map();
    const entries = Array.isArray(adventures?.adventures) ? [...adventures.adventures] : [];
    entries.sort((left, right) =>
      (left?.createdOrder ?? Number.MAX_SAFE_INTEGER) - (right?.createdOrder ?? Number.MAX_SAFE_INTEGER)
    );
    for (const mission of entries) {
      const { id, title } = mission || {};
      if (typeof id === "string" && id && typeof title === "string" && title.trim() && !missions.has(id)) {
        const npcOrder = Array.isArray(mission.npcOrder) ? mission.npcOrder : [];
        missions.set(id, { id, title, npcOrder, showInMissionCharacters: showsMissionCharacters(mission) });
      }
    }
    return [...missions.values()];
  }

  function assignmentIds(card) {
    return Array.isArray(card?.missionIds)
      ? [...new Set(card.missionIds.filter(id => typeof id === "string" && id.trim()))]
      : [];
  }

  function sortCharacters(cards, npcOrder) {
    const positions = new Map(npcOrder.map((name, index) => [name, index]));
    return [...cards].sort((left, right) =>
      (positions.get(left.nome) ?? npcOrder.length) - (positions.get(right.nome) ?? npcOrder.length)
    );
  }

  const anchorFor = id => `missione-${id}`;
  window.LetherelCharacterMissions = { collect, assignmentIds, anchorFor, sortCharacters };
})();
