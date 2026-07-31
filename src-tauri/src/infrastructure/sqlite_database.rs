use std::path::{Path, PathBuf};

use chrono::Utc;
use rusqlite::{params, Connection};

use crate::error::{AppError, AppResult};

const LATEST_SCHEMA_VERSION: i64 = 4;
const BACKUP_FILE_NAME: &str = "flashnote.sqlite3.backup-before-v2.1.0";

/**
 * Single versioned migration entry point. It runs before repositories open so
 * every connection observes the same schema and old databases upgrade once.
 */
pub fn prepare(path: &Path) -> AppResult<()> {
    let connection = Connection::open(path)?;
    connection.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 3000;",
    )?;

    let existing_tables = user_table_count(&connection)?;
    let current_version = schema_version(&connection)?;
    if existing_tables > 0 && current_version < LATEST_SCHEMA_VERSION {
        create_pre_migration_backup(path, &connection)?;
    }

    create_current_tables(&connection)?;
    ensure_column(
        &connection,
        "captures",
        "category",
        "ALTER TABLE captures ADD COLUMN category TEXT NOT NULL DEFAULT 'unclassified'
         CHECK(category IN ('unclassified', 'idea', 'task'))",
    )?;
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_captures_category_created
         ON captures(category, status, created_at DESC)",
        [],
    )?;
    ensure_column(
        &connection,
        "plan_items",
        "description",
        "ALTER TABLE plan_items ADD COLUMN description TEXT NOT NULL DEFAULT ''",
    )?;
    ensure_focus_sources(&connection)?;

    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
             version    INTEGER PRIMARY KEY,
             applied_at INTEGER NOT NULL
         );",
    )?;
    let now = Utc::now().timestamp_millis();
    for version in 1..=LATEST_SCHEMA_VERSION {
        connection.execute(
            "INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (?1, ?2)",
            params![version, now],
        )?;
    }
    Ok(())
}

fn create_current_tables(connection: &Connection) -> AppResult<()> {
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS captures (
             id            TEXT PRIMARY KEY,
             content       TEXT NOT NULL,
             status        TEXT NOT NULL CHECK(status IN ('inbox', 'processed')),
             category      TEXT NOT NULL DEFAULT 'unclassified'
                           CHECK(category IN ('unclassified', 'idea', 'task')),
             created_at    INTEGER NOT NULL,
             updated_at    INTEGER NOT NULL,
             processed_at  INTEGER,
             deleted_at    INTEGER
         );

         CREATE INDEX IF NOT EXISTS idx_captures_visible_created
         ON captures(deleted_at, created_at DESC);

         CREATE INDEX IF NOT EXISTS idx_captures_status_created
         ON captures(status, created_at DESC);

         CREATE TABLE IF NOT EXISTS plan_items (
             id           TEXT PRIMARY KEY,
             title        TEXT NOT NULL,
             description  TEXT NOT NULL DEFAULT '',
             parent_id    TEXT REFERENCES plan_items(id),
             position     INTEGER NOT NULL,
             created_at   INTEGER NOT NULL,
             updated_at   INTEGER NOT NULL,
             completed_at INTEGER,
             deleted_at   INTEGER
         );

         CREATE INDEX IF NOT EXISTS idx_plan_items_parent_position
         ON plan_items(parent_id, position, id);

         CREATE TABLE IF NOT EXISTS tasks (
             id                TEXT PRIMARY KEY,
             title             TEXT NOT NULL,
             source_capture_id TEXT UNIQUE REFERENCES captures(id),
             position          INTEGER NOT NULL,
             created_at        INTEGER NOT NULL,
             updated_at        INTEGER NOT NULL,
             completed_at      INTEGER,
             deleted_at        INTEGER
         );

         CREATE INDEX IF NOT EXISTS idx_tasks_active_position
         ON tasks(deleted_at, completed_at, position, id);

         CREATE TABLE IF NOT EXISTS day_focus_items (
             id           TEXT PRIMARY KEY,
             day          TEXT NOT NULL,
             plan_item_id TEXT REFERENCES plan_items(id),
             task_id      TEXT REFERENCES tasks(id),
             title        TEXT NOT NULL,
             position     INTEGER NOT NULL,
             is_current   INTEGER NOT NULL DEFAULT 0 CHECK(is_current IN (0, 1)),
             created_at   INTEGER NOT NULL,
             updated_at   INTEGER NOT NULL,
             completed_at INTEGER,
             CHECK((plan_item_id IS NOT NULL) <> (task_id IS NOT NULL)),
             UNIQUE(day, plan_item_id),
             UNIQUE(day, task_id)
         );

         CREATE INDEX IF NOT EXISTS idx_day_focus_day_position
         ON day_focus_items(day, position, id);

         CREATE TABLE IF NOT EXISTS daily_notes (
             day        TEXT PRIMARY KEY,
             content    TEXT NOT NULL,
             updated_at INTEGER NOT NULL
         );",
    )?;
    Ok(())
}

fn ensure_focus_sources(connection: &Connection) -> AppResult<()> {
    let task_column_exists = column_exists(connection, "day_focus_items", "task_id")?;
    let plan_is_required = connection.query_row(
        "SELECT COALESCE(MAX(\"notnull\"), 0)
         FROM pragma_table_info('day_focus_items') WHERE name = 'plan_item_id'",
        [],
        |row| row.get::<_, i64>(0),
    )? != 0;
    if task_column_exists && !plan_is_required {
        return Ok(());
    }

    connection.execute_batch(
        "PRAGMA foreign_keys = OFF;
         BEGIN IMMEDIATE;

         CREATE TABLE day_focus_items_v21 (
             id           TEXT PRIMARY KEY,
             day          TEXT NOT NULL,
             plan_item_id TEXT REFERENCES plan_items(id),
             task_id      TEXT REFERENCES tasks(id),
             title        TEXT NOT NULL,
             position     INTEGER NOT NULL,
             is_current   INTEGER NOT NULL DEFAULT 0 CHECK(is_current IN (0, 1)),
             created_at   INTEGER NOT NULL,
             updated_at   INTEGER NOT NULL,
             completed_at INTEGER,
             CHECK((plan_item_id IS NOT NULL) <> (task_id IS NOT NULL)),
             UNIQUE(day, plan_item_id),
             UNIQUE(day, task_id)
         );

         INSERT INTO day_focus_items_v21
         (id, day, plan_item_id, task_id, title, position, is_current,
          created_at, updated_at, completed_at)
         SELECT id, day, plan_item_id, NULL, title, position, is_current,
                created_at, updated_at, completed_at
         FROM day_focus_items;

         DROP TABLE day_focus_items;
         ALTER TABLE day_focus_items_v21 RENAME TO day_focus_items;

         CREATE INDEX idx_day_focus_day_position
         ON day_focus_items(day, position, id);

         COMMIT;
         PRAGMA foreign_keys = ON;",
    )?;
    Ok(())
}

fn ensure_column(connection: &Connection, table: &str, column: &str, sql: &str) -> AppResult<()> {
    if !column_exists(connection, table, column)? {
        connection.execute(sql, [])?;
    }
    Ok(())
}

fn column_exists(connection: &Connection, table: &str, column: &str) -> AppResult<bool> {
    Ok(connection.query_row(
        "SELECT EXISTS(
             SELECT 1 FROM pragma_table_info(?1) WHERE name = ?2
         )",
        params![table, column],
        |row| row.get::<_, i64>(0),
    )? != 0)
}

fn user_table_count(connection: &Connection) -> AppResult<i64> {
    Ok(connection.query_row(
        "SELECT COUNT(*) FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
        [],
        |row| row.get(0),
    )?)
}

fn schema_version(connection: &Connection) -> AppResult<i64> {
    let exists = connection.query_row(
        "SELECT EXISTS(
             SELECT 1 FROM sqlite_master
             WHERE type = 'table' AND name = 'schema_migrations'
         )",
        [],
        |row| row.get::<_, i64>(0),
    )? != 0;
    if !exists {
        return Ok(0);
    }
    Ok(connection.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )?)
}

fn create_pre_migration_backup(path: &Path, connection: &Connection) -> AppResult<()> {
    let Some(directory) = path.parent() else {
        return Ok(());
    };
    let backup_path: PathBuf = directory.join(BACKUP_FILE_NAME);
    if backup_path.exists() {
        return Ok(());
    }
    let backup = backup_path
        .to_str()
        .ok_or_else(|| AppError::Platform("数据库备份路径无效".into()))?;
    connection
        .execute("VACUUM INTO ?1", [backup])
        .map_err(AppError::Storage)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn v20_database_is_backed_up_and_migrated_without_data_loss() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("flashnote.sqlite3");
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE captures (
                     id TEXT PRIMARY KEY, content TEXT NOT NULL,
                     status TEXT NOT NULL, created_at INTEGER NOT NULL,
                     updated_at INTEGER NOT NULL, processed_at INTEGER, deleted_at INTEGER
                 );
                 INSERT INTO captures VALUES
                 ('capture-1', '保留旧灵感', 'inbox', 1, 1, NULL, NULL);

                 CREATE TABLE plan_items (
                     id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
                     parent_id TEXT, position INTEGER NOT NULL, created_at INTEGER NOT NULL,
                     updated_at INTEGER NOT NULL, completed_at INTEGER, deleted_at INTEGER
                 );
                 INSERT INTO plan_items VALUES
                 ('plan-1', '保留旧计划', '', NULL, 1, 1, 1, NULL, NULL);

                 CREATE TABLE day_focus_items (
                     id TEXT PRIMARY KEY, day TEXT NOT NULL, plan_item_id TEXT NOT NULL,
                     title TEXT NOT NULL, position INTEGER NOT NULL, is_current INTEGER NOT NULL,
                     created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
                     completed_at INTEGER, UNIQUE(day, plan_item_id)
                 );
                 INSERT INTO day_focus_items VALUES
                 ('focus-1', '2026-07-31', 'plan-1', '保留旧计划', 1, 1, 1, 1, NULL);

                 CREATE TABLE daily_notes (
                     day TEXT PRIMARY KEY, content TEXT NOT NULL, updated_at INTEGER NOT NULL
                 );",
            )
            .unwrap();
        drop(connection);

        prepare(&path).unwrap();

        assert!(directory.path().join(BACKUP_FILE_NAME).exists());
        let migrated = Connection::open(&path).unwrap();
        let category: String = migrated
            .query_row(
                "SELECT category FROM captures WHERE id = 'capture-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(category, "unclassified");
        let focus: (Option<String>, Option<String>) = migrated
            .query_row(
                "SELECT plan_item_id, task_id FROM day_focus_items WHERE id = 'focus-1'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(focus, (Some("plan-1".into()), None));
        let version: i64 = migrated
            .query_row("SELECT MAX(version) FROM schema_migrations", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(version, LATEST_SCHEMA_VERSION);
    }
}
