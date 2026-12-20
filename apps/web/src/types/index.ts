export type SessionType = 'ssh' | 'rdp' | 'vnc';

export type MessageType =
  | 'connected'
  | 'disconnected'
  | 'error'
  | 'input'
  | 'resize';

export interface ConnectionParams {
  host: string;
  port: number;
  user: string;
  password: string;
  type: SessionType;
}
