use serde::{Deserialize, Serialize};

pub const TASK_TITLE_LIMIT: usize = 500;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TaskFilter {
    All,
    Active,
    Completed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    pub source_capture_id: Option<String>,
    pub position: i64,
    pub created_at: i64,
    pub updated_at: i64,
    pub completed_at: Option<i64>,
}

pub fn normalize_title(title: &str) -> Result<String, String> {
    let normalized = title.split_whitespace().collect::<Vec<_>>().join(" ");
    if normalized.is_empty() {
        return Err("请输入 Todo 内容".into());
    }
    if normalized.chars().count() > TASK_TITLE_LIMIT {
        return Err(format!("Todo 不能超过 {TASK_TITLE_LIMIT} 个字符"));
    }
    Ok(normalized)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn task_title_is_normalized() {
        assert_eq!(normalize_title("  回复   邮件 ").unwrap(), "回复 邮件");
        assert!(normalize_title(" \n ").is_err());
    }
}
