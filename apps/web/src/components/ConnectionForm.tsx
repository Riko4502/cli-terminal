'use client';

import { SessionType } from '@/types';
import { useState, FormEvent } from 'react';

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
  const [host, setHost] = useState('');
  const [port, setPort] = useState('22');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [type, setType] = useState<SessionType>('ssh');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    if (!host || !user || !password) {
      alert('Please fill in all fields');
      return;
    }

    onConnect({
      host,
      port: parseInt(port) || 22,
      user,
      password,
      type,
    });
  };

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-gray-800 rounded-lg shadow-xl p-8">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold text-white mb-2">CLI Terminal</h1>
          <p className="text-gray-400">Connect to remote servers</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Connection Type */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">
              Connection Type
            </label>
            <div className="flex gap-2">
              {(['ssh', 'rdp', 'vnc'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition-colors ${
                    type === t
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                  }`}
                >
                  {t.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Host */}
          <div>
            <label htmlFor="host" className="block text-sm font-medium text-gray-300 mb-1">
              Host
            </label>
            <input
              id="host"
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="example.com or 192.168.1.1"
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-md text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
            />
          </div>

          {/* Port */}
          <div>
            <label htmlFor="port" className="block text-sm font-medium text-gray-300 mb-1">
              Port
            </label>
            <input
              id="port"
              type="number"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-md text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>

          {/* User */}
          <div>
            <label htmlFor="user" className="block text-sm font-medium text-gray-300 mb-1">
              Username
            </label>
            <input
              id="user"
              type="text"
              value={user}
              onChange={(e) => setUser(e.target.value)}
              placeholder="root"
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-md text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
            />
          </div>

          {/* Password */}
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-300 mb-1">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-md text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              required
            />
          </div>

          {/* Connect Button */}
          <button
            type="submit"
            disabled={loading}
            className={`w-full py-3 px-4 rounded-md text-white font-medium transition-colors ${
              loading
                ? 'bg-gray-600 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {loading ? 'Connecting...' : 'Connect'}
          </button>
        </form>
      </div>
    </div>
  );
}
