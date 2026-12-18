CREATE TABLE IF NOT EXISTS wf_activations (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES core_companies(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 1,
  chain TEXT NOT NULL, definition_id TEXT NOT NULL REFERENCES wf_definitions(id),
  UNIQUE(company_id,chain)
);
CREATE INDEX IF NOT EXISTS wf_activations_definition ON wf_activations(definition_id);
