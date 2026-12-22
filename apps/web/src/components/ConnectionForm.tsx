"use client";

import { useToast } from "@packages/ui";
import { type FormEvent, useState } from "react";
import type { SessionType } from "@/types";

interface ConnectionFormProps {
  onConnect: (params: {
    host: string;
    port: number;
    user: string;
    password: string;
    type: SessionType;
  }) => void;
  loading?: boolean;
}

export function ConnectionForm({ onConnect, loading = false }: ConnectionFormProps) {
  const toast = useToast();
  const [host, setHost] = useState("");
  const [port, setPort] = useState("22");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [type, setType] = useState<SessionType>("ssh");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    if (!host || !user || !password) {
      return;
    }

    onConnect({
      host,
      port: Number.parseInt(port, 10) || 22,
      user,
      password,
      type,
    });

    toast.push({
      status: "info",
      title: "Connecting",
      description: `Establishing ${type.toUpperCase()} connection...`,
    });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-900 p-4">
      <div className="w-full max-w-md rounded-lg bg-gray-800 p-8 shadow-xl">
        <div className="mb-8 text-center">
          <h1 className="mb-2 text-3xl font-bold text-white">CLI Terminal</h1>
          <p className="text-gray-400">Connect to remote servers</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Connection Type */}
          <div>
            <label
              htmlFor="connection-type"
              className="mb-2 block text-sm font-medium text-gray-300"
            >
              Connection Type
            </label>
            <div
              id="connection-type"
              className="flex gap-2"
              role="radiogroup"
              aria-label="Connection type"
            >
              {(["ssh", "rdp", "vnc"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                    type === t
                      ? "bg-blue-600 text-white"
                      : "bg-gray-700 text-gray-300 hover:bg-gray-600"
                  }`}
                >
                  {t.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Host */}
          <div>
            <label htmlFor="host" className="mb-1 block text-sm font-medium text-gray-300">
              Host
            </label>
            <input
              id="host"
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="example.com or 192.168.1.1"
              className="w-full rounded-md border border-gray-600 bg-gray-700 px-4 py-2 text-white placeholder-gray-500 focus:border-transparent focus:ring-2 focus:ring-blue-500 focus:outline-none"
              required
            />
          </div>

          {/* Port */}
          <div>
            <label htmlFor="port" className="mb-1 block text-sm font-medium text-gray-300">
              Port
            </label>
            <input
              id="port"
              type="number"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              className="w-full rounded-md border border-gray-600 bg-gray-700 px-4 py-2 text-white placeholder-gray-500 focus:border-transparent focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          {/* User */}
          <div>
            <label htmlFor="user" className="mb-1 block text-sm font-medium text-gray-300">
              Username
            </label>
            <input
              id="user"
              type="text"
              value={user}
              onChange={(e) => setUser(e.target.value)}
              placeholder="root"
              className="w-full rounded-md border border-gray-600 bg-gray-700 px-4 py-2 text-white placeholder-gray-500 focus:border-transparent focus:ring-2 focus:ring-blue-500 focus:outline-none"
              required
            />
          </div>

          {/* Password */}
          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-gray-300">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-md border border-gray-600 bg-gray-700 px-4 py-2 text-white placeholder-gray-500 focus:border-transparent focus:ring-2 focus:ring-blue-500 focus:outline-none"
              required
            />
          </div>

          {/* Connect Button */}
          <button
            type="submit"
            disabled={loading}
            className={`w-full rounded-md px-4 py-3 font-medium text-white transition-colors ${
              loading ? "cursor-not-allowed bg-gray-600" : "bg-blue-600 hover:bg-blue-700"
            }`}
          >
            {loading ? "Connecting..." : "Connect"}
          </button>
        </form>
      </div>
    </div>
  );
}
