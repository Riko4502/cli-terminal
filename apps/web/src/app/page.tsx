'use client';

import { useState, useCallback } from 'react';
import { Terminal } from '@/components/Terminal';
import { ConnectionForm } from '@/components/ConnectionForm';
import { TerminalWebSocket } from '@/lib/websocket';

type ViewMode = 'form' | 'terminal' | 'rdp';

export default function Home() {
  const [viewMode, setViewMode] = useState<ViewMode>('form');
  const [wsLoading, setWsLoading] = useState(false);
  const [terminalWebSocket] = useState(() => new TerminalWebSocket());

  const handleConnect = useCallback(async (params: Record<string, unknown>) => {
    setWsLoading(true);
    try {
      await terminalWebSocket.connect((type, payload) => {
        console.log('Message received:', type, payload);
      });

      terminalWebSocket.connectToServer(params);
      setViewMode(params.type === 'ssh' ? 'terminal' : 'rdp');
    } catch (err) {
      console.error('Connection failed:', err);
      alert('Failed to connect. Please check your connection settings.');
    } finally {
      setWsLoading(false);
    }
  }, [terminalWebSocket]);

  const handleInput = useCallback((data: string) => {
    terminalWebSocket.sendInput(data);
  }, [terminalWebSocket]);

  const handleResize = useCallback((cols: number, rows: number) => {
    terminalWebSocket.sendResize(cols, rows);
  }, [terminalWebSocket]);

  const handleDisconnect = useCallback(() => {
    terminalWebSocket.disconnect();
    setViewMode('form');
  }, [terminalWebSocket]);

  return (
    <div className="h-screen w-screen flex flex-col bg-gray-900">
      {viewMode === 'form' && (
        <ConnectionForm onConnect={handleConnect} loading={wsLoading} />
      )}

      {viewMode === 'terminal' && (
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-2 bg-gray-800 border-b border-gray-700">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-red-500"></div>
              <div className="w-3 h-3 rounded-full bg-yellow-500"></div>
              <div className="w-3 h-3 rounded-full bg-green-500"></div>
              <span className="ml-2 text-sm text-gray-300">SSH Terminal</span>
            </div>
            <button
              onClick={handleDisconnect}
              className="px-4 py-1 bg-red-600 hover:bg-red-700 text-white text-sm rounded-md transition-colors"
            >
              Disconnect
            </button>
          </div>

          {/* Terminal */}
          <div className="flex-1">
            <Terminal onInput={handleInput} onResize={handleResize} />
          </div>
        </div>
      )}

      {viewMode === 'rdp' && (
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-2 bg-gray-800 border-b border-gray-700">
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-300">RDP Session</span>
            </div>
            <button
              onClick={handleDisconnect}
              className="px-4 py-1 bg-red-600 hover:bg-red-700 text-white text-sm rounded-md transition-colors"
            >
              Disconnect
            </button>
          </div>

          {/* RDP iframe (noVNC) */}
          <div className="flex-1 bg-black flex items-center justify-center">
            <p className="text-gray-400">RDP/VNC support coming soon</p>
          </div>
        </div>
      )}
    </div>
  );
}
