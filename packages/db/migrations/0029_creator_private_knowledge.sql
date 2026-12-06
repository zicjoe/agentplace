-- M17 Stage 2D-A: private owner-scoped immutable knowledge and release-time snapshots.
-- Documents/chunks are private; public creator catalog must never expose them.
CREATE TABLE IF NOT EXISTS creator_knowledge_document (
  id text PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  worker_definition_id text NOT NULL REFERENCES worker_definition(id) ON DELETE CASCADE,
  filename text NOT NULL,
  format text NOT NULL CHECK (format IN ('txt','md')),
  content_sha256 text NOT NULL CHECK (length(content_sha256)=64),
  byte_length integer NOT NULL CHECK (byte_length>0 AND byte_length<=131072),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id,worker_definition_id),
  UNIQUE(owner_user_id,worker_definition_id,content_sha256)
);
CREATE INDEX IF NOT EXISTS creator_knowledge_document_owner_idx ON creator_knowledge_document(owner_user_id,worker_definition_id,created_at DESC);
CREATE TABLE IF NOT EXISTS creator_knowledge_chunk (
  document_id text NOT NULL REFERENCES creator_knowledge_document(id) ON DELETE CASCADE,
  ordinal integer NOT NULL CHECK (ordinal>=1 AND ordinal<=180),
  content text NOT NULL CHECK (length(content)>0 AND length(content)<=850),
  content_sha256 text NOT NULL CHECK (length(content_sha256)=64),
  PRIMARY KEY(document_id,ordinal)
);
CREATE TABLE IF NOT EXISTS creator_knowledge_selection (
  owner_user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  worker_definition_id text NOT NULL REFERENCES worker_definition(id) ON DELETE CASCADE,
  document_id text NOT NULL,
  selected_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_user_id,worker_definition_id,document_id),
  FOREIGN KEY(document_id,worker_definition_id) REFERENCES creator_knowledge_document(id,worker_definition_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS creator_knowledge_version_binding (
  worker_version_id text NOT NULL REFERENCES worker_version(id) ON DELETE CASCADE,
  document_id text NOT NULL REFERENCES creator_knowledge_document(id) ON DELETE RESTRICT,
  content_sha256 text NOT NULL CHECK (length(content_sha256)=64),
  PRIMARY KEY(worker_version_id,document_id)
);
