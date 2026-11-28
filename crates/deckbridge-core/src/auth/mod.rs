use std::{
    collections::{HashMap, VecDeque},
    net::IpAddr,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use ed25519_dalek::SigningKey;
use rand::{Rng, RngCore, rngs::OsRng};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use crate::error::{CoreError, CoreResult};

pub const PAIRING_TTL_SECS: u64 = 120;
const RATE_WINDOW_SECS: u64 = 60;
const MAX_PAIR_ATTEMPTS_PER_IP: usize = 5;
const MAX_GLOBAL_FAILURES_PER_PIN: usize = 10;

/// Persisted paired device record containing only a salted SHA-256 token hash.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredPairedDevice {
    pub device_id: String,
    pub device_name: String,
    pub token_salt_hex: String,
    pub token_hash_hex: String,
    pub paired_at_ms: u64,
    pub last_seen_ms: u64,
}

/// Host Ed25519 identity keypair used to derive a stable 16-byte fingerprint (`host_fp`).
#[derive(Clone)]
pub struct HostIdentity {
    signing_key: SigningKey,
    pub fingerprint: String,
}

impl HostIdentity {
    pub fn generate() -> Self {
        let mut secret = [0u8; 32];
        OsRng.fill_bytes(&mut secret);
        Self::from_secret_bytes(secret)
    }

    pub fn from_secret_bytes(secret: [u8; 32]) -> Self {
        let signing_key = SigningKey::from_bytes(&secret);
        let pub_bytes = signing_key.verifying_key().to_bytes();
        let digest = Sha256::digest(pub_bytes);
        let fingerprint = hex::encode(&digest[..16]);
        Self {
            signing_key,
            fingerprint,
        }
    }

    pub fn secret_bytes(&self) -> [u8; 32] {
        self.signing_key.to_bytes()
    }
}

#[derive(Debug, Clone)]
pub struct ActivePairing {
    pub pin: String,
    pub created_at: Instant,
    pub expires_at_ms: u64,
    pub failed_attempts: usize,
}

#[derive(Debug, Default)]
pub struct PairingManager {
    active: Option<ActivePairing>,
    ip_attempts: HashMap<IpAddr, VecDeque<Instant>>,
}

impl PairingManager {
    pub fn begin_pairing(&mut self) -> ActivePairing {
        let pin_num: u32 = OsRng.gen_range(0..1_000_000);
        let pin = format!("{pin_num:06}");
        let now_ms = unix_timestamp_ms();
        let expires_at_ms = now_ms + PAIRING_TTL_SECS * 1000;
        let session = ActivePairing {
            pin,
            created_at: Instant::now(),
            expires_at_ms,
            failed_attempts: 0,
        };
        self.active = Some(session.clone());
        session
    }

    pub fn cancel_pairing(&mut self) {
        self.active = None;
    }

    pub fn active_session(&mut self) -> Option<ActivePairing> {
        self.prune_expired();
        self.active.clone()
    }

    pub fn is_pairing_active(&mut self) -> bool {
        self.active_session().is_some()
    }

    pub fn verify_pin_and_consume(
        &mut self,
        source_ip: IpAddr,
        candidate_pin: &str,
    ) -> CoreResult<()> {
        let now = Instant::now();
        let window = Duration::from_secs(RATE_WINDOW_SECS);
        let attempts = self.ip_attempts.entry(source_ip).or_default();
        while let Some(oldest) = attempts.front() {
            if now.duration_since(*oldest) >= window {
                attempts.pop_front();
            } else {
                break;
            }
        }
        if attempts.len() >= MAX_PAIR_ATTEMPTS_PER_IP {
            let oldest = *attempts.front().expect("checked non-empty");
            let remaining = window
                .saturating_sub(now.duration_since(oldest))
                .as_secs()
                .max(1);
            return Err(CoreError::RateLimited {
                retry_after_s: remaining,
            });
        }
        attempts.push_back(now);

        self.prune_expired();
        let Some(active) = self.active.as_mut() else {
            return Err(CoreError::Pairing("pairing_not_active".to_string()));
        };

        let pin_matches = constant_time_str_eq(&active.pin, candidate_pin.trim());
        if !pin_matches {
            active.failed_attempts += 1;
            if active.failed_attempts >= MAX_GLOBAL_FAILURES_PER_PIN {
                self.active = None;
            }
            return Err(CoreError::Pairing("invalid_or_expired_pin".to_string()));
        }

        // Single-use: burn PIN immediately upon success.
        self.active = None;
        Ok(())
    }

    fn prune_expired(&mut self) {
        if let Some(active) = &self.active
            && active.created_at.elapsed() >= Duration::from_secs(PAIRING_TTL_SECS)
        {
            self.active = None;
        }
    }
}

pub fn generate_bearer_token() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

pub fn generate_webhook_secret() -> String {
    let mut bytes = [0u8; 24];
    OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

pub fn hash_token_salted(token: &str) -> (String, String) {
    let mut salt = [0u8; 16];
    OsRng.fill_bytes(&mut salt);
    let mut hasher = Sha256::new();
    hasher.update(salt);
    hasher.update(token.as_bytes());
    let digest = hasher.finalize();
    (hex::encode(salt), hex::encode(digest))
}

pub fn verify_token_salted(token: &str, salt_hex: &str, expected_hash_hex: &str) -> bool {
    let Ok(salt) = hex::decode(salt_hex) else {
        return false;
    };
    let Ok(expected) = hex::decode(expected_hash_hex) else {
        return false;
    };
    let mut hasher = Sha256::new();
    hasher.update(salt);
    hasher.update(token.as_bytes());
    let digest = hasher.finalize();
    digest.as_slice().ct_eq(expected.as_slice()).into()
}

pub fn constant_time_str_eq(a: &str, b: &str) -> bool {
    let a_bytes = a.as_bytes();
    let b_bytes = b.as_bytes();
    if a_bytes.len() != b_bytes.len() {
        return false;
    }
    a_bytes.ct_eq(b_bytes).into()
}

pub fn unix_timestamp_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::Ipv4Addr;

    #[test]
    fn salted_token_verification_succeeds_and_rejects_mismatch() {
        let token = generate_bearer_token();
        let (salt, hash) = hash_token_salted(&token);
        assert!(verify_token_salted(&token, &salt, &hash));
        assert!(!verify_token_salted("wrong-token", &salt, &hash));
    }

    #[test]
    fn pairing_pin_is_single_use_and_rate_limited() {
        let mut mgr = PairingManager::default();
        let ip = IpAddr::V4(Ipv4Addr::new(192, 168, 1, 50));
        let session = mgr.begin_pairing();

        // 4 failed attempts
        for _ in 0..4 {
            let err = mgr.verify_pin_and_consume(ip, "000000").unwrap_err();
            assert!(matches!(err, CoreError::Pairing(_)));
        }

        // 5th attempt with valid pin succeeds and burns PIN
        mgr.verify_pin_and_consume(ip, &session.pin).unwrap();

        // 6th attempt from same IP hits rate limit
        let err = mgr.verify_pin_and_consume(ip, &session.pin).unwrap_err();
        assert!(matches!(err, CoreError::RateLimited { .. }));
    }

    #[test]
    fn host_identity_fingerprint_is_deterministic_from_seed() {
        let a = HostIdentity::from_secret_bytes([7u8; 32]);
        let b = HostIdentity::from_secret_bytes([7u8; 32]);
        assert_eq!(a.fingerprint, b.fingerprint);
        assert_eq!(a.fingerprint.len(), 32);
    }
}
