CREATE TABLE IF NOT EXISTS checkpoint (id INTEGER PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS past (at INTEGER PRIMARY KEY, state TEXT NOT NULL);
INSERT OR IGNORE INTO checkpoint (id, data) VALUES (1, '{"usage":{},"zone":"Asia/Kolkata"}');
