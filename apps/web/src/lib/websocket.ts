import { SessionType } from "@/types";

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
  private listeners: Map<string, Set<Function>> = new Map();

  constructor(apiUrl: string = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080') {
    this.url = apiUrl.replace('http', 'ws');
  }

  connect(onMessage: (type: string, payload?: Record<string, unknown>) => void) {
    return new Promise<void>((resolve, reject) => {
      try {
        this.ws = new WebSocket(`${this.url}/ws`);

        this.ws.onopen = () => {
          console.log('WebSocket connected');
          this.reconnectAttempts = 0;
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const msg: WebSocketMessage = JSON.parse(event.data);
            onMessage(msg.type, msg.payload);
          } catch (err) {
            console.error('Failed to parse message:', err);
          }
        };

        this.ws.onerror = (err) => {
          console.error('WebSocket error:', err);
          reject(err);
        };

        this.ws.onclose = () => {
          console.log('WebSocket closed');
          this.attemptReconnect(onMessage);
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  private attemptReconnect(onMessage: (type: string, payload?: Record<string, unknown>) => void) {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('Max reconnect attempts reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
    console.log(`Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);

    setTimeout(() => {
      this.connect(onMessage).catch(() => {
        this.attemptReconnect(onMessage);
      });
    }, delay);
  }

  send(type: string, payload?: Record<string, unknown>) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.error('WebSocket is not connected');
      return false;
    }

    const message: WebSocketMessage = { type, payload };
    this.ws.send(JSON.stringify(message));
    return true;
  }

  connectToServer(params: Record<string, unknown>) {
    return this.send('connect', params);
  }

  sendInput(data: string) {
    return this.send('input', { data });
  }

  sendResize(cols: number, rows: number) {
    return this.send('resize', { cols, rows });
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
