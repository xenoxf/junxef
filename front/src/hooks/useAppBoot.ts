import { useEffect } from "react";
import type { BootResult } from "../types/app";
import type { User } from "../types/auth";
import type { Conversation } from "../types/conversation";
import { authService } from "../services/authService";
import { conversationService } from "../services/conversationService";
import { CONNECTION_ERROR_MESSAGE } from "../services/constants";
import { isConnectionError, toErrorMessage } from "../services/handleErrorService";
import { log, logError } from "../services/logService";
import { notifyError } from "../lib/notify";
import { useAppStore } from "../store/useAppStore";

let bootPromise: Promise<BootResult> | null = null;

function loadInitialData(): Promise<BootResult> {
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    let user: User | null = null;
    let guestCreated = false;
    let error: string | null = null;
    let historyError: string | null = null;

    // Step 1: Check for existing user session
    try {
      user = (await authService.me()).user;
      log("auth", `sesión de usuario · ${user.email}`);
    } catch {
      log("auth", "sin sesión de usuario, probando invitado");
      // Step 2: Create guest session
      try {
        await authService.guest();
        log("auth", "sesión de invitado creada");
        guestCreated = true;
      } catch (cause) {
        logError("auth", "no se pudo crear sesión de invitado", cause);
        error = toErrorMessage(cause);
      }
    }

    // Step 3: Load conversation history (guest session should now be active)
    let items: Conversation[] = [];
    try {
      items = await conversationService.list();
      log("app", `historial cargado · ${items.length} lecciones`);
    } catch (cause) {
      // If guest session failed, try creating one fresh
      if (!guestCreated) {
        try {
          log("auth", "intentando crear sesión de invitado después del fallo de historial");
          await authService.guest();
          // Retry the conversation list after guest session creation
          items = await conversationService.list();
          log("app", `historial cargado tras crear invitado · ${items.length} lecciones`);
        } catch (cause2) {
          logError("app", "no se pudo cargar el historial incluso después de crear invitado", cause2);
          historyError = toErrorMessage(cause2);
        }
      } else {
        logError("app", "no se pudo cargar el historial", cause);
        historyError = toErrorMessage(cause);
      }
    }

    return { user, guestCreated, items, error, historyError };
  })();
  return bootPromise;
}

export function useAppBoot(): void {
  useEffect(() => {
    let active = true;
    log("app", "arrancando");
    void loadInitialData().then(({ user, guestCreated, items, error, historyError }) => {
      if (!active) return;
      const state = useAppStore.getState();
      if (user) state.setUser(user);
      else if (guestCreated) state.setGuest(true);
      if (error) {
        state.setError(error);
        notifyError(
          error === CONNECTION_ERROR_MESSAGE || isConnectionError(error)
            ? "No se pudo conectar con el servidor"
            : "No se pudo iniciar la sesión",
          {
            description: isConnectionError(error) ? "Comprueba que el backend esté en marcha." : error,
            onRetry: () => window.location.reload(),
          },
        );
      } else if (historyError) {
        notifyError("No se pudo cargar el historial de lecciones", {
          description: historyError,
          onRetry: () => window.location.reload(),
        });
      }
      useAppStore.getState().setConversations(items);
    });
    return () => { active = false; };
  }, []);
}
