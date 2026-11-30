import { useRef } from "react";
import type { StageController } from "./useStage";
import type { AppBridgeRef } from "./appBridge";
import type { LessonActions } from "../components/sidebar/types";
import { authService } from "../services/authService";
import { conversationService } from "../services/conversationService";
import { getWorld } from "../services/worldService";
import { log, logError } from "../services/logService";
import { toErrorMessage } from "../services/handleErrorService";
import { useAppStore } from "../store/useAppStore";
import { notifyError, notifySuccess } from "../lib/notify";

interface LessonActionsOptions {
  stage: StageController;
  bridge: AppBridgeRef;
  getLessonQuery: () => string;
  clearWordData: () => void;
  clearDeltas: () => void;
  onQueryChange: (query: string) => void;
  onSwitchingLesson: (switching: boolean) => void;
  onCloseSidebarOnMobile: () => void;
}

/** Session and lesson CRUD actions, plus conversation/world navigation. */
export function useLessonActions({
  stage,
  bridge,
  getLessonQuery,
  clearWordData,
  clearDeltas,
  onQueryChange,
  onSwitchingLesson,
  onCloseSidebarOnMobile,
}: LessonActionsOptions) {
  const worldFetchSeq = useRef(0);
  const openSeq = useRef(0);

  const refreshLessons = async (query = getLessonQuery()): Promise<void> => {
    const items = await conversationService.list({ query, includeArchived: false });
    useAppStore.getState().setConversations(items);
  };

  const ensureConversation = async (): Promise<string> => {
    const state = useAppStore.getState();
    if (state.conversationId) {
      log("conversación", `reutilizando ${state.conversationId}`);
      return state.conversationId;
    }
    const conversation = await conversationService.create();
    log("conversación", `creada ${conversation.id}`);
    // Read current state again: boot may have finished during the request.
    const current = useAppStore.getState().conversations;
    useAppStore.getState().setConversations(
      current.some((item) => item.id === conversation.id) ? current : [conversation, ...current],
    );
    useAppStore.getState().setConversation(conversation.id);
    return conversation.id;
  };

  const fetchWorld = async (conversationId: string): Promise<void> => {
    const seq = ++worldFetchSeq.current;
    const loaded = await getWorld(conversationId);
    if (seq !== worldFetchSeq.current) return;
    const state = useAppStore.getState();
    // The world belongs to a conversation: a response for a lesson that was
    // closed while the request was in flight must never be applied.
    if (state.conversationId !== conversationId) {
      log("stage", `world de ${conversationId} descartado: conversación ya cerrada`);
      return;
    }
    const current = state.world;
    if (loaded && current && loaded.revision < current.revision) {
      log("stage", `delta descartado por revisión anterior (${loaded.revision} < ${current.revision})`);
      return;
    }
    if (loaded) useAppStore.getState().setWorld(loaded);
  };

  const openConversation = async (id: string): Promise<void> => {
    bridge.current.teardownRun();
    const seq = ++openSeq.current;
    // Pending interaction deltas belong to the lesson we are leaving.
    clearDeltas();
    // Invalidate worlds requested by the lesson we are leaving.
    worldFetchSeq.current += 1;
    log("conversación", `abriendo ${id}`);
    onSwitchingLesson(true);
    // setConversation clears the SSE cursor and all run state: event ids are
    // global, so a stale cursor would swallow every event of this lesson.
    useAppStore.getState().setConversation(id);
    clearWordData();
    stage.setTransport(0, 0, false);
    stage.pause();
    stage.clear();
    try {
      const loaded = await getWorld(id);
      if (seq !== openSeq.current || useAppStore.getState().conversationId !== id) return;
      log("conversación", `mundo cargado · ${loaded ? `r${loaded.revision}` : "vacío"}`);
      if (loaded) useAppStore.getState().setWorld(loaded);
    } catch (cause) {
      const message = toErrorMessage(cause);
      logError("conversación", "no se pudo cargar el mundo", cause);
      useAppStore.getState().setError(message);
      notifyError("No se pudo cargar la lección", {
        description: message,
        onRetry: () => void openConversation(id),
      });
    } finally {
      if (seq === openSeq.current) onSwitchingLesson(false);
    }
    if (window.innerWidth <= 900) onCloseSidebarOnMobile();
  };

  const renameLesson = async (id: string): Promise<void> => {
    const current = useAppStore.getState().conversations.find((item) => item.id === id);
    const title = window.prompt("Título de la lección", current?.title ?? current?.lastGoal ?? "");
    if (!title?.trim()) return;
    try {
      await conversationService.rename(id, title.trim());
      await refreshLessons();
      notifySuccess("Lección renombrada");
    } catch (cause) {
      logError("ui", "no se pudo renombrar la lección", cause);
      notifyError("No se pudo renombrar la lección", { description: toErrorMessage(cause) });
    }
  };

  const archiveLesson = async (id: string, archived: boolean): Promise<void> => {
    try {
      await conversationService.setArchived(id, archived);
      await refreshLessons();
      notifySuccess(archived ? "Lección archivada" : "Lección restaurada");
    } catch (cause) {
      logError("ui", "no se pudo cambiar el estado de la lección", cause);
      notifyError("No se pudo cambiar el estado de la lección", { description: toErrorMessage(cause) });
    }
  };

  const deleteLesson = async (id: string): Promise<void> => {
    if (!window.confirm("¿Eliminar esta lección y su historial?")) return;
    try {
      await conversationService.remove(id);
      await refreshLessons();
      notifySuccess("Lección eliminada");
    } catch (cause) {
      logError("ui", "no se pudo eliminar la lección", cause);
      notifyError("No se pudo eliminar la lección", { description: toErrorMessage(cause) });
    }
  };

  const startNewLesson = () => {
    log("ui", "nueva lección");
    bridge.current.teardownRun();
    useAppStore.getState().setEventCursor(undefined);
    useAppStore.getState().resetSession();
    void ensureConversation().catch((cause) => {
      const message = toErrorMessage(cause);
      logError("ui", "no se pudo crear la conversación", cause);
      useAppStore.getState().setError(message);
      notifyError("No se pudo crear la lección", { description: message, onRetry: () => bridge.current.startNewLesson() });
    });
  };

  const changeQuery = (query: string) => {
    onQueryChange(query);
    void refreshLessons(query).catch((cause) => {
      logError("ui", "no se pudo buscar lecciones", cause);
      notifyError("No se pudo buscar lecciones", { description: toErrorMessage(cause) });
    });
  };

  const logout = async () => {
    log("auth", "cerrando sesión");
    try {
      await authService.logout();
    } catch (cause) {
      logError("auth", "falló el logout", cause);
      notifyError("No se pudo cerrar la sesión", { description: toErrorMessage(cause) });
    } finally {
      bridge.current.teardownRun();
      useAppStore.getState().reset();
      useAppStore.getState().setEventCursor(undefined);
      try {
        await authService.guest();
        useAppStore.getState().setGuest(true);
        log("auth", "sesión de invitado restaurada");
      } catch (cause) {
        logError("auth", "no se pudo restaurar la sesión de invitado", cause);
        notifyError("No se pudo iniciar la sesión de invitado", {
          description: toErrorMessage(cause),
          onRetry: () => void bridge.current.logout(),
        });
      }
    }
  };

  const lessonActions: LessonActions = {
    onOpen: (id) => void openConversation(id),
    onRename: (id) => void renameLesson(id),
    onArchive: (id, archived) => void archiveLesson(id, archived),
    onDelete: (id) => void deleteLesson(id),
  };

  return { ensureConversation, fetchWorld, openConversation, lessonActions, changeQuery, startNewLesson, logout };
}
