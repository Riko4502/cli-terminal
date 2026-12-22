import * as ToastPrimitives from "@radix-ui/react-toast";
import { cva } from "class-variance-authority";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { cn } from "../lib/utils";

// ─── Types ───────────────────────────────────────────────────────────────────

export type ToastStatus = "info" | "success" | "error";

export interface ToastOptions {
  title?: string;
  description?: string;
  status?: ToastStatus;
  duration?: number;
  action?: React.ReactNode;
}

interface ToastItem extends ToastOptions {
  id: string;
}

interface ToastApi {
  push: (options: ToastOptions) => void;
}

// ─── Context ─────────────────────────────────────────────────────────────────

const ToastContext = createContext<ToastApi | null>(null);

function useToastContext(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within <ToastProvider>");
  }
  return ctx;
}

// ─── Toast Primitives ────────────────────────────────────────────────────────

const ToastViewport = ToastPrimitives.Viewport;

const toastVariants = cva(
  "group pointer-events-auto relative flex w-full items-center justify-between space-x-2 overflow-hidden rounded-md border p-4 pr-6 shadow-lg transition-all " +
    "data-[swipe=cancel]:translate-x-0 " +
    "data-[swipe=end]:translate-x-[var(--radix-toast-swipe-end-x)] " +
    "data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)] " +
    "data-[swipe=move]:transition-none " +
    "data-[state=open]:animate-in data-[state=closed]:animate-out " +
    "data-[swipe=end]:animate-out data-[state=closed]:fade-out-80 data-[state=closed]:slide-out-to-right-full " +
    "data-[state=open]:slide-in-from-top-full data-[state=open]:sm:slide-in-from-bottom-full",
  {
    variants: {
      variant: {
        default: "border-gray-700 bg-gray-800 text-white",
        destructive: "border-red-800 bg-red-900 text-red-100",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

// ─── Provider ────────────────────────────────────────────────────────────────

export function useToast(): ToastApi {
  return useToastContext();
}

const statusIcon: Record<ToastStatus, React.ReactNode> = {
  info: <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />,
  success: <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-400" />,
  error: <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />,
};

function ToastItemComponent({
  toast,
  dismiss,
}: {
  toast: ToastItem;
  dismiss: (id: string) => void;
}) {
  const variant = toast.status === "error" ? "destructive" : "default";

  return (
    <ToastPrimitives.Root
      key={toast.id}
      duration={toast.duration}
      className={cn(toastVariants({ variant }), "border-gray-700 bg-gray-800 text-white")}
    >
      <div className="flex items-start gap-3">
        {statusIcon[toast.status ?? "info"]}
        <div className="flex-1 space-y-1">
          {toast.title && (
            <ToastPrimitives.Title className="text-sm font-semibold">{toast.title}</ToastPrimitives.Title>
          )}
          {toast.description && (
            <ToastPrimitives.Description className="text-gray-400">{toast.description}</ToastPrimitives.Description>
          )}
        </div>
        <ToastPrimitives.Close
          className="text-gray-400 hover:text-white"
          onClick={() => dismiss(toast.id)}
        >
          <X className="h-3 w-3" />
        </ToastPrimitives.Close>
      </div>
      {toast.action && (
        <div className="ml-auto pt-1">{toast.action}</div>
      )}
    </ToastPrimitives.Root>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const push = useCallback((options: ToastOptions) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev, { ...options, id }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      <ToastPrimitives.Provider duration={5000} swipeDirection="right">
        {children}

        {toasts.map((toast) => (
          <ToastItemComponent
            key={toast.id}
            toast={toast}
            dismiss={dismissToast}
          />
        ))}

        <ToastViewport className="fixed top-0 z-[100] flex max-h-screen w-full flex-col-reverse p-4 sm:bottom-0 sm:right-0 md:max-w-[420px]" />
      </ToastPrimitives.Provider>
    </ToastContext.Provider>
  );
}
