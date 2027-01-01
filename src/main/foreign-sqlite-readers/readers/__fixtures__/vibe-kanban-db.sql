-- Made-up Vibe Kanban db.v2.sqlite: the tables the importer reads, with VK's own column names.
-- `{root}` is replaced with the test's temp folder.
CREATE TABLE repos (
  id BLOB PRIMARY KEY, path TEXT NOT NULL UNIQUE, name TEXT NOT NULL, display_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'subsec')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'subsec')),
  setup_script TEXT, cleanup_script TEXT, copy_files TEXT,
  parallel_setup_script INTEGER NOT NULL DEFAULT 0, dev_server_script TEXT,
  default_target_branch TEXT, default_working_dir TEXT, archive_script TEXT
);
CREATE TABLE tasks (
  id BLOB PRIMARY KEY, project_id BLOB NOT NULL, title TEXT NOT NULL, description TEXT,
  status TEXT NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo','inprogress','done','cancelled','inreview')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now', 'subsec')),
  parent_workspace_id BLOB
);
CREATE TABLE workspaces (
  id BLOB PRIMARY KEY, task_id BLOB, container_ref TEXT, branch TEXT NOT NULL,
  setup_completed_at TEXT, created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'subsec')),
  archived INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0, name TEXT,
  worktree_deleted BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE TABLE workspace_repos (
  id BLOB PRIMARY KEY, workspace_id BLOB NOT NULL, repo_id BLOB NOT NULL,
  target_branch TEXT NOT NULL
);
CREATE TABLE sessions (
  id BLOB PRIMARY KEY, workspace_id BLOB NOT NULL, executor TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO repos (id, path, name, display_name, setup_script, cleanup_script, archive_script,
  dev_server_script)
VALUES
  (X'A1', '{root}/acme-api', 'acme-api', 'Acme API', 'pnpm install', 'pnpm lint',
    'docker compose down', 'pnpm dev'),
  (X'A2', '{root}/gone-repo', 'gone-repo', 'Gone repo', NULL, NULL, NULL, NULL);

INSERT INTO tasks (id, project_id, title, description, status, created_at) VALUES
  (X'B1', X'C1', 'Add rate limiting', 'Limit to 100 requests a minute', 'inprogress', '2026-01-01'),
  (X'B2', X'C1', 'Fix login redirect', NULL, 'inreview', '2026-01-02'),
  (X'B3', X'C1', 'Write changelog', NULL, 'todo', '2026-01-03'),
  (X'B4', X'C1', 'Drop v1 API', NULL, 'cancelled', '2026-01-04');

INSERT INTO workspaces (id, task_id, container_ref, branch, created_at, archived, name,
  worktree_deleted)
VALUES
  (X'D1', X'B1', '{root}/ws/d1', 'vk/d1-rate-limit', '2026-01-01', 0, NULL, 0),
  (X'D2', X'B2', '{root}/ws/d2', 'vk/d2-login', '2026-01-02', 0, NULL, 0),
  (X'D3', NULL, '{root}/ws/d3', 'vk/d3-cache', '2026-01-03', 0, 'Spike: caching', 0),
  (X'D4', X'B4', '{root}/ws/d4', 'vk/d4-drop-v1', '2026-01-04', 0, NULL, 0),
  (X'D5', NULL, '{root}/ws/d5', 'vk/d5-old', '2026-01-05', 1, NULL, 1),
  (X'D6', NULL, '{root}/ws/d6', 'vk/d6-other', '2026-01-06', 0, NULL, 0);

INSERT INTO workspace_repos (id, workspace_id, repo_id, target_branch) VALUES
  (X'E1', X'D1', X'A1', 'main'),
  (X'E2', X'D2', X'A1', 'main'),
  (X'E3', X'D3', X'A1', 'develop'),
  (X'E4', X'D4', X'A1', 'main'),
  (X'E5', X'D5', X'A1', 'main'),
  (X'E6', X'D6', X'A2', 'main');

INSERT INTO sessions (id, workspace_id, executor, created_at) VALUES
  (X'F1', X'D1', 'CODEX', '2026-01-01'),
  (X'F2', X'D1', 'CLAUDE_CODE', '2026-01-02');
