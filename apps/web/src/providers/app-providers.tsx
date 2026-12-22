"use client";

import { ToastContainer } from "@packages/ui";
import type { ReactNode } from "react";

interface AppProvidersProps {
  children: ReactNode;
}

/**
 * Композиция всех контекстных провайдеров приложения.
 *
 * Для добавления нового контекста:
 * 1. Создай контекст в `@/contexts/`
 * 2. Добавь провайдер сюда
 *
 * Порядок провайдеров важен — первый в списке — самый внешний.
 */
export function AppProviders({ children }: AppProvidersProps) {
  return (
    <>
      {/* Toast — глобальный слой уведомлений */}
      <ToastContainer />

      {/* Здесь будут другие контексты:
       * <ThemeContext.Provider value={...}>
       * <SettingsContext.Provider value={...}>
       */}

      {children}
    </>
  );
}
