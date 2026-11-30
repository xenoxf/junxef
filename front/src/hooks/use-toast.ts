import * as React from "react";
import type { ToastActionElement, ToastProps } from "../components/ui/Toast";

const TOAST_LIMIT = 3;
const REMOVE_DELAY = 300;

type ToasterToast = ToastProps & {
  id: string;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: ToastActionElement;
};

type State = { toasts: ToasterToast[] };

type Action =
  | { type: "add"; toast: ToasterToast }
  | { type: "update"; toast: Partial<ToasterToast> & { id: string } }
  | { type: "dismiss"; toastId?: string }
  | { type: "remove"; toastId?: string };

let count = 0;
const nextId = (): string => {
  count = (count + 1) % Number.MAX_SAFE_INTEGER;
  return count.toString();
};

let state: State = { toasts: [] };
const listeners = new Set<(state: State) => void>();
const removeTimers = new Map<string, ReturnType<typeof setTimeout>>();

function setState(next: State): void {
  state = next;
  listeners.forEach((listener) => listener(state));
}

function scheduleRemoval(id: string): void {
  if (removeTimers.has(id)) return;
  removeTimers.set(
    id,
    setTimeout(() => {
      removeTimers.delete(id);
      dispatch({ type: "remove", toastId: id });
    }, REMOVE_DELAY),
  );
}

function reducer(current: State, action: Action): State {
  switch (action.type) {
    case "add":
      return { toasts: [...current.toasts, action.toast].slice(-TOAST_LIMIT) };
    case "update":
      return {
        toasts: current.toasts.map((item) =>
          item.id === action.toast.id ? { ...item, ...action.toast } : item,
        ),
      };
    case "dismiss": {
      const targets = current.toasts.filter(
        (item) => !action.toastId || item.id === action.toastId,
      );
      targets.forEach((item) => scheduleRemoval(item.id));
      return {
        toasts: current.toasts.map((item) =>
          !action.toastId || item.id === action.toastId ? { ...item, open: false } : item,
        ),
      };
    }
    case "remove":
      return { toasts: current.toasts.filter((item) => item.id !== action.toastId) };
  }
}

function dispatch(action: Action): void {
  setState(reducer(state, action));
}

function dismiss(toastId?: string): void {
  dispatch({ type: "dismiss", toastId });
}

function toast(props: Omit<ToasterToast, "id">) {
  const id = nextId();
  dispatch({
    type: "add",
    toast: {
      ...props,
      id,
      open: true,
      onOpenChange: (open: boolean) => {
        if (!open) dismiss(id);
        props.onOpenChange?.(open);
      },
    },
  });
  return {
    id,
    dismiss: () => dismiss(id),
    update: (next: Partial<ToasterToast>) => dispatch({ type: "update", toast: { ...next, id } }),
  };
}

function useToast() {
  const [current, setCurrent] = React.useState<State>(state);
  React.useEffect(() => {
    listeners.add(setCurrent);
    return () => {
      listeners.delete(setCurrent);
    };
  }, []);
  return { ...current, toast, dismiss };
}

export { dismiss, toast, useToast };
export type { ToasterToast };
