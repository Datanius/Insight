export function createSvgElement(tag, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
  return element;
}

export function classNames(...items) {
  return items
    .flatMap((item) => {
      if (!item) return [];
      if (typeof item === "string") return [item];
      return Object.entries(item)
        .filter(([, value]) => value)
        .map(([key]) => key);
    })
    .join(" ");
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function formatSourceRef(entry) {
  if (entry.line) return `${entry.source}:${entry.line}`;
  if (entry.path) return `${entry.source}#${entry.path}`;
  return entry.source;
}

export function firstMethod(method) {
  return String(method).split("/")[0];
}

export function methodClass(method) {
  return firstMethod(method).toLowerCase();
}

export function isSecretLike(name) {
  return /key|secret|password|token/i.test(name);
}

export function truncateText(value, maxLength) {
  const text = String(value);
  return text.length <= maxLength ? text : `${text.slice(0, Math.max(1, maxLength - 1))}...`;
}
