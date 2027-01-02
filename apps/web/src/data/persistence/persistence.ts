import { getDesktopStorage, type LibraryStorage } from "@pageloop/storage";
import { useStudyStore } from "../state/study-store";
import { createLeaveGuard } from "./leave-guard";
import { createLibrarySession, type StudyStore } from "./library-session";

export function createPersistence(storage: LibraryStorage | null, study: StudyStore) {
  const session = createLibrarySession(storage, study);
  const { listen, ...leave } = createLeaveGuard(session);

  function start() {
    const stopListening = listen();
    void session.restore();
    return () => {
      session.dispose();
      stopListening();
    };
  }

  return {
    start,
    useStatus: session.useStatus,
    keepMaterial: session.keepMaterial,
    retry: session.retry,
    ...leave,
  };
}

export const persistence = createPersistence(getDesktopStorage(), useStudyStore);
export const useStorageState = persistence.useStatus;
