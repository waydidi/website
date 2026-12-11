CREATE TABLE IF NOT EXISTS cee_knowledge_vectors (
  note_id TEXT PRIMARY KEY REFERENCES cee_knowledge(id) ON DELETE CASCADE,
  content_hash TEXT NOT NULL,
  model TEXT NOT NULL,
  dims INTEGER NOT NULL,
  vector_json TEXT NOT NULL,
  vectorize_synced_at TEXT,
  updated_at TEXT NOT NULL
);
