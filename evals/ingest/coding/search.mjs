import { runKeywordSkillRetrievalLane } from "../../../src/eval/skill-retrieval.ts"
import {
  planSearchQueries,
  mergePlannedSearchResults,
} from "../../../src/core/search-plan.ts"

export function fixtureSearch(tasks) {
  const skills = tasks.map(({ id, title, memory }) => ({
    id,
    name: title,
    description: memory,
  }))
  return async (query) => {
    const { variants } = planSearchQueries(query)
    const results = await runKeywordSkillRetrievalLane({
      lane: "keyword",
      corpus: { skills, qrels: [] },
      queries: variants.map(({ query }, index) => ({ id: String(index), query })),
      suite: {
        document: { textFields: ["name", "description"] },
        retrieval: { limit: 5 },
        k: [1, 5],
      },
    })
    const keywords = new Set(query.toLowerCase().match(/[a-z0-9]+/g))
    const matching = new Set(
      skills
        .filter((s) =>
          (s.name + " " + s.description)
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .some((term) => keywords.has(term))
        )
        .map((s) => s.id)
    )
    const { items } = mergePlannedSearchResults(
      results.map((r) => r.returnedSkillIds.filter((id) => matching.has(id))),
      { getId: (id) => id, limit: 1 }
    )
    return tasks.find((t) => t.id === items[0])
  }
}
