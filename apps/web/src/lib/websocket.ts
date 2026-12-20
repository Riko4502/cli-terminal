export interface WebSocketMessage {
  type: string;
  payload?: Record<string, unknown>;
}

export class TerminalWebSocket {
  private ws: WebSocket | null = null;
  private url: string;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;

  constructor(apiUrl: string = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080") {
    this.url = apiUrl.replace("http", "ws");
  }

  connect(onMessage: (type: string, payload?: Record<string, unknown>) => void) {
    return new Promise<void>((resolve, reject) => {
      try {
        this.ws = new WebSocket(`${this.url}/ws`);

        this.ws.onopen = () => {
          this.reconnectAttempts = 0;
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const msg: WebSocketMessage = JSON.parse(event.data);
            onMessage(msg.type, msg.payload);
          } catch (_err) {}
        };

        this.ws.onerror = (err) => {
          reject(err);
        };

        this.ws.onclose = () => {
          this.attemptReconnect(onMessage);
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  private attemptReconnect(onMessage: (type: string, payload?: Record<string, unknown>) => void) {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * 2 ** (this.reconnectAttempts - 1);

    setTimeout(() => {
      this.connect(onMessage).catch(() => {
        this.attemptReconnect(onMessage);
      });
    }, delay);
  }

  send(type: string, payload?: Record<string, unknown>) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }

    const message: WebSocketMessage = { type, payload };
    this.ws.send(JSON.stringify(message));
    return true;
  }

  connectToServer(params: Record<string, unknown>) {
    return this.send("connect", params);
  }

  sendInput(data: string) {
    return this.send("input", { data });
  }

  sendResize(cols: number, rows: number) {
    return this.send("resize", { cols, rows });
  }

  disconnect() {
    this.reconnectAttempts = this.maxReconnectAttempts;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  get isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}
