import assert from "node:assert/strict"
import { MemoryService } from "../../../src/core/memory.js"

function pageId(url) {
  const hex = new URL(url).pathname.split("/").pop()
  assert.match(hex, /^[a-f0-9]{32}$/i)
  return hex.replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5")
}

function page(row) {
  const properties = {}
  for (const key of ["Title", "Keywords", "Synopsis", "Scope Key", "Audience"]) {
    const type = key === "Title" ? "title" : "rich_text"
    const plain = row[key]?.replaceAll("\\_", "_")
    properties[key] = { type, [type]: plain ? [{ plain_text: plain }] : [] }
  }
  for (const key of ["Status", "Kind", "Source", "Scope Kind", "Lifetime"]) {
    properties[key] = { type: "select", select: row[key] ? { name: row[key] } : null }
  }
  for (const key of ["Decided At", "Expires At"]) {
    const start = row["date:" + key + ":start"]
    properties[key] = { type: "date", date: start ? { start } : null }
  }
  properties.Project = {
    type: "relation",
    relation: JSON.parse(row.Project).map((url) => ({ id: pageId(url) })),
  }
  return { object: "page", id: pageId(row.url), url: row.url, properties }
}

function filter(node) {
  for (const op of ["and", "or"]) {
    if (!node[op]) continue
    // This benchmark disallows the unscoped rows normally inherited by a project.
    if (node.or?.[0]?.property === "Project" && node.or[1]?.relation?.is_empty)
      return filter(node.or[0])
    return { type: "group", operator: op, filters: node[op].map(filter) }
  }
  const { property, ...rest } = node
  const [[key, clause]] = Object.entries(rest)
  const [[op, raw]] = Object.entries(clause)
  const propertyType = key === "rich_text" ? "text" : key
  const operators = {
    equals: "enum_is",
    contains: "string_contains",
    does_not_contain: "string_does_not_contain",
  }
  const relation = key === "relation" && op === "contains"
  const operator = relation ? "relation_contains" : operators[op]
  assert(operator, "Unsupported Notion filter")
  const value = relation ? "https://app.notion.com/p/" + raw.replaceAll("-", "") : raw
  return {
    type: "property",
    property,
    propertyType,
    operator,
    value: { type: "exact", value },
  }
}

export function connectorService(dataSourceId, queryRows) {
  const client = {
    dataSources: {
      async query(params) {
        assert(!params.start_cursor && params.data_source_id === dataSourceId)
        const rows = await queryRows({
          mode: "rows",
          data_source_url: "collection://" + dataSourceId,
          filter: filter(params.filter),
          limit: params.page_size,
          sort: [{ property: "last_edited_time", direction: "descending" }],
          filter_properties: [
            "Title",
            "Project",
            "Status",
            "Kind",
            "Source",
            "Synopsis",
            "Keywords",
            "Decided At",
            "Scope Kind",
            "Scope Key",
            "Audience",
            "Lifetime",
            "Expires At",
          ],
        })
        return { results: rows.map(page), has_more: false, next_cursor: null }
      },
    },
  }
  return new MemoryService(client, { dataSourceId })
}
