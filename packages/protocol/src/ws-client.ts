import type {
  ActionParams,
  AndroidThermalStatus,
  ClientMessage,
  ServerMessage,
} from "./generated";

export type ConnectionStatus =
  | "disconnected"
  | "connecting"
  | "authenticating"
  | "connected"
  | "revoked"
  | "error";

export interface WsClientConfig {
  deviceId: string;
  token: string;
  appVersion: string;
  protocolVersion: number;
  expectedHostFp?: string;
}

export interface DeviceHealthPayload {
  battery_pct: number;
  is_charging: boolean;
  temp_celsius: number | null;
  thermal_status: AndroidThermalStatus | null;
}

export interface ActionResultPayload {
  request_id: string;
  ok: boolean;
  error: string | null;
}

/**
 * Validates that a cleartext `ws://` or `http://` host resolves strictly to
 * loopback (`127.0.0.1` / `localhost`) or RFC1918 / link-local LAN space.
 */
export function isPrivateOrLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  if (normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1") {
    return true;
  }

  const ipv4Parts = normalized.split(".");
  if (ipv4Parts.length !== 4) {
    return false;
  }

  const octets = ipv4Parts.map((part) => Number(part));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }

  const [a, b] = octets;
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  if (a === 127) return true; // 127.0.0.0/8
  return false;
}

export function assertSafeLanTarget(host: string, useTls = false): void {
  if (!useTls && !isPrivateOrLoopbackHost(host)) {
    throw new Error(
      `Refusing cleartext connection to non-private host "${host}". Use a LAN RFC1918 IP or 127.0.0.1.`,
    );
  }
}

interface PendingAction {
  resolve: (result: ActionResultPayload) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class DeckBridgeWsClient {
  private ws: WebSocket | null = null;
  private status: ConnectionStatus = "disconnected";
  private url: string | null = null;
  private auth: WsClientConfig | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pingSeq = 0;
  private lastPongAt = 0;
  private manualClose = false;
  private reqCounter = 0;
  private readonly pending = new Map<string, PendingAction>();
  private readonly messageListeners = new Set<(msg: ServerMessage) => void>();
  private readonly statusListeners = new Set<(status: ConnectionStatus, detail?: string) => void>();
  private readonly latencyListeners = new Set<(rttMs: number) => void>();
  private readonly pingSentAt = new Map<number, number>();

  onMessage(listener: (msg: ServerMessage) => void): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onStatusChange(listener: (status: ConnectionStatus, detail?: string) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  onLatency(listener: (rttMs: number) => void): () => void {
    this.latencyListeners.add(listener);
    return () => this.latencyListeners.delete(listener);
  }

  connect(host: string, port: number, auth: WsClientConfig, useTls = false): void {
    assertSafeLanTarget(host, useTls);
    const scheme = useTls ? "wss" : "ws";
    this.url = `${scheme}://${host}:${port}/ws`;
    this.auth = auth;
    this.manualClose = false;
    this.reconnectAttempt = 0;
    this.openSocket();
  }

  disconnect(): void {
    this.manualClose = true;
    this.clearTimers();
    for (const [id, item] of this.pending) {
      clearTimeout(item.timer);
      item.reject(new Error("WebSocket disconnected"));
      this.pending.delete(id);
    }
    if (this.ws) {
      this.ws.close(1000, "client_disconnect");
      this.ws = null;
    }
    this.setStatus("disconnected");
  }

  sendRaw(msg: ClientMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error("WebSocket is not connected");
    }
    this.ws.send(JSON.stringify(msg));
  }

  invokeAction(actionId: string, params?: ActionParams): Promise<ActionResultPayload> {
    this.reqCounter += 1;
    const requestId = `req-${Date.now()}-${this.reqCounter}`;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`Action ${actionId} timed out`));
      }, 10_000);

      this.pending.set(requestId, { resolve, reject, timer });

      try {
        this.sendRaw({
          type: "action_invoke",
          request_id: requestId,
          action_id: actionId,
          params: params ?? null,
        });
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(requestId);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  sendDeviceHealth(health: DeviceHealthPayload): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.sendRaw({
      type: "device_health",
      ...health,
    });
  }

  respondApproval(approvalId: string, approved: boolean): void {
    this.sendRaw({
      type: "approval_response",
      approval_id: approvalId,
      approved,
    });
  }

  private openSocket(): void {
    if (!this.url || !this.auth) return;
    this.clearTimers();
    this.setStatus("connecting");

    const socket = new WebSocket(this.url);
    this.ws = socket;

    socket.onopen = () => {
      if (!this.auth) return;
      this.setStatus("authenticating");
      this.lastPongAt = Date.now();
      this.sendRaw({
        type: "auth_hello",
        device_id: this.auth.deviceId,
        token: this.auth.token,
        app_version: this.auth.appVersion,
        protocol_version: this.auth.protocolVersion,
      });
    };

    socket.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      let parsed: ServerMessage;
      try {
        parsed = JSON.parse(event.data) as ServerMessage;
      } catch {
        return;
      }

      this.lastPongAt = Date.now();

      if (parsed.type === "auth_ok") {
        if (this.auth?.expectedHostFp && parsed.host_fp !== this.auth.expectedHostFp) {
          this.manualClose = true;
          socket.close(4001, "host_fingerprint_mismatch");
          this.setStatus("error", "Host fingerprint mismatch");
          return;
        }
        this.reconnectAttempt = 0;
        this.setStatus("connected");
        this.startKeepalive();
      } else if (parsed.type === "auth_error") {
        if (parsed.code === "device_revoked") {
          this.manualClose = true;
          this.setStatus("revoked", parsed.message);
        } else {
          this.setStatus("error", parsed.message);
        }
      } else if (parsed.type === "action_result") {
        const entry = this.pending.get(parsed.request_id);
        if (entry) {
          clearTimeout(entry.timer);
          this.pending.delete(parsed.request_id);
          entry.resolve({
            request_id: parsed.request_id,
            ok: parsed.ok,
            error: parsed.error,
          });
        }
      } else if (parsed.type === "pong") {
        const sentAt = this.pingSentAt.get(parsed.seq);
        if (sentAt !== undefined) {
          this.pingSentAt.delete(parsed.seq);
          const rtt = Math.max(0, Date.now() - sentAt);
          for (const listener of this.latencyListeners) {
            listener(rtt);
          }
        }
      }

      for (const listener of this.messageListeners) {
        listener(parsed);
      }
    };

    socket.onclose = (ev) => {
      this.clearTimers();
      if (ev.code === 4003) {
        this.manualClose = true;
        this.setStatus("revoked", "Device access revoked on desktop");
        return;
      }
      if (ev.code === 4001) {
        this.manualClose = true;
        this.setStatus("error", "Authentication rejected (re-pair required)");
        return;
      }
      if (ev.code === 4004) {
        this.manualClose = true;
        this.setStatus("error", "Protocol version mismatch");
        return;
      }

      if (!this.manualClose) {
        this.setStatus("disconnected");
        this.scheduleReconnect();
      }
    };

    socket.onerror = () => {
      // Handled via onclose reconnect path.
    };
  }

  private startKeepalive(): void {
    this.pingTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastPongAt > 45_000) {
        this.ws.close(4002, "keepalive_timeout");
        return;
      }
      this.pingSeq += 1;
      this.pingSentAt.set(this.pingSeq, Date.now());
      try {
        this.sendRaw({ type: "ping", seq: this.pingSeq });
      } catch {
        // Ignore transient send failures.
      }
    }, 15_000);
  }

  private scheduleReconnect(): void {
    if (this.manualClose || !this.url) return;
    const delayMs = Math.min(15_000, 1_000 * 2 ** Math.min(this.reconnectAttempt, 4));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => this.openSocket(), delayMs);
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private setStatus(status: ConnectionStatus, detail?: string): void {
    this.status = status;
    for (const listener of this.statusListeners) {
      listener(status, detail);
    }
  }
}
