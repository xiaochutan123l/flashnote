use std::sync::Arc;

use chrono::{Local, Utc};
use uuid::Uuid;

use crate::{
    application::ports::{CaptureRepository, TaskRepository},
    domain::task::{normalize_title, Task, TaskFilter},
    error::{AppError, AppResult},
};

/** Coordinates lightweight Todo workflows without coupling them to plan trees. */
#[derive(Clone)]
pub struct TaskService {
    repository: Arc<dyn TaskRepository>,
    captures: Arc<dyn CaptureRepository>,
}

impl TaskService {
    pub fn new(repository: Arc<dyn TaskRepository>, captures: Arc<dyn CaptureRepository>) -> Self {
        Self {
            repository,
            captures,
        }
    }

    pub fn create(&self, title: &str) -> AppResult<Task> {
        let now = Utc::now().timestamp_millis();
        let task = Task {
            id: Uuid::new_v4().to_string(),
            title: normalize_title(title).map_err(AppError::Validation)?,
            source_capture_id: None,
            position: now,
            created_at: now,
            updated_at: now,
            completed_at: None,
        };
        self.repository.insert(&task)?;
        Ok(task)
    }

    pub fn create_from_capture(&self, capture_id: &str) -> AppResult<Task> {
        let capture = self
            .captures
            .get(capture_id, false)?
            .ok_or(AppError::NotFound)?;
        if capture.status != crate::domain::capture::CaptureStatus::Inbox {
            return Err(AppError::Validation("只能整理未处理记录".into()));
        }
        let now = Utc::now().timestamp_millis();
        let task = Task {
            id: Uuid::new_v4().to_string(),
            title: normalize_title(&capture.content).map_err(AppError::Validation)?,
            source_capture_id: Some(capture.id.clone()),
            position: now,
            created_at: now,
            updated_at: now,
            completed_at: None,
        };
        self.repository.insert_from_capture(&task, &capture.id)?;
        Ok(task)
    }

    pub fn list(&self, filter: TaskFilter) -> AppResult<Vec<Task>> {
        self.repository.list(filter)
    }

    pub fn update(&self, id: &str, title: &str) -> AppResult<Task> {
        self.required(id, false)?;
        let title = normalize_title(title).map_err(AppError::Validation)?;
        let day = Local::now().date_naive().format("%Y-%m-%d").to_string();
        self.repository
            .update_title(id, &title, Utc::now().timestamp_millis(), &day)?;
        self.required(id, false)
    }

    pub fn set_completed(&self, id: &str, completed: bool) -> AppResult<Task> {
        self.required(id, false)?;
        let now = Utc::now().timestamp_millis();
        let day = Local::now().date_naive().format("%Y-%m-%d").to_string();
        self.repository
            .set_completed(id, completed.then_some(now), now, &day)?;
        self.required(id, false)
    }

    pub fn delete(&self, id: &str) -> AppResult<()> {
        self.required(id, false)?;
        self.repository
            .soft_delete(id, Utc::now().timestamp_millis())
    }

    pub fn restore(&self, id: &str) -> AppResult<Task> {
        self.required(id, true)?;
        self.repository.restore(id, Utc::now().timestamp_millis())?;
        self.required(id, false)
    }

    pub fn undo_conversion(&self, id: &str) -> AppResult<()> {
        let task = self.required(id, false)?;
        if task.source_capture_id.is_none() {
            return Err(AppError::Validation("这条 Todo 不是由随想转换而来".into()));
        }
        self.repository
            .undo_conversion(id, Utc::now().timestamp_millis())
    }

    fn required(&self, id: &str, include_deleted: bool) -> AppResult<Task> {
        self.repository
            .get(id, include_deleted)?
            .ok_or(AppError::NotFound)
    }
}
