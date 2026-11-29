CREATE TABLE subscribers (
  chat_id INTEGER PRIMARY KEY,
  lang TEXT NOT NULL DEFAULT 'ru' CHECK (lang IN ('ru','tk','en')),
  last_sent_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_subscribers_last_sent ON subscribers(last_sent_date);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
