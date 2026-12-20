# Scoring

`ScoringService` ranks Smart Leads discovery candidates against the active ICP brief. `DiscoveryOrchestrator` calls it.

- **`heuristicScore()`:** a fast score from firmographic fit and query relevance. It needs no model call, so sparse or offline records still get a rank.
- **`scoreBatch()`:** model scoring, batched (`SCORE_BATCH_SIZE`) and capped per page (`MAX_MODEL_SCORED`). It has a timeout. Candidates the model does not score keep their heuristic score.
- **`evaluateEvidence()`:** credits each piece of evidence by its status. Unknown evidence earns partial credit, because a gap is not a contradiction. Scores are capped at `SCORE_CEILING`, and leads below `QUALITY_BAR` are labelled partial matches.
- **Output:** `icp_fit_score`, `intent_score`, `priority_score`, `query_relevance_score`, a rationale and an ICP relevance reason.

Tests: `backend/tests/SalesEngine/Unit/ScoringServiceTest.php` (`php artisan test --filter=ScoringServiceTest`).
