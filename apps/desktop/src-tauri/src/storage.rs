use deckbridge_core::auth::{HostIdentity, StoredPairedDevice, generate_webhook_secret};
use deckbridge_protocol::{ActionDefinition, AppSettings, DeckLayout};
use keyring::Entry;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tauri_plugin_store::StoreExt;

const STORE_FILE: &str = "deckbridge-state.json";
const KEYRING_SERVICE: &str = "dev.deckbridge.desktop";
const KEYRING_IDENTITY_USER: &str = "host-identity-seed";
const KEYRING_WEBHOOK_USER: &str = "webhook-secret";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PersistedState {
    pub settings: AppSettings,
    pub paired_devices: Vec<StoredPairedDevice>,
    pub layout: Option<DeckLayout>,
    pub actions: Option<Vec<ActionDefinition>>,
    #[serde(default)]
    pub fallback_identity_hex: Option<String>,
    #[serde(default)]
    pub fallback_webhook_secret: Option<String>,
}

pub fn load_persisted_state(app: &AppHandle) -> PersistedState {
    let Ok(store) = app.store(STORE_FILE) else {
        return PersistedState::default();
    };
    let Some(val) = store.get("state") else {
        return PersistedState::default();
    };
    serde_json::from_value(val).unwrap_or_default()
}

pub fn save_persisted_state(app: &AppHandle, state: &PersistedState) {
    if let Ok(store) = app.store(STORE_FILE)
        && let Ok(val) = serde_json::to_value(state)
    {
        store.set("state", val);
        let _ = store.save();
    }
}

pub fn load_or_create_host_identity(
    app: &AppHandle,
    persisted: &mut PersistedState,
) -> HostIdentity {
    if let Ok(entry) = Entry::new(KEYRING_SERVICE, KEYRING_IDENTITY_USER) {
        if let Ok(secret_hex) = entry.get_password()
            && let Ok(bytes) = hex::decode(secret_hex.trim())
            && bytes.len() == 32
        {
            let mut arr = [0u8; 32];
            arr.copy_from_slice(&bytes);
            return HostIdentity::from_secret_bytes(arr);
        }
        let generated = HostIdentity::generate();
        let hex_seed = hex::encode(generated.secret_bytes());
        if entry.set_password(&hex_seed).is_ok() {
            return generated;
        }
    }

    if let Some(hex_seed) = &persisted.fallback_identity_hex
        && let Ok(bytes) = hex::decode(hex_seed.trim())
        && bytes.len() == 32
    {
        let mut arr = [0u8; 32];
        arr.copy_from_slice(&bytes);
        return HostIdentity::from_secret_bytes(arr);
    }

    let generated = HostIdentity::generate();
    persisted.fallback_identity_hex = Some(hex::encode(generated.secret_bytes()));
    save_persisted_state(app, persisted);
    generated
}

pub fn load_or_create_webhook_secret(app: &AppHandle, persisted: &mut PersistedState) -> String {
    if let Ok(entry) = Entry::new(KEYRING_SERVICE, KEYRING_WEBHOOK_USER) {
        if let Ok(secret) = entry.get_password()
            && !secret.trim().is_empty()
        {
            return secret;
        }
        let generated = generate_webhook_secret();
        if entry.set_password(&generated).is_ok() {
            return generated;
        }
    }

    if let Some(secret) = &persisted.fallback_webhook_secret
        && !secret.trim().is_empty()
    {
        return secret.clone();
    }

    let generated = generate_webhook_secret();
    persisted.fallback_webhook_secret = Some(generated.clone());
    save_persisted_state(app, persisted);
    generated
}

pub fn persist_webhook_secret(app: &AppHandle, secret: &str) {
    if let Ok(entry) = Entry::new(KEYRING_SERVICE, KEYRING_WEBHOOK_USER)
        && entry.set_password(secret).is_ok()
    {
        return;
    }
    let mut state = load_persisted_state(app);
    state.fallback_webhook_secret = Some(secret.to_string());
    save_persisted_state(app, &state);
}
