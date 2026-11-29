use std::{
    io::ErrorKind,
    process::Command,
    time::{Duration, Instant},
};

use deckbridge_protocol::{DockerContainerInfo, DockerOp};
use serde_json::Value;

use crate::error::{CoreError, CoreResult};

pub struct DockerMonitor {
    missing_until: Option<Instant>,
}

impl Default for DockerMonitor {
    fn default() -> Self {
        Self {
            missing_until: None,
        }
    }
}

impl DockerMonitor {
    pub fn sample(&mut self) -> Vec<DockerContainerInfo> {
        if let Some(until) = self.missing_until
            && Instant::now() < until
        {
            return vec![];
        }

        let output = match Command::new("docker")
            .args(["ps", "-a", "--format", "{{json .}}"])
            .output()
        {
            Ok(out) => {
                self.missing_until = None;
                out
            }
            Err(err) if err.kind() == ErrorKind::NotFound => {
                self.missing_until = Some(Instant::now() + Duration::from_secs(60));
                return vec![];
            }
            Err(_) => {
                self.missing_until = Some(Instant::now() + Duration::from_secs(15));
                return vec![];
            }
        };

        if !output.status.success() {
            return vec![];
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        parse_docker_ps_lines(&stdout)
    }
}

pub(crate) fn parse_docker_ps_lines(stdout: &str) -> Vec<DockerContainerInfo> {
    let mut list = Vec::new();
    for line in stdout.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(val) = serde_json::from_str::<Value>(trimmed) else {
            continue;
        };
        let id = val
            .get("ID")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .trim()
            .to_string();
        let name = val
            .get("Names")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .trim()
            .to_string();
        if id.is_empty() || name.is_empty() {
            continue;
        }
        let image = val
            .get("Image")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .trim()
            .to_string();
        let state = val
            .get("State")
            .and_then(|v| v.as_str())
            .unwrap_or("unknown")
            .trim()
            .to_ascii_lowercase();
        let status = val
            .get("Status")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .trim()
            .to_string();

        list.push(DockerContainerInfo {
            id,
            name,
            image,
            state,
            status,
        });
        if list.len() >= 12 {
            break;
        }
    }
    list
}

fn validate_container_id(container_id: &str) -> CoreResult<&str> {
    let trimmed = container_id.trim();
    let valid = !trimmed.is_empty()
        && trimmed.len() <= 64
        && !trimmed.starts_with('-')
        && trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.');
    if !valid {
        return Err(CoreError::ActionValidation(
            "Invalid Docker container identifier".to_string(),
        ));
    }
    Ok(trimmed)
}

pub fn control_docker_container(container_id: &str, op: DockerOp) -> CoreResult<String> {
    let id = validate_container_id(container_id)?;
    let verb = match op {
        DockerOp::Start => "start",
        DockerOp::Stop => "stop",
        DockerOp::Restart => "restart",
    };

    let output = Command::new("docker")
        .args([verb, id])
        .output()
        .map_err(|e| CoreError::Adapter(format!("Docker CLI unavailable: {e}")))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(CoreError::Adapter(format!("Docker {verb} failed: {err}")));
    }

    Ok(format!("Container {verb}ed"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_docker_json_lines_and_validates_ids() {
        let raw = concat!(
            r#"{"ID":"a1b2c3d4e5f6","Names":"postgres-dev","Image":"postgres:16","State":"running","Status":"Up 2 hours"}"#,
            "\n",
            r#"{"ID":"f6e5d4c3b2a1","Names":"redis-cache","Image":"redis:7","State":"exited","Status":"Exited (0) 10m ago"}"#,
            "\n"
        );
        let parsed = parse_docker_ps_lines(raw);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].name, "postgres-dev");
        assert_eq!(parsed[0].state, "running");
        assert_eq!(parsed[1].name, "redis-cache");
        assert_eq!(parsed[1].state, "exited");

        assert!(validate_container_id("a1b2c3d4e5f6").is_ok());
        assert!(validate_container_id("--rm").is_err());
        assert!(validate_container_id("abc; rm -rf").is_err());
    }
}
