use thiserror::Error;

pub type CoreResult<T> = Result<T, CoreError>;

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("invalid configuration: {0}")]
    InvalidConfig(String),

    #[error("server already running")]
    AlreadyRunning,

    #[error("server not running")]
    NotRunning,

    #[error("bind failed on {addr}: {source}")]
    BindFailed {
        addr: String,
        #[source]
        source: std::io::Error,
    },

    #[error("action not found in allowlist: {0}")]
    ActionNotFound(String),

    #[error("action validation error: {0}")]
    ActionValidation(String),

    #[error("platform adapter error: {0}")]
    Adapter(String),

    #[error("pairing error: {0}")]
    Pairing(String),

    #[error("rate limit exceeded (retry in {retry_after_s}s)")]
    RateLimited { retry_after_s: u64 },

    #[error("adb error: {0}")]
    Adb(String),

    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}
