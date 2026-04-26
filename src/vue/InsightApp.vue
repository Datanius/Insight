<script setup>
import { computed, onMounted, reactive, watch } from "vue";
import { loadConfigData } from "../data.js";
import {
  filteredEndpoints as getFilteredEndpoints,
  filteredEnvironment as getFilteredEnvironment,
  getSelectedItem,
  resetSelection,
  serviceMap,
} from "../model.js";
import { firstMethod, formatSourceRef, isSecretLike, methodClass } from "../utils.js";

const nodeSize = { minWidth: 220, height: 128 };
const viewLabels = {
  map: "Project Map",
  surface: "Public Surface",
  environment: "Environment",
};

const state = reactive({
  configs: [],
  configId: "",
  selectedKind: "none",
  selectedId: "",
  filter: "all",
  search: "",
  view: "map",
  surfaceFilter: "all",
  surfaceSearch: "",
  environmentFilter: "all",
  environmentSearch: "",
  theme: initialTheme(),
});

const activeConfig = computed(() => {
  return state.configs.find((config) => config.id === state.configId) ?? state.configs[0] ?? emptyConfig();
});
const projectName = computed(() => activeConfig.value.project?.name || activeConfig.value.file || "Project");
const pageTitle = computed(() => `${projectName.value} ${viewLabels[state.view] ?? "Project Map"}`);
const selectedItem = computed(() => getSelectedItem(state, activeConfig.value));
const endpoints = computed(() => getFilteredEndpoints(state, activeConfig.value));
const environment = computed(() => getFilteredEnvironment(state, activeConfig.value));
const services = computed(() => serviceMap(activeConfig.value));
const graphServices = computed(() => layoutGraphServices(activeConfig.value.services ?? []));
const graphServiceLookup = computed(() => serviceMap({ services: graphServices.value }));
const graphEdges = computed(() => buildGraphEdges(activeConfig.value, graphServiceLookup.value, state));
const graphViewBox = computed(() => {
  const maxX = graphServices.value.reduce((right, service) => Math.max(right, service.x + nodeDimensions(service).width + 80), 980);
  const maxY = graphServices.value.reduce((bottom, service) => Math.max(bottom, service.y + nodeDimensions(service).height + 80), 620);
  return `0 0 ${Math.ceil(maxX)} ${Math.ceil(maxY)}`;
});
const publicSurfaceSummary = computed(() => {
  const all = activeConfig.value.endpoints ?? [];
  return [
    ["Endpoints", all.length],
    ["Protected", all.filter((item) => ["required", "admin", "api-key-required"].includes(item.auth)).length],
    ["Public", all.filter((item) => item.auth === "public").length],
  ];
});
const environmentSummary = computed(() => {
  const all = activeConfig.value.environment ?? [];
  return [
    ["Variables", all.length],
    ["Required", all.filter((item) => item.required).length],
    ["Secret-like", all.filter((item) => isSecretLike(item.name)).length],
  ];
});
const metrics = computed(() => {
  const config = activeConfig.value;
  return [
    ["Services", (config.services ?? []).length, `${(config.services ?? []).length} total`],
    ["Connections", (config.communications ?? []).length, "service links"],
    ["Public Endpoints", (config.endpoints ?? []).length, "entry points"],
    ["Environment Vars", (config.environment ?? []).length, "runtime config"],
  ];
});
const isDarkMode = computed(() => state.theme === "dark");

watch(pageTitle, (value) => {
  document.title = `${projectName.value} · ${viewLabels[state.view] ?? "Project Map"}`;
}, { immediate: true });

watch(isDarkMode, (enabled) => {
  document.documentElement.classList.toggle("dark", enabled);
  localStorage.setItem("insight-theme", enabled ? "dark" : "light");
}, { immediate: true });

onMounted(async () => {
  state.configs = await loadConfigData();
  const preferred = state.configs.find((config) => config.services.length || config.endpoints.length || config.environment.length) ?? state.configs[0];
  state.configId = preferred?.id ?? "";
  resetSelection(state, activeConfig.value);
});

function initialTheme() {
  const saved = localStorage.getItem("insight-theme");
  if (saved === "dark" || saved === "light") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function toggleTheme() {
  state.theme = isDarkMode.value ? "light" : "dark";
}

function selectConfig(configId) {
  state.configId = configId;
  state.search = "";
  state.surfaceSearch = "";
  state.environmentSearch = "";
  resetSelection(state, activeConfig.value);
}

function selectItem(kind, id) {
  state.selectedKind = kind;
  state.selectedId = id;
}

function serviceKind(type) {
  return type === "database" || type === "queue" || type === "cache" ? "data" : type;
}

function nodeVisible(item) {
  return state.filter === "all" || serviceKind(item.type) === state.filter;
}

function layerForService(service) {
  const type = serviceKind(service.type);
  if (type === "frontend" || type === "cli") return 0;
  if (type === "backend" || type === "worker" || type === "job" || type === "library") return 1;
  if (type === "data") return 2;
  if (type === "external") return 3;
  return 1;
}

function serviceSortValue(service) {
  const order = {
    frontend: 0,
    backend: 1,
    worker: 2,
    job: 3,
    database: 4,
    data: 4,
    queue: 5,
    cache: 6,
    external: 7,
    cli: 8,
    library: 9,
  };
  return `${order[service.type] ?? 20}:${service.name}`;
}

function typeColor(type) {
  return {
    frontend: { main: "#0f969c", soft: "#e5fbfb", text: "text-cyan-700", bg: "bg-cyan-50", border: "border-cyan-600" },
    backend: { main: "#2563eb", soft: "#eaf1ff", text: "text-blue-600", bg: "bg-blue-50", border: "border-blue-600" },
    data: { main: "#b45309", soft: "#fff3dc", text: "text-amber-700", bg: "bg-amber-50", border: "border-amber-700" },
    database: { main: "#b45309", soft: "#fff3dc", text: "text-amber-700", bg: "bg-amber-50", border: "border-amber-700" },
    external: { main: "#8b5cf6", soft: "#f1e9ff", text: "text-violet-500", bg: "bg-violet-50", border: "border-violet-500" },
  }[type] ?? { main: "#64748b", soft: "#eef2f7", text: "text-slate-500", bg: "bg-slate-100", border: "border-slate-400" };
}

function iconForType(type) {
  return { frontend: "◎", backend: "□", data: "▤", database: "▤", external: "S" }[type] ?? "◇";
}

function detectedFramework(service) {
  const framework = service.framework?.trim();
  if (!framework || framework === "unknown" || framework === service.type) return "";
  return framework;
}

function serviceMeta(service) {
  const port = service.ports?.[0] ?? "";
  const framework = detectedFramework(service);
  if (port && framework) return `${port} · ${framework}`;
  return port || framework || service.type;
}

function nodeDimensions(service) {
  const typeWidth = String(service.type ?? "").length * 7.5;
  const titleWidth = String(service.name ?? "").length * 10;
  const metaWidth = serviceMeta(service).length * 7.5;
  const contentWidth = Math.max(typeWidth, titleWidth, metaWidth);
  return {
    width: Math.ceil(Math.max(nodeSize.minWidth, 88 + contentWidth)),
    height: nodeSize.height,
  };
}

function layoutGraphServices(services) {
  const layers = new Map();
  services.forEach((service) => {
    const layer = layerForService(service);
    layers.set(layer, [...(layers.get(layer) ?? []), service]);
  });

  const baseX = 84;
  const baseY = 118;
  const columnGap = 140;
  const rowGap = 220;
  const layerWidths = new Map();
  [...layers.entries()].forEach(([layer, items]) => {
    layerWidths.set(layer, Math.max(...items.map((service) => nodeDimensions(service).width)));
  });

  let x = baseX;
  const positioned = [];
  [...layers.keys()].sort((a, b) => a - b).forEach((layer) => {
    const items = [...layers.get(layer)].sort((a, b) => serviceSortValue(a).localeCompare(serviceSortValue(b)));
    items.forEach((service, index) => {
      positioned.push({
        ...service,
        layer,
        x,
        y: baseY + index * rowGap,
      });
    });
    x += (layerWidths.get(layer) ?? nodeSize.minWidth) + columnGap;
  });

  return positioned;
}

function methodPillClass(method) {
  return {
    post: "bg-blue-100 text-blue-700",
    put: "bg-blue-100 text-blue-700",
    delete: "bg-red-100 text-red-700",
  }[methodClass(method)] ?? "bg-emerald-100 text-emerald-700";
}

function emptyConfig() {
  return {
    id: "empty",
    file: "empty.yml",
    project: { name: "Loading Insight" },
    services: [],
    communications: [],
    endpoints: [],
    environment: [],
    externalDependencies: [],
    unknowns: [],
    notes: [],
  };
}

function buildGraphEdges(config, serviceLookup, state) {
  const parallelCounts = new Map();
  const portCounts = new Map();
  (config.communications ?? []).forEach((edge) => {
    const from = serviceLookup.get(edge.from);
    const to = serviceLookup.get(edge.to);
    if (!from || !to) return;
    const key = [edge.from, edge.to].sort().join("::");
    parallelCounts.set(key, (parallelCounts.get(key) ?? 0) + 1);
    const portKey = `${edge.from}:${anchorSide(from, to)}`;
    portCounts.set(portKey, (portCounts.get(portKey) ?? 0) + 1);
  });
  const parallelSeen = new Map();
  const portSeen = new Map();
  return (config.communications ?? []).flatMap((edge) => {
    const from = serviceLookup.get(edge.from);
    const to = serviceLookup.get(edge.to);
    if (!from || !to) return [];
    const parallelKey = [edge.from, edge.to].sort().join("::");
    const parallelIndex = parallelSeen.get(parallelKey) ?? 0;
    const parallelTotal = parallelCounts.get(parallelKey) ?? 1;
    const portKey = `${edge.from}:${anchorSide(from, to)}`;
    const portIndex = portSeen.get(portKey) ?? 0;
    const portTotal = portCounts.get(portKey) ?? 1;
    parallelSeen.set(parallelKey, parallelIndex + 1);
    portSeen.set(portKey, portIndex + 1);
    const geometry = edgeGeometry(edge, serviceLookup, parallelIndex, parallelTotal, portIndex, portTotal);
    const visible = state.filter === "all" || serviceKind(from.type) === state.filter || serviceKind(to.type) === state.filter;
    return [{ ...edge, ...geometry, visible }];
  });
}

function edgeGeometry(edge, serviceLookup, parallelIndex, parallelTotal, portIndex, portTotal) {
  const from = serviceLookup.get(edge.from);
  const to = serviceLookup.get(edge.to);
  const spread = 34;
  const portSpread = 28;
  const offset = portTotal > 1
    ? (portIndex - (portTotal - 1) / 2) * portSpread
    : (parallelIndex - (parallelTotal - 1) / 2) * spread;
  const anchors = getAnchorPair(from, to, offset);
  const dx = anchors.to.x - anchors.from.x;
  const dy = anchors.to.y - anchors.from.y;

  if (anchors.orientation === "horizontal" && Math.abs(dy) < 18) {
    const blockers = horizontalBlockers(anchors.from, anchors.to, from, to, serviceLookup);
    if (blockers.length) {
      return routeAroundHorizontalBlockers(anchors.from, anchors.to, blockers, parallelIndex);
    }
    if (parallelTotal === 1) {
      return straightEdge(anchors.from, anchors.to);
    }
  }

  const curve = Math.max(58, (Math.abs(dx) + Math.abs(dy)) * 0.22);
  const path = anchors.orientation === "horizontal"
    ? `M ${anchors.from.x} ${anchors.from.y} C ${anchors.from.x + Math.sign(dx || 1) * curve} ${anchors.from.y}, ${anchors.to.x - Math.sign(dx || 1) * curve} ${anchors.to.y}, ${anchors.to.x} ${anchors.to.y}`
    : `M ${anchors.from.x} ${anchors.from.y} C ${anchors.from.x} ${anchors.from.y + Math.sign(dy || 1) * curve}, ${anchors.to.x} ${anchors.to.y - Math.sign(dy || 1) * curve}, ${anchors.to.x} ${anchors.to.y}`;
  return {
    path,
    labelPoint: {
      x: (anchors.from.x + anchors.to.x) / 2 + (anchors.orientation === "vertical" ? 34 : 0),
      y: (anchors.from.y + anchors.to.y) / 2 - (anchors.orientation === "horizontal" ? 16 : 0),
    },
  };
}

function anchorSide(from, to) {
  const fromSize = nodeDimensions(from);
  const toSize = nodeDimensions(to);
  const fromCenter = { x: from.x + fromSize.width / 2, y: from.y + fromSize.height / 2 };
  const toCenter = { x: to.x + toSize.width / 2, y: to.y + toSize.height / 2 };
  const dx = toCenter.x - fromCenter.x;
  const dy = toCenter.y - fromCenter.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "bottom" : "top";
}

function straightEdge(start, end) {
  return {
    path: `M ${start.x} ${start.y} L ${end.x} ${end.y}`,
    labelPoint: {
      x: (start.x + end.x) / 2,
      y: start.y - 16,
    },
  };
}

function routeAroundHorizontalBlockers(start, end, blockers, parallelIndex) {
  const direction = Math.sign(end.x - start.x || 1);
  const run = Math.abs(end.x - start.x);
  const lead = Math.min(96, Math.max(54, run * 0.16));
  const laneOffset = parallelIndex * 30;
  const belowLane = Math.max(...blockers.map((service) => service.y + nodeDimensions(service).height + 44)) + laneOffset;
  const aboveLane = Math.max(44, Math.min(...blockers.map((service) => service.y - 44)) - laneOffset);
  const startDistanceBelow = Math.abs(belowLane - start.y) + Math.abs(belowLane - end.y);
  const startDistanceAbove = Math.abs(start.y - aboveLane) + Math.abs(end.y - aboveLane);
  const laneY = startDistanceBelow <= startDistanceAbove ? belowLane : aboveLane;
  const firstBendX = start.x + direction * lead;
  const lastBendX = end.x - direction * lead;
  const path = [
    `M ${start.x} ${start.y}`,
    `C ${firstBendX} ${start.y}, ${firstBendX} ${laneY}, ${firstBendX + direction * lead * 0.45} ${laneY}`,
    `L ${lastBendX - direction * lead * 0.45} ${laneY}`,
    `C ${lastBendX} ${laneY}, ${lastBendX} ${end.y}, ${end.x} ${end.y}`,
  ].join(" ");

  return {
    path,
    labelPoint: {
      x: (start.x + end.x) / 2,
      y: laneY + (laneY < start.y ? -14 : 22),
    },
  };
}

function horizontalBlockers(start, end, from, to, serviceLookup) {
  const left = Math.min(start.x, end.x);
  const right = Math.max(start.x, end.x);
  const laneTop = Math.min(start.y, end.y) - 8;
  const laneBottom = Math.max(start.y, end.y) + 8;
  return [...serviceLookup.values()].filter((service) => {
    if (service.id === from.id || service.id === to.id) return false;
    const rect = serviceRect(service);
    return rect.left < right && rect.right > left && rect.top < laneBottom && rect.bottom > laneTop;
  });
}

function serviceRect(service) {
  const size = nodeDimensions(service);
  return {
    left: service.x,
    right: service.x + size.width,
    top: service.y,
    bottom: service.y + size.height,
  };
}

function getAnchorPair(from, to, offset) {
  const fromSize = nodeDimensions(from);
  const toSize = nodeDimensions(to);
  const fromCenter = { x: from.x + fromSize.width / 2, y: from.y + fromSize.height / 2 };
  const toCenter = { x: to.x + toSize.width / 2, y: to.y + toSize.height / 2 };
  const dx = toCenter.x - fromCenter.x;
  const dy = toCenter.y - fromCenter.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return {
      from: { x: from.x + (dx >= 0 ? fromSize.width : 0), y: fromCenter.y + offset },
      to: { x: to.x + (dx >= 0 ? 0 : toSize.width), y: toCenter.y + offset },
      orientation: "horizontal",
    };
  }
  return {
    from: { x: fromCenter.x + offset, y: from.y + (dy >= 0 ? fromSize.height : 0) },
    to: { x: toCenter.x + offset, y: to.y + (dy >= 0 ? 0 : toSize.height) },
    orientation: "vertical",
  };
}
</script>

<template>
  <div class="grid h-screen min-w-80 grid-cols-[228px_minmax(0,1fr)] overflow-hidden bg-slate-50 text-slate-950 max-[1180px]:grid-cols-[82px_minmax(0,1fr)] max-md:grid-cols-1">
    <aside class="flex h-screen flex-col overflow-hidden border-r border-slate-200 bg-white/90 px-3.5 py-6 max-md:hidden">
      <div class="flex items-center justify-center px-2 pb-8">
        <img
          :src="isDarkMode ? '/assets/brand/insight-logo-dark.png' : '/assets/brand/insight-logo-light.png'"
          alt="Insight"
          class="h-24 w-24 object-contain max-[1180px]:size-10"
        />
      </div>

      <nav class="grid min-h-0 gap-1.5 overflow-y-auto pb-3">
        <button
          v-for="item in [
            ['map', '⌘', 'Project Map'],
            ['surface', '◴', 'Public Surface'],
            ['environment', '☷', 'Environment'],
          ]"
          :key="item[0]"
          type="button"
          :class="[
            'flex min-h-11 items-center gap-3 rounded-lg px-3.5 text-left text-sm text-slate-700 transition',
            state.view === item[0] ? 'bg-blue-50 text-blue-600' : 'hover:bg-slate-100',
          ]"
          @click="state.view = item[0]"
        >
          <span class="w-5 text-center">{{ item[1] }}</span>
          <span class="max-[1180px]:hidden">{{ item[2] }}</span>
        </button>
      </nav>

      <div class="mt-auto grid gap-3 px-2 max-[1180px]:hidden">
        <div class="text-xs text-slate-400">Workspace</div>
        <button type="button" class="flex min-h-9 items-center justify-between bg-transparent p-0 text-left text-sm text-slate-700">
          {{ projectName }} <span>⌄</span>
        </button>
      </div>
    </aside>

    <main class="grid h-screen min-h-0 grid-rows-[auto_auto_minmax(0,1fr)_auto] overflow-hidden">
      <header class="flex min-h-[122px] items-start justify-between gap-6 border-b border-slate-200 bg-white/80 px-6 py-5 max-md:flex-col">
        <div class="min-w-0">
          <h1 class="mb-4 text-xl font-bold text-slate-950">{{ pageTitle }}</h1>
          <div class="flex flex-wrap gap-2" aria-label="Insight config files">
            <button
              v-for="config in state.configs"
              :key="config.id"
              type="button"
              :title="config.file"
              :class="[
                'min-h-9 rounded-lg border px-3 text-sm transition',
                config.id === state.configId ? 'border-blue-600 bg-blue-50 text-blue-600' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
              ]"
              @click="selectConfig(config.id)"
            >
              {{ config.project?.name || config.file }}
            </button>
          </div>
        </div>

        <div class="flex flex-wrap justify-end gap-3 max-md:w-full">
          <label class="flex min-h-10 w-[min(360px,34vw)] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-slate-400 max-md:w-full">
            <span>⌕</span>
            <input v-model="state.search" class="min-w-0 flex-1 border-0 bg-transparent text-sm text-slate-950 outline-none" type="search" placeholder="Search services, endpoints, sources..." />
            <kbd class="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">⌘ K</kbd>
          </label>
          <a :href="`./${activeConfig.file}`" target="_blank" rel="noreferrer" class="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 no-underline">Export</a>
          <button type="button" class="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700" @click="toggleTheme">
            <span>{{ isDarkMode ? "☀" : "☾" }}</span>
            {{ isDarkMode ? "Light" : "Dark" }}
          </button>
          <button type="button" class="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700">
            <span class="size-2 rounded-full bg-emerald-600 shadow-[0_0_0_5px_rgba(5,150,105,0.12)]"></span>
            Static scan ⌄
          </button>
        </div>
      </header>

      <section v-if="state.view === 'map'" class="flex items-center justify-between gap-3 px-6 py-3 max-md:flex-col max-md:items-stretch">
        <div class="flex flex-wrap gap-2">
          <button
            v-for="filter in ['all', 'frontend', 'backend', 'data', 'external']"
            :key="filter"
            type="button"
            :class="[
              'min-h-9 rounded-lg border px-3 text-sm capitalize',
              state.filter === filter ? 'border-blue-600 bg-blue-50 text-blue-600' : 'border-slate-200 bg-white text-slate-600',
            ]"
            @click="state.filter = filter"
          >
            {{ filter }}
          </button>
        </div>
      </section>

      <template v-if="state.view === 'map'">
        <section class="grid min-h-0 grid-cols-[minmax(640px,1fr)_396px] gap-3.5 overflow-hidden px-3.5 pb-3.5 max-[1180px]:grid-cols-1 max-[1180px]:overflow-y-auto">
          <section class="relative min-h-0 overflow-hidden rounded-lg border border-slate-200 bg-white bg-dot-grid shadow-sm max-md:min-h-[420px]">
            <div class="absolute left-3.5 top-3.5 z-10 flex gap-2">
              <button class="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600" type="button">⇄ Layout</button>
              <div class="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600">
                <button type="button">−</button><span>100%</span><button type="button">+</button>
              </div>
              <button class="min-h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600" type="button">⛶</button>
            </div>

            <svg class="block size-full" :viewBox="graphViewBox" role="img" aria-label="Interactive service dependency map">
              <defs>
                <marker id="arrowhead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
                </marker>
                <marker id="edge-origin" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7">
                  <circle cx="5" cy="5" r="3.2" fill="#ffffff" stroke="#11823b" stroke-width="2" />
                </marker>
              </defs>
              <text v-if="!activeConfig.services.length" x="490" y="310" text-anchor="middle" fill="#64748b" font-size="18" font-weight="700">
                No services found in this Insight config
              </text>
              <g>
                <g v-for="edge in graphEdges" :key="edge.id">
                  <path
                    :d="edge.path"
                    :class="['edge', { 'is-selected': state.selectedKind === 'communication' && state.selectedId === edge.id, 'is-dimmed': !edge.visible }]"
                    marker-start="url(#edge-origin)"
                    marker-end="url(#arrowhead)"
                    tabindex="0"
                    @click="selectItem('communication', edge.id)"
                    @keydown.enter="selectItem('communication', edge.id)"
                  />
                </g>
              </g>
              <g>
                <g
                  v-for="item in graphServices"
                  :key="item.id"
                  :class="['node', { 'is-selected': state.selectedKind === 'service' && state.selectedId === item.id, 'is-dimmed': !nodeVisible(item) }]"
                  :transform="`translate(${item.x} ${item.y})`"
                  tabindex="0"
                  @click="selectItem('service', item.id)"
                  @keydown.enter="selectItem('service', item.id)"
                >
                  <rect class="node-card" :width="nodeDimensions(item).width" :height="nodeDimensions(item).height" />
                  <rect class="node-icon-bg" x="18" y="42" width="38" height="38" rx="10" :fill="typeColor(item.type).soft" :stroke="typeColor(item.type).main" />
                  <text x="37" y="67" text-anchor="middle" :fill="typeColor(item.type).main" font-size="20" font-weight="800">{{ iconForType(item.type) }}</text>
                  <text class="node-type" x="70" y="34" :fill="typeColor(item.type).main">{{ item.type }}</text>
                  <text class="node-title" x="70" y="58">
                    <tspan x="70">{{ item.name }}</tspan>
                  </text>
                  <text class="node-meta" x="70" y="98">{{ serviceMeta(item) }}</text>
                  <circle class="node-status" cx="22" cy="112" r="4" />
                </g>
              </g>
              <g>
                <g v-for="edge in graphEdges" :key="`label-${edge.id}`" v-show="edge.label?.trim()" :class="['edge-label-group', { 'is-dimmed': !edge.visible }]">
                  <rect :x="edge.labelPoint.x - Math.max(48, edge.label.trim().length * 8 + 18) / 2" :y="edge.labelPoint.y - 15" :width="Math.max(48, edge.label.trim().length * 8 + 18)" height="24" rx="12" class="edge-label-bg" />
                  <text :x="edge.labelPoint.x" :y="edge.labelPoint.y" class="edge-label" text-anchor="middle">{{ edge.label.trim() }}</text>
                </g>
              </g>
            </svg>

            <div class="absolute bottom-4 left-4 h-36 w-40 rounded-lg border border-slate-200 bg-white/95 p-2.5 shadow-sm">
              <svg class="h-[76px] w-full rounded border border-blue-600 bg-blue-50/40" :viewBox="graphViewBox" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
                <path
                  v-for="edge in graphEdges"
                  :key="`mini-${edge.id}`"
                  :d="edge.path"
                  fill="none"
                  stroke="#11823b"
                  stroke-width="8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  opacity="0.55"
                />
                <rect
                  v-for="item in graphServices"
                  :key="`mini-${item.id}`"
                  :x="item.x"
                  :y="item.y"
                  :width="nodeDimensions(item).width"
                  :height="nodeDimensions(item).height"
                  rx="18"
                  :fill="state.selectedKind === 'service' && state.selectedId === item.id ? '#2563eb' : '#cbd5e1'"
                  :opacity="nodeVisible(item) ? 0.95 : 0.28"
                />
                <rect
                  x="0"
                  y="0"
                  :width="graphViewBox.split(' ')[2]"
                  :height="graphViewBox.split(' ')[3]"
                  fill="none"
                  stroke="#2563eb"
                  stroke-width="10"
                  vector-effect="non-scaling-stroke"
                  opacity="0.9"
                />
              </svg>
              <button type="button" class="absolute bottom-2 left-2 min-h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600">Fit view</button>
            </div>
          </section>

          <aside class="grid min-h-0 min-w-0 content-start gap-3.5 overflow-y-auto rounded-lg border border-slate-200 bg-white pb-3.5 max-[1180px]:overflow-visible">
            <div class="flex min-w-0 overflow-x-auto border-b border-slate-200 overscroll-x-contain">
              <button v-for="tab in ['Overview', 'Selected', 'Sources', 'Public Surface']" :key="tab" type="button" :class="['min-h-11 shrink-0 whitespace-nowrap border-b-2 bg-transparent px-4 text-xs', tab === 'Selected' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500']">
                {{ tab }}
              </button>
            </div>

            <section class="mx-3.5 rounded-lg border border-slate-200 p-4">
              <div class="flex items-center gap-2.5">
                <span :class="['inline-flex min-h-6 min-w-12 items-center justify-center rounded-md px-2 text-xs font-bold', methodPillClass(selectedItem.method)]">{{ firstMethod(selectedItem.method) }}</span>
                <h2 class="min-w-0 flex-1 break-words text-lg font-bold">{{ selectedItem.title }}</h2>
                <button type="button" class="text-blue-600">⧉</button>
              </div>
              <p class="my-4 text-sm leading-6 text-slate-600">{{ selectedItem.summary }}</p>
              <dl class="overflow-hidden rounded-lg border border-slate-200">
                <div v-for="[label, value] in selectedItem.fields" :key="label" class="grid min-h-11 grid-cols-[112px_1fr] items-center border-b border-slate-200 px-3 last:border-b-0">
                  <dt class="text-xs text-slate-500">{{ label }}</dt>
                  <dd class="m-0 break-words text-sm text-slate-700">{{ value || "none" }}</dd>
                </div>
              </dl>
            </section>

            <section class="mx-3.5 rounded-lg border border-slate-200 p-4">
              <div class="mb-3 flex items-center justify-between gap-3">
                <h3 class="text-sm font-bold">Sources ({{ selectedItem.sources.length }})</h3>
                <button type="button" class="text-sm text-blue-600">View all</button>
              </div>
              <ul class="grid gap-2.5">
                <li v-for="entry in selectedItem.sources.slice(0, 4)" :key="formatSourceRef(entry)" class="flex min-h-12 items-center gap-2 rounded-lg border border-slate-200 px-3">
                  <span class="min-w-0 truncate font-mono text-xs text-slate-600">{{ formatSourceRef(entry) }}</span>
                </li>
              </ul>
            </section>

            <section class="mx-3.5 rounded-lg border border-slate-200 p-4">
              <div class="mb-3 flex items-center justify-between gap-3">
                <h3 class="text-sm font-bold">Public Surface</h3>
                <button type="button" class="text-sm text-blue-600" @click="state.view = 'surface'">View all</button>
              </div>
              <div class="overflow-x-auto">
                <table class="w-full min-w-[360px] border-collapse text-left text-xs">
                  <thead class="text-slate-500 uppercase">
                    <tr><th class="border-t border-slate-200 py-2">Method</th><th class="border-t border-slate-200 py-2">Path</th><th class="border-t border-slate-200 py-2">Auth</th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="item in endpoints.slice(0, 8)" :key="item.id" :class="['cursor-pointer hover:bg-slate-50', state.selectedKind === 'endpoint' && state.selectedId === item.id ? 'bg-slate-50' : '']" @click="selectItem('endpoint', item.id)">
                      <td class="border-t border-slate-200 py-2"><span :class="['rounded-md px-2 py-1 text-xs font-bold', methodPillClass(item.method)]">{{ firstMethod(item.method) }}</span></td>
                      <td class="max-w-36 truncate border-t border-slate-200 py-2 font-bold">{{ item.path }}</td>
                      <td class="border-t border-slate-200 py-2">{{ item.auth }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </aside>
        </section>

        <section class="grid grid-cols-4 gap-3.5 px-3.5 pb-4 max-md:grid-cols-2">
          <article v-for="[label, value, note] in metrics" :key="label" class="min-h-28 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <span class="text-sm text-slate-500">{{ label }}</span>
            <strong class="my-1 block text-3xl">{{ value }}</strong>
            <small class="text-emerald-700">↗ {{ note }}</small>
          </article>
        </section>
      </template>

      <section v-else-if="state.view === 'surface'" class="row-[2/span_3] grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3.5 overflow-hidden px-3.5 pb-4">
        <div class="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm max-md:flex-col max-md:items-stretch">
          <div>
            <p class="mb-1 text-xs font-bold uppercase text-blue-600">Public Surface</p>
            <h2 class="mb-2 text-xl font-bold">Endpoint Inventory</h2>
            <p class="max-w-3xl text-sm text-slate-500">Review exposed routes, ownership, auth requirements, consumers, and sources for the selected Insight config.</p>
          </div>
          <div class="grid min-w-80 grid-cols-3 gap-2 max-md:min-w-0">
            <div v-for="[label, value] in publicSurfaceSummary" :key="label" class="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <span class="block text-xs text-slate-500">{{ label }}</span>
              <strong class="block text-xl">{{ value }}</strong>
            </div>
          </div>
        </div>
        <div class="grid min-h-0 grid-cols-[220px_minmax(0,1fr)] gap-3.5 overflow-hidden max-[1180px]:grid-cols-1 max-[1180px]:overflow-y-auto">
          <aside class="grid content-start gap-2 rounded-lg border border-slate-200 bg-white p-4">
            <h3 class="mb-2 text-sm font-bold">Filters</h3>
            <button v-for="filter in ['all', 'public', 'required', 'admin']" :key="filter" type="button" :class="['min-h-10 rounded-lg border px-3 text-left text-sm capitalize', state.surfaceFilter === filter ? 'border-blue-600 bg-blue-50 text-blue-600' : 'border-transparent text-slate-600 hover:border-slate-200']" @click="state.surfaceFilter = filter">{{ filter === 'all' ? 'All endpoints' : filter }}</button>
          </aside>
          <section class="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div class="flex items-center justify-between gap-3 border-b border-slate-200 p-4 max-md:flex-col max-md:items-stretch">
              <div><h3 class="text-sm font-bold">Endpoints</h3><p class="text-sm text-slate-500">{{ endpoints.length }} of {{ activeConfig.endpoints.length }} endpoints</p></div>
              <label class="flex min-h-10 w-[min(420px,42vw)] items-center gap-2 rounded-lg border border-slate-300 px-3 text-slate-400 max-md:w-full">
                <span>⌕</span><input v-model="state.surfaceSearch" class="min-w-0 flex-1 border-0 outline-none" type="search" placeholder="Search path, service, auth, consumer..." />
              </label>
            </div>
            <div class="min-h-0 overflow-auto">
              <table class="w-full min-w-[980px] border-collapse text-left text-sm">
                <thead class="sticky top-0 z-10 bg-white text-xs uppercase text-slate-500">
                  <tr><th class="border-b p-3">Method</th><th class="border-b p-3">Path</th><th class="border-b p-3">Service</th><th class="border-b p-3">Auth</th><th class="border-b p-3">Consumers</th><th class="border-b p-3">Sources</th></tr>
                </thead>
                <tbody>
                  <tr v-for="item in endpoints" :key="item.id" class="cursor-pointer hover:bg-slate-50" @click="selectItem('endpoint', item.id)">
                    <td class="border-b p-3"><span :class="['rounded-md px-2 py-1 text-xs font-bold', methodPillClass(item.method)]">{{ firstMethod(item.method) }}</span></td>
                    <td class="border-b p-3"><strong class="block break-words">{{ item.path }}</strong><span class="mt-1 block text-xs text-slate-500">{{ item.summary }}</span></td>
                    <td class="border-b p-3">{{ services.get(item.service)?.name ?? item.service }}</td>
                    <td class="border-b p-3">{{ item.auth }}</td>
                    <td class="border-b p-3">{{ item.consumers.join(", ") || "none" }}</td>
                    <td class="border-b p-3 text-xs text-slate-500">{{ item.sources.map(formatSourceRef).join(", ") }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </section>

      <section v-else-if="state.view === 'environment'" class="row-[2/span_3] grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3.5 overflow-hidden px-3.5 pb-4">
        <div class="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm max-md:flex-col max-md:items-stretch">
          <div>
            <p class="mb-1 text-xs font-bold uppercase text-blue-600">Environment</p>
            <h2 class="mb-2 text-xl font-bold">Runtime Configuration</h2>
            <p class="max-w-3xl text-sm text-slate-500">Review environment variables, which services use them, whether they are required, and where each claim came from.</p>
          </div>
          <div class="grid min-w-80 grid-cols-3 gap-2 max-md:min-w-0">
            <div v-for="[label, value] in environmentSummary" :key="label" class="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <span class="block text-xs text-slate-500">{{ label }}</span>
              <strong class="block text-xl">{{ value }}</strong>
            </div>
          </div>
        </div>
        <div class="grid min-h-0 grid-cols-[220px_minmax(0,1fr)] gap-3.5 overflow-hidden max-[1180px]:grid-cols-1 max-[1180px]:overflow-y-auto">
          <aside class="grid content-start gap-2 rounded-lg border border-slate-200 bg-white p-4">
            <h3 class="mb-2 text-sm font-bold">Filters</h3>
            <button v-for="filter in ['all', 'required', 'optional', 'secret']" :key="filter" type="button" :class="['min-h-10 rounded-lg border px-3 text-left text-sm capitalize', state.environmentFilter === filter ? 'border-blue-600 bg-blue-50 text-blue-600' : 'border-transparent text-slate-600 hover:border-slate-200']" @click="state.environmentFilter = filter">{{ filter }}</button>
          </aside>
          <section class="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div class="flex items-center justify-between gap-3 border-b border-slate-200 p-4 max-md:flex-col max-md:items-stretch">
              <div><h3 class="text-sm font-bold">Variables</h3><p class="text-sm text-slate-500">{{ environment.length }} of {{ activeConfig.environment.length }} variables</p></div>
              <label class="flex min-h-10 w-[min(420px,42vw)] items-center gap-2 rounded-lg border border-slate-300 px-3 text-slate-400 max-md:w-full">
                <span>⌕</span><input v-model="state.environmentSearch" class="min-w-0 flex-1 border-0 outline-none" type="search" placeholder="Search env name, service, purpose..." />
              </label>
            </div>
            <div class="min-h-0 overflow-auto">
              <table class="w-full min-w-[920px] border-collapse text-left text-sm">
                <thead class="sticky top-0 z-10 bg-white text-xs uppercase text-slate-500">
                  <tr><th class="border-b p-3">Name</th><th class="border-b p-3">Used By</th><th class="border-b p-3">Required</th><th class="border-b p-3">Purpose</th><th class="border-b p-3">Sources</th></tr>
                </thead>
                <tbody>
                  <tr v-for="item in environment" :key="item.name" class="hover:bg-slate-50">
                    <td class="border-b p-3"><strong class="block font-mono text-xs">{{ item.name }}</strong><span v-if="isSecretLike(item.name)" class="mt-1 block text-xs text-red-600">secret-like</span></td>
                    <td class="border-b p-3">{{ item.usedBy.join(", ") }}</td>
                    <td class="border-b p-3"><span :class="['rounded-full px-2.5 py-1 text-xs font-bold', item.required ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600']">{{ item.required ? "required" : "optional" }}</span></td>
                    <td class="border-b p-3 text-slate-600">{{ item.purpose }}</td>
                    <td class="border-b p-3 text-xs text-slate-500">{{ item.sources.map(formatSourceRef).join(", ") }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </section>
    </main>
  </div>
</template>
