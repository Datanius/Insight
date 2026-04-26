import { formatSourceRef, isSecretLike } from "./utils.js";

export function serviceMap(config) {
  return new Map((config?.services ?? []).map((item) => [item.id, item]));
}

export function filteredEndpoints(state, config) {
  const query = (state.view === "surface" ? state.surfaceSearch : state.search).trim().toLowerCase();
  const surfaceFilter = state.view === "surface" ? state.surfaceFilter : "all";
  return (config?.endpoints ?? []).filter((item) => {
    const haystack = [item.method, item.path, item.service, item.auth, (item.consumers ?? []).join(" "), item.summary]
      .join(" ")
      .toLowerCase();
    const matchesQuery = haystack.includes(query);
    const matchesFilter = surfaceFilter === "all"
      || item.auth === surfaceFilter
      || (surfaceFilter === "public" && item.auth === "public");
    return matchesQuery && matchesFilter;
  });
}

export function filteredEnvironment(state, config) {
  const query = state.environmentSearch.trim().toLowerCase();
  return (config?.environment ?? []).filter((item) => {
    const haystack = [item.name, item.usedBy.join(" "), item.required ? "required" : "optional", item.purpose, item.sources.map(formatSourceRef).join(" ")]
      .join(" ")
      .toLowerCase();
    const matchesQuery = haystack.includes(query);
    const matchesFilter = state.environmentFilter === "all"
      || (state.environmentFilter === "required" && item.required)
      || (state.environmentFilter === "optional" && !item.required)
      || (state.environmentFilter === "secret" && isSecretLike(item.name));
    return matchesQuery && matchesFilter;
  });
}

export function resetSelection(state, config) {
  if ((config.endpoints ?? [])[0]) {
    state.selectedKind = "endpoint";
    state.selectedId = config.endpoints[0].id;
    return;
  }
  if ((config.services ?? [])[0]) {
    state.selectedKind = "service";
    state.selectedId = config.services[0].id;
    return;
  }
  if ((config.communications ?? [])[0]) {
    state.selectedKind = "communication";
    state.selectedId = config.communications[0].id;
    return;
  }
  state.selectedKind = "none";
  state.selectedId = "";
}

export function getSelectedItem(state, config) {
  const services = serviceMap(config);

  if (!config.services.length && !config.communications.length && !config.endpoints.length) {
    return {
      method: "INFO",
      title: "No mapped items",
      summary: "This config does not currently contain services, communications, or endpoints.",
      fields: [
        ["Config", config.file],
        ["Project", config.project?.name ?? "Unknown"],
      ],
      sources: [],
    };
  }

  if (state.selectedKind === "communication") {
    const edge = config.communications.find((entry) => entry.id === state.selectedId) ?? config.communications[0];
    if (!edge) return getSelectedItemFallback(config);
    const from = services.get(edge.from);
    const to = services.get(edge.to);
    return {
      method: edge.protocol,
      title: `${from?.name ?? edge.from} -> ${to?.name ?? edge.to}`,
      summary: `${edge.protocol} communication using ${edge.mechanism}.`,
      fields: [
        ["From", from?.name ?? edge.from],
        ["To", to?.name ?? edge.to],
        ["Protocol", edge.protocol],
        ["Mechanism", edge.mechanism],
      ],
      sources: edge.sources,
    };
  }

  if (state.selectedKind === "service") {
    const item = services.get(state.selectedId) ?? config.services[0];
    if (!item) return getSelectedItemFallback(config);
    return {
      method: item.type,
      title: item.name,
      summary: item.summary,
      fields: [
        ["Type", item.type],
        ["Framework", item.framework],
        ["Root", item.root],
        ["Ports", item.ports.length ? item.ports.join(", ") : "none"],
      ],
      sources: item.sources,
    };
  }

  const endpointItem = config.endpoints.find((entry) => entry.id === state.selectedId) ?? config.endpoints[0];
  if (!endpointItem) return getSelectedItemFallback(config);
  return {
    method: endpointItem.method.split("/")[0],
    title: endpointItem.path,
    summary: endpointItem.summary,
    fields: [
      ["Service", services.get(endpointItem.service)?.name ?? endpointItem.service],
      ["Auth", endpointItem.auth],
      ["Consumers", endpointItem.consumers.join(", ")],
    ],
    sources: endpointItem.sources,
  };
}

function getSelectedItemFallback(config) {
  return {
    method: "INFO",
    title: config.project?.name ?? config.file,
    summary: config.project?.description ?? "No item is selected.",
    fields: [
      ["Config", config.file],
      ["Schema", config.schemaVersion ?? "unknown"],
    ],
    sources: config.project?.sources ?? [],
  };
}
