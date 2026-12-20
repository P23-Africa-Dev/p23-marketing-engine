# Discovery

The Smart Leads discovery pipeline: provider adapters (search, structured databases, registries, social and news sources), cache-first before external calls.

- `DiscoveryOrchestrator` runs a search: gathers hits, extracts and scores candidates, and creates leads.
- `Concerns/` holds its parts: gathering hits, the quality gates, shaping the lead list, and progress reporting.
- `Adapters/` are the sources; `DTO/` the value objects passed between stages.
