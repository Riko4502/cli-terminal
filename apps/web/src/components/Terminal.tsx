'use client';

import { useEffect, useRef, useCallback } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { WebglAddon } from '@xterm/addon-webgl';
import { TERMINAL_THEME } from './constants';


interface TerminalProps {
  onInput?: (data: string) => void;
  onResize?: (cols: number, rows: number) => void;
  className?: string;
}

export function Terminal({ onInput, onResize, className = '' }: TerminalProps) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);

  const initTerminal = useCallback(() => {
    if (!terminalRef.current) return;

    const terminal = new XTerm(TERMINAL_THEME);

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();

    terminal.loadAddon(fitAddon);
    terminal.loadAddon(webLinksAddon);

    try {
      terminal.loadAddon(new WebglAddon());
    } catch (e) {
      console.warn('WebGL renderer not available, using canvas renderer');
    }

    terminal.open(terminalRef.current);
    fitAddon.fit();

    terminal.onData((data) => {
      onInput?.(data);
    });

    terminal.onResize(({ cols, rows }) => {
      onResize?.(cols, rows);
    });

    xtermRef.current = terminal;
    fitAddonRef.current = fitAddon;
  }, [onInput, onResize]);

  useEffect(() => {
    initTerminal();

    return () => {
      xtermRef.current?.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    };
  }, [initTerminal]);

  useEffect(() => {
    const handleResize = () => {
      fitAddonRef.current?.fit();
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div
      className={`terminal-container ${className}`}
      style={{ height: '100%', width: '100%' }}
    >
      <div ref={terminalRef} style={{ height: '100%' }} />
    </div>
  );
}
