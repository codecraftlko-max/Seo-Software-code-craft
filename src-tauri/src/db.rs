//! Local SQLite storage. The schema covers all four modules so persistence can
//! be wired incrementally without further migrations during v1.

use std::path::Path;

use rusqlite::Connection;

pub fn initialize(db_path: &Path) -> rusqlite::Result<()> {
    let conn = Connection::open(db_path)?;
    conn.execute_batch(
        r#"
        PRAGMA journal_mode = WAL;

        CREATE TABLE IF NOT EXISTS projects (
            id         INTEGER PRIMARY KEY,
            name       TEXT NOT NULL,
            domain     TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS audits (
            id            INTEGER PRIMARY KEY,
            project_id    INTEGER REFERENCES projects(id),
            start_url     TEXT NOT NULL,
            pages_crawled INTEGER,
            duration_ms   INTEGER,
            created_at    TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS audit_issues (
            id       INTEGER PRIMARY KEY,
            audit_id INTEGER REFERENCES audits(id),
            url      TEXT,
            type     TEXT,
            severity TEXT,
            message  TEXT
        );

        CREATE TABLE IF NOT EXISTS keywords (
            id         INTEGER PRIMARY KEY,
            project_id INTEGER REFERENCES projects(id),
            term       TEXT NOT NULL,
            target_url TEXT
        );

        CREATE TABLE IF NOT EXISTS rankings (
            id         INTEGER PRIMARY KEY,
            keyword_id INTEGER REFERENCES keywords(id),
            position   INTEGER,
            checked_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS backlinks (
            id            INTEGER PRIMARY KEY,
            project_id    INTEGER REFERENCES projects(id),
            source_domain TEXT,
            dr            INTEGER,
            anchor        TEXT,
            target        TEXT,
            status        TEXT,
            first_seen    TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS prospects (
            id         INTEGER PRIMARY KEY,
            project_id INTEGER REFERENCES projects(id),
            site       TEXT,
            contact    TEXT,
            type       TEXT,
            dr         INTEGER,
            status     TEXT DEFAULT 'new',
            notes      TEXT,
            updated_at TEXT DEFAULT (datetime('now'))
        );
        "#,
    )?;
    Ok(())
}
