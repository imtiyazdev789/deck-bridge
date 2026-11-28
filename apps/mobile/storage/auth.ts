import * as SecureStore from "expo-secure-store";

const CREDENTIALS_KEY = "deckbridge_credentials_v2";

export interface StoredCredentials {
  host: string;
  port: number;
  hostName: string;
  hostFp: string;
  deviceId: string;
  deviceName: string;
  token: string;
  useUsbAdb: boolean;
}

export async function saveCredentials(creds: StoredCredentials): Promise<void> {
  await SecureStore.setItemAsync(CREDENTIALS_KEY, JSON.stringify(creds));
}

export async function loadCredentials(): Promise<StoredCredentials | null> {
  const raw = await SecureStore.getItemAsync(CREDENTIALS_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredCredentials;
  } catch {
    return null;
  }
}

export async function clearCredentials(): Promise<void> {
  await SecureStore.deleteItemAsync(CREDENTIALS_KEY);
}
