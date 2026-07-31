use std::{
    path::Path,
    sync::{Mutex, MutexGuard},
};

use rusqlite::{params, Connection, OptionalExtension, Row};

use crate::{
    application::ports::TaskRepository,
    domain::task::{Task, TaskFilter},
    error::{AppError, AppResult},
};

/** SQLite persistence for lightweight Todo items and capture conversion transactions. */
pub struct SqliteTaskRepository {
    connection: Mutex<Connection>,
}

impl SqliteTaskRepository {
    pub fn open(path: &Path) -> AppResult<Self> {
        let connection = Connection::open(path)?;
        connection.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 3000;",
        )?;
        Ok(Self {
            connection: Mutex::new(connection),
        })
    }

    fn connection(&self) -> AppResult<MutexGuard<'_, Connection>> {
        self.connection
            .lock()
            .map_err(|_| AppError::Platform("数据库连接锁已损坏".into()))
    }

    fn map_task(row: &Row<'_>) -> rusqlite::Result<Task> {
        Ok(Task {
            id: row.get("id")?,
            title: row.get("title")?,
            source_capture_id: row.get("source_capture_id")?,
            position: row.get("position")?,
            created_at: row.get("created_at")?,
            updated_at: row.get("updated_at")?,
            completed_at: row.get("completed_at")?,
        })
    }
}

impl TaskRepository for SqliteTaskRepository {
    fn insert(&self, task: &Task) -> AppResult<()> {
        self.connection()?.execute(
            "INSERT INTO tasks
             (id, title, source_capture_id, position, created_at, updated_at, completed_at, deleted_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL)",
            params![
                task.id,
                task.title,
                task.source_capture_id,
                task.position,
                task.created_at,
                task.updated_at,
                task.completed_at
            ],
        )?;
        Ok(())
    }

    fn insert_from_capture(&self, task: &Task, capture_id: &str) -> AppResult<()> {
        let mut connection = self.connection()?;
        let transaction = connection.transaction()?;
        let updated = transaction.execute(
            "UPDATE captures
             SET category = 'task', status = 'processed',
                 processed_at = ?2, updated_at = ?2
             WHERE id = ?1 AND deleted_at IS NULL AND status = 'inbox'",
            params![capture_id, task.updated_at],
        )?;
        if updated != 1 {
            return Err(AppError::Validation("这条记录已经被整理".into()));
        }
        transaction.execute(
            "INSERT INTO tasks
             (id, title, source_capture_id, position, created_at, updated_at, completed_at, deleted_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL)",
            params![
                task.id,
                task.title,
                capture_id,
                task.position,
                task.created_at,
                task.updated_at,
                task.completed_at
            ],
        )?;
        transaction.commit()?;
        Ok(())
    }

    fn list(&self, filter: TaskFilter) -> AppResult<Vec<Task>> {
        let connection = self.connection()?;
        let clause = match filter {
            TaskFilter::All => "",
            TaskFilter::Active => " AND completed_at IS NULL",
            TaskFilter::Completed => " AND completed_at IS NOT NULL",
        };
        let sql = format!(
            "SELECT id, title, source_capture_id, position, created_at, updated_at, completed_at
             FROM tasks WHERE deleted_at IS NULL{clause}
             ORDER BY CASE WHEN completed_at IS NULL THEN 0 ELSE 1 END, position, id"
        );
        let mut statement = connection.prepare(&sql)?;
        let tasks = statement
            .query_map([], Self::map_task)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(tasks)
    }

    fn get(&self, id: &str, include_deleted: bool) -> AppResult<Option<Task>> {
        let deleted_clause = if include_deleted {
            ""
        } else {
            " AND deleted_at IS NULL"
        };
        let sql = format!(
            "SELECT id, title, source_capture_id, position, created_at, updated_at, completed_at
             FROM tasks WHERE id = ?1{deleted_clause}"
        );
        Ok(self
            .connection()?
            .query_row(&sql, [id], Self::map_task)
            .optional()?)
    }

    fn update_title(
        &self,
        id: &str,
        title: &str,
        updated_at: i64,
        current_day: &str,
    ) -> AppResult<()> {
        let mut connection = self.connection()?;
        let transaction = connection.transaction()?;
        transaction.execute(
            "UPDATE tasks SET title = ?2, updated_at = ?3
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id, title, updated_at],
        )?;
        transaction.execute(
            "UPDATE day_focus_items SET title = ?2, updated_at = ?3
             WHERE task_id = ?1 AND day = ?4",
            params![id, title, updated_at, current_day],
        )?;
        transaction.commit()?;
        Ok(())
    }

    fn set_completed(
        &self,
        id: &str,
        completed_at: Option<i64>,
        updated_at: i64,
        current_day: &str,
    ) -> AppResult<()> {
        let mut connection = self.connection()?;
        let transaction = connection.transaction()?;
        transaction.execute(
            "UPDATE tasks SET completed_at = ?2, updated_at = ?3
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id, completed_at, updated_at],
        )?;
        transaction.execute(
            "UPDATE day_focus_items
             SET completed_at = ?2,
                 is_current = CASE WHEN ?2 IS NULL THEN is_current ELSE 0 END,
                 updated_at = ?3
             WHERE task_id = ?1 AND day = ?4",
            params![id, completed_at, updated_at, current_day],
        )?;
        transaction.commit()?;
        Ok(())
    }

    fn soft_delete(&self, id: &str, deleted_at: i64) -> AppResult<()> {
        self.connection()?.execute(
            "UPDATE tasks SET deleted_at = ?2, updated_at = ?2
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id, deleted_at],
        )?;
        Ok(())
    }

    fn restore(&self, id: &str, updated_at: i64) -> AppResult<()> {
        self.connection()?.execute(
            "UPDATE tasks SET deleted_at = NULL, updated_at = ?2 WHERE id = ?1",
            params![id, updated_at],
        )?;
        Ok(())
    }

    fn undo_conversion(&self, id: &str, updated_at: i64) -> AppResult<()> {
        let mut connection = self.connection()?;
        let transaction = connection.transaction()?;
        let capture_id: Option<String> = transaction
            .query_row(
                "SELECT source_capture_id FROM tasks
                 WHERE id = ?1 AND deleted_at IS NULL",
                [id],
                |row| row.get(0),
            )
            .optional()?
            .flatten();
        let capture_id = capture_id.ok_or(AppError::NotFound)?;
        transaction.execute("DELETE FROM tasks WHERE id = ?1", [id])?;
        transaction.execute(
            "UPDATE captures
             SET category = 'unclassified', status = 'inbox',
                 processed_at = NULL, updated_at = ?2
             WHERE id = ?1 AND deleted_at IS NULL",
            params![capture_id, updated_at],
        )?;
        transaction.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        application::{
            capture_service::CaptureService, planning_service::PlanningService,
            task_service::TaskService,
        },
        domain::capture::{CaptureCategory, CaptureStatus},
        infrastructure::{
            sqlite_capture_repository::SqliteCaptureRepository, sqlite_database,
            sqlite_planning_repository::SqlitePlanningRepository,
        },
    };
    use chrono::Local;
    use std::sync::Arc;
    use tempfile::tempdir;

    #[test]
    fn capture_conversion_and_undo_are_atomic() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("flashnote.sqlite3");
        sqlite_database::prepare(&path).unwrap();
        let captures = Arc::new(SqliteCaptureRepository::open(&path).unwrap());
        let tasks = Arc::new(SqliteTaskRepository::open(&path).unwrap());
        let capture_service = CaptureService::new(captures.clone());
        let task_service = TaskService::new(tasks, captures);

        let capture = capture_service.create("整理发布说明").unwrap();
        let task = task_service.create_from_capture(&capture.id).unwrap();
        let converted = capture_service
            .list(crate::domain::capture::CaptureFilter::All)
            .unwrap()
            .into_iter()
            .next()
            .unwrap();
        assert_eq!(converted.status, CaptureStatus::Processed);
        assert_eq!(converted.category, CaptureCategory::Task);

        task_service.undo_conversion(&task.id).unwrap();
        let restored = capture_service
            .list(crate::domain::capture::CaptureFilter::Unclassified)
            .unwrap();
        assert_eq!(restored.len(), 1);
        assert!(task_service.list(TaskFilter::All).unwrap().is_empty());
    }

    #[test]
    fn completing_task_updates_todays_focus_item() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("flashnote.sqlite3");
        sqlite_database::prepare(&path).unwrap();
        let captures = Arc::new(SqliteCaptureRepository::open(&path).unwrap());
        let tasks = Arc::new(SqliteTaskRepository::open(&path).unwrap());
        let task_service = TaskService::new(tasks.clone(), captures);
        let planning = PlanningService::new(
            Arc::new(SqlitePlanningRepository::open(&path).unwrap()),
            tasks,
        );
        let task = task_service.create("回复合作邮件").unwrap();
        let day = Local::now().date_naive().format("%Y-%m-%d").to_string();
        planning.add_task_to_day(&task.id, &day).unwrap();

        task_service.set_completed(&task.id, true).unwrap();

        let focus = planning.list_focus_items(&day).unwrap();
        assert!(focus[0].completed_at.is_some());
        assert_eq!(focus[0].task_id.as_deref(), Some(task.id.as_str()));
    }
}
