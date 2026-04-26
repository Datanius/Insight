import { parse } from "yaml";

const emptyConfig = {
  id: "empty",
  file: "empty.yml",
  schemaVersion: "0.1",
  project: { name: "No config loaded" },
  scan: {},
  services: [],
  communications: [],
  endpoints: [],
  environment: [],
  externalDependencies: [],
  unknowns: [],
  notes: [],
};

const configDirectory = "./configs/";

export async function loadConfigData() {
  try {
    const files = await discoverConfigFiles();
    const configs = await Promise.all(files.map(loadYamlConfig));
    return configs.filter(Boolean);
  } catch (error) {
    console.warn(error);
  }
  return [emptyConfig];
}

async function discoverConfigFiles() {
  const response = await fetch(configDirectory, { cache: "no-store" });
  if (!response.ok) throw new Error(`Failed to list ${configDirectory}: ${response.status}`);
  const contentType = response.headers.get("content-type") ?? "";
  const files = contentType.includes("application/json")
    ? filesFromAutoindexJson(await response.json())
    : filesFromAutoindexHtml(await response.text());
  if (!files.length) throw new Error(`No Insight YAML files found in ${configDirectory}`);
  return files;
}

function filesFromAutoindexJson(items) {
  return asList(items)
    .map((item) => item?.name ?? item?.href ?? "")
    .filter(isYamlFile)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => `${configDirectory}${name}`);
}

function filesFromAutoindexHtml(source) {
  return [...source.matchAll(/href="([^"]+\.ya?ml)"/gi)]
    .map((match) => decodeURIComponent(match[1]).split("/").pop())
    .filter(isYamlFile)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => `${configDirectory}${name}`);
}

function isYamlFile(name) {
  return /^[^/?#]+\.ya?ml$/i.test(String(name ?? ""));
}

async function loadYamlConfig(file) {
  const response = await fetch(file, { cache: "no-store" });
  if (!response.ok) throw new Error(`Failed to load ${file}: ${response.status}`);
  const source = await response.text();
  return readInsightFile(parse(source) ?? {}, file);
}

function readInsightFile(data, file) {
  const fileName = file.split("/").pop() ?? file;
  return {
    ...emptyConfig,
    id: fileName.replace(/\.ya?ml$/, "").replace(/^insight-/, "") || "insight",
    file,
    schemaVersion: data.schema_version ?? data.schemaVersion ?? "0.1",
    project: data.project ?? { name: file },
    scan: data.scan ?? {},
    services: asList(data.services).filter(isObject).map(readService),
    communications: asList(data.communications).filter(isObject).map(readCommunication),
    endpoints: asList(data.endpoints).filter(isObject).map(readEndpoint),
    environment: asList(data.environment).filter(isObject).map(readEnvironmentVariable),
    externalDependencies: asList(data.external_dependencies ?? data.externalDependencies).filter(isObject).map(readExternalDependency),
    unknowns: asList(data.unknowns).filter(isObject),
    notes: asList(data.notes).map(String),
  };
}

function readService(item) {
  const id = String(item.id ?? item.name ?? "service").toLowerCase().replaceAll(" ", "-");
  const framework = String(item.framework ?? item.type ?? "unknown");
  return {
    id,
    name: String(item.name ?? id),
    type: String(item.type ?? "backend"),
    framework,
    root: String(item.root ?? "."),
    ports: readPorts(item.ports),
    summary: String(item.description ?? item.summary ?? `${item.name ?? id} is a ${framework} service.`),
    startCommand: item.start_command ?? item.startCommand ?? null,
    sources: readSources(item),
    raw: item,
  };
}

function readEndpoint(item) {
  const method = String(item.method ?? "GET");
  const path = String(item.path ?? item.id ?? "/");
  const id = String(item.id ?? `${method.toLowerCase()}-${path.replace(/^\/+/, "").replaceAll("/", "-")}` ?? "endpoint");
  return {
    id,
    service: String(item.service ?? "unknown"),
    method,
    path,
    visibility: item.visibility ?? null,
    auth: String(item.auth ?? "unknown"),
    handler: item.handler ?? {},
    consumers: readEndpointConsumers(item),
    summary: String(item.summary ?? item.description ?? `${method} ${path}`),
    sources: readSources(item),
    raw: item,
  };
}

function readCommunication(item) {
  const mechanism = String(item.mechanism ?? item.protocol ?? "connection");
  const paths = asList(item.paths);
  const label = firstPresentString(item.label, paths.join(", "), mechanism);
  return {
    id: String(item.id ?? `${item.from ?? "from"}-${item.to ?? "to"}`),
    from: String(item.from ?? ""),
    to: String(item.to ?? ""),
    label,
    protocol: String(item.protocol ?? "unknown").toUpperCase(),
    mechanism,
    paths,
    baseUrlEnv: item.base_url_env ?? item.baseUrlEnv ?? null,
    connectionEnv: asList(item.connection_env ?? item.connectionEnv),
    endpoints: asList(item.endpoints),
    sources: readSources(item),
    raw: item,
  };
}

function firstPresentString(...values) {
  const found = values.find((value) => String(value ?? "").trim().length > 0);
  return found === undefined ? "" : String(found).trim();
}

function readEnvironmentVariable(item) {
  return {
    name: String(item.name ?? ""),
    usedBy: asList(item.used_by ?? item.usedBy).map(String),
    required: Boolean(item.required),
    purpose: String(item.purpose ?? ""),
    sources: readSources(item),
    raw: item,
  };
}

function readExternalDependency(item) {
  const id = String(item.id ?? item.name ?? "external");
  return {
    id,
    name: String(item.name ?? id),
    type: String(item.type ?? "external"),
    usedBy: asList(item.used_by ?? item.usedBy).map(String),
    env: asList(item.env).map(String),
    sources: readSources(item),
    raw: item,
  };
}

function readPorts(ports) {
  return asList(ports).flatMap((port) => {
    if (isObject(port)) {
      if (port.port === undefined || port.port === null || port.port === "") return [];
      return [`${port.port}${port.protocol ? `/${port.protocol}` : ""}`];
    }
    return port ? [String(port)] : [];
  });
}

function readEndpointConsumers(item) {
  const consumers = [
    ...asList(item.consumed_by).map((consumer) => {
      if (isObject(consumer)) return consumer.service ?? consumer.file ?? "unknown";
      return consumer;
    }),
    ...asList(item.consumers),
  ].filter(Boolean).map(String);
  return [...new Set(consumers)];
}

function readSources(item) {
  return asList(item.sources).filter(isObject).map((source) => ({
    source: String(source.source ?? ""),
    ...(source.line !== undefined && source.line !== null ? { line: source.line } : {}),
    ...(source.path !== undefined && source.path !== null ? { path: String(source.path) } : {}),
  }));
}

function asList(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
