"use client";

import { useToast } from "@packages/ui";
import { useCallback, useState } from "react";
import { ConnectionForm } from "@/components/ConnectionForm";
import { Terminal } from "@/components/Terminal";
import { TerminalWebSocket } from "@/lib/websocket";

type ViewMode = "form" | "terminal" | "rdp";

export default function Home() {
  const toast = useToast();
  const [viewMode, setViewMode] = useState<ViewMode>("form");
  const [wsLoading, setWsLoading] = useState(false);
  const [terminalWebSocket] = useState(() => new TerminalWebSocket());

  const handleConnect = useCallback(
    async (params: Record<string, unknown>) => {
      setWsLoading(true);
      try {
        await terminalWebSocket.connect((_type, _payload) => {});

        terminalWebSocket.connectToServer(params);
        setViewMode(params.type === "ssh" ? "terminal" : "rdp");
      } catch (_err) {
        toast.push({
          status: "error",
          title: "Connection failed",
          description: "Please check your connection settings.",
        });
      } finally {
        setWsLoading(false);
      }
    },
    [terminalWebSocket, toast],
  );

  const handleInput = useCallback(
    (data: string) => {
      terminalWebSocket.sendInput(data);
    },
    [terminalWebSocket],
  );

  const handleResize = useCallback(
    (cols: number, rows: number) => {
      terminalWebSocket.sendResize(cols, rows);
    },
    [terminalWebSocket],
  );

  const handleDisconnect = useCallback(() => {
    terminalWebSocket.disconnect();
    setViewMode("form");
  }, [terminalWebSocket]);

  return (
    <div className="flex h-screen w-screen flex-col bg-gray-900">
      {viewMode === "form" && <ConnectionForm onConnect={handleConnect} loading={wsLoading} />}

      {viewMode === "terminal" && (
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-gray-700 bg-gray-800 px-4 py-2">
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 rounded-full bg-red-500"></div>
              <div className="h-3 w-3 rounded-full bg-yellow-500"></div>
              <div className="h-3 w-3 rounded-full bg-green-500"></div>
              <span className="ml-2 text-sm text-gray-300">SSH Terminal</span>
            </div>
            <button
              type="button"
              onClick={handleDisconnect}
              className="rounded-md bg-red-600 px-4 py-1 text-sm text-white transition-colors hover:bg-red-700"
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

      {viewMode === "rdp" && (
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-gray-700 bg-gray-800 px-4 py-2">
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-300">RDP Session</span>
            </div>
            <button
              type="button"
              onClick={handleDisconnect}
              className="rounded-md bg-red-600 px-4 py-1 text-sm text-white transition-colors hover:bg-red-700"
            >
              Disconnect
            </button>
          </div>

          {/* RDP iframe (noVNC) */}
          <div className="flex flex-1 items-center justify-center bg-black">
            <p className="text-gray-400">RDP/VNC support coming soon</p>
          </div>
        </div>
      )}
    </div>
  );
}
