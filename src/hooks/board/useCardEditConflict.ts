import * as React from "react";
import { getAuthSessionGeneration } from "@/apis/client";
import { useAuthStore } from "@/stores/auth.store";
import type { KanbanCard, UpdateCardInput } from "@/types";
import { getUserFacingApiError } from "@/utils";

const subscribeToAuthSession = (onChange: () => void) => useAuthStore.subscribe(() => onChange());

export interface CardEditDraft {
  title: string;
  description: string;
}

export interface CardEditSnapshot extends CardEditDraft {
  updatedAt: string;
}

export interface CardEditConflictModel {
  draft: CardEditDraft;
  latestSnapshot: CardEditSnapshot;
  isConflict: boolean;
  isSaving: boolean;
  saveError: string | null;
  setTitle: (title: string) => void;
  setDescription: (description: string) => void;
  saveTitle: () => Promise<void>;
  saveDescription: () => Promise<void>;
  save: () => Promise<void>;
}

type CardUpdateHandler = (payload: UpdateCardInput) => Promise<void | KanbanCard>;

const toSnapshot = (card: KanbanCard): CardEditSnapshot => ({
  title: card.title,
  description: card.description ?? "",
  updatedAt: card.updatedAt,
});

const toDraft = (snapshot: CardEditSnapshot): CardEditDraft => ({
  title: snapshot.title,
  description: snapshot.description,
});

const snapshotIsOlder = (incoming: CardEditSnapshot, current: CardEditSnapshot) => {
  const incomingTime = Date.parse(incoming.updatedAt);
  const currentTime = Date.parse(current.updatedAt);
  return (
    Number.isFinite(incomingTime) && Number.isFinite(currentTime) && incomingTime < currentTime
  );
};

const getSavedSnapshot = (
  base: CardEditSnapshot,
  payload: UpdateCardInput,
  result?: void | KanbanCard
): CardEditSnapshot => {
  if (result && typeof result === "object") return toSnapshot(result);
  return {
    ...base,
    ...(payload.title !== undefined ? { title: payload.title } : {}),
    ...(payload.description !== undefined ? { description: payload.description ?? "" } : {}),
  };
};

export function useCardEditConflict(
  card: KanbanCard,
  onUpdate: CardUpdateHandler
): CardEditConflictModel {
  const sessionGeneration = React.useSyncExternalStore(
    subscribeToAuthSession,
    getAuthSessionGeneration,
    getAuthSessionGeneration
  );
  const [draft, setDraftState] = React.useState<CardEditDraft>(() => ({
    title: card.title,
    description: card.description ?? "",
  }));
  const [latestSnapshot, setLatestSnapshot] = React.useState<CardEditSnapshot>(() =>
    toSnapshot(card)
  );
  const [isConflict, setIsConflictState] = React.useState(false);
  const [isSaving, setIsSavingState] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const draftRef = React.useRef(draft);
  const latestSnapshotRef = React.useRef(latestSnapshot);
  const cardRef = React.useRef(card);
  const cardIdRef = React.useRef(card.id);
  const sessionGenerationRef = React.useRef(sessionGeneration);
  const serverSnapshotRevisionRef = React.useRef(0);
  const isConflictRef = React.useRef(false);
  const isSavingRef = React.useRef(false);
  const draftRevisionRef = React.useRef(0);
  const saveRequestIdRef = React.useRef(0);
  const pendingSaveRef = React.useRef<{ title: string; description: string } | null>(null);

  draftRef.current = draft;
  latestSnapshotRef.current = latestSnapshot;
  cardRef.current = card;

  const setConflict = React.useCallback((value: boolean) => {
    isConflictRef.current = value;
    setIsConflictState(value);
  }, []);

  const setSaving = React.useCallback((value: boolean) => {
    isSavingRef.current = value;
    setIsSavingState(value);
  }, []);

  const replaceDraft = React.useCallback((nextDraft: CardEditDraft) => {
    draftRef.current = nextDraft;
    setDraftState(nextDraft);
  }, []);

  React.useEffect(() => {
    if (sessionGeneration === sessionGenerationRef.current) return;
    sessionGenerationRef.current = sessionGeneration;
    saveRequestIdRef.current += 1;
    pendingSaveRef.current = null;
    const incoming = toSnapshot(cardRef.current);
    latestSnapshotRef.current = incoming;
    replaceDraft(toDraft(incoming));
    setLatestSnapshot(incoming);
    setConflict(false);
    setSaving(false);
    setSaveError(null);
  }, [replaceDraft, sessionGeneration, setConflict, setSaving]);

  React.useEffect(() => {
    const incoming = toSnapshot(card);
    if (card.id !== cardIdRef.current) {
      saveRequestIdRef.current += 1;
      pendingSaveRef.current = null;
      cardIdRef.current = card.id;
      latestSnapshotRef.current = incoming;
      replaceDraft(toDraft(incoming));
      setLatestSnapshot(incoming);
      setConflict(false);
      setSaving(false);
      setSaveError(null);
      draftRevisionRef.current = 0;
      return;
    }

    const previous = latestSnapshotRef.current;
    if (
      incoming.title === previous.title &&
      incoming.description === previous.description &&
      incoming.updatedAt === previous.updatedAt
    ) {
      return;
    }
    if (snapshotIsOlder(incoming, previous)) return;

    const pending = pendingSaveRef.current;
    const matchesPendingSelfSave =
      isSavingRef.current &&
      pending !== null &&
      incoming.title === pending.title &&
      incoming.description === pending.description;
    if (matchesPendingSelfSave) {
      latestSnapshotRef.current = incoming;
      setLatestSnapshot(incoming);
      return;
    }

    serverSnapshotRevisionRef.current += 1;
    latestSnapshotRef.current = incoming;
    setLatestSnapshot(incoming);
    const currentDraft = draftRef.current;
    const hasLocalChanges =
      currentDraft.title !== previous.title || currentDraft.description !== previous.description;
    if (!hasLocalChanges && !isConflictRef.current && !isSavingRef.current) {
      replaceDraft(toDraft(incoming));
      setSaveError(null);
      return;
    }

    setConflict(true);
  }, [card, replaceDraft, setConflict, setSaving]);

  const setTitle = React.useCallback(
    (title: string) => {
      const nextDraft = { ...draftRef.current, title };
      draftRevisionRef.current += 1;
      replaceDraft(nextDraft);
      setSaveError(null);
    },
    [replaceDraft]
  );

  const setDescription = React.useCallback(
    (description: string) => {
      const nextDraft = { ...draftRef.current, description };
      draftRevisionRef.current += 1;
      replaceDraft(nextDraft);
      setSaveError(null);
    },
    [replaceDraft]
  );

  const sendUpdate = React.useCallback(
    async (
      payload: UpdateCardInput,
      options?: { throwOnError?: boolean; keepConflictOnLocalEdit?: boolean }
    ) => {
      const throwOnError = options?.throwOnError ?? false;
      const keepConflictOnLocalEdit = options?.keepConflictOnLocalEdit ?? false;
      const requestCardId = cardIdRef.current;
      if (isSavingRef.current || getAuthSessionGeneration() !== sessionGenerationRef.current) {
        return;
      }
      const requestId = ++saveRequestIdRef.current;
      const requestSessionGeneration = getAuthSessionGeneration();
      const requestSnapshotRevision = serverSnapshotRevisionRef.current;
      const requestRevision = draftRevisionRef.current;
      const requestDraft = { ...draftRef.current };
      const baseSnapshot = latestSnapshotRef.current;
      pendingSaveRef.current = {
        title: payload.title !== undefined ? payload.title : baseSnapshot.title,
        description:
          payload.description !== undefined
            ? (payload.description ?? "")
            : baseSnapshot.description,
      };
      setSaving(true);
      setSaveError(null);
      try {
        const savedCard = await onUpdate(payload);
        if (
          cardRef.current.id !== requestCardId ||
          cardIdRef.current !== requestCardId ||
          saveRequestIdRef.current !== requestId ||
          getAuthSessionGeneration() !== requestSessionGeneration
        ) {
          return;
        }

        const responseSnapshot = getSavedSnapshot(baseSnapshot, payload, savedCard);
        const latestSnapshotAtResponse = latestSnapshotRef.current;
        const sameTimestampSnapshotAdvancedDuringSave =
          requestSnapshotRevision !== serverSnapshotRevisionRef.current &&
          responseSnapshot.updatedAt === latestSnapshotAtResponse.updatedAt &&
          (responseSnapshot.title !== latestSnapshotAtResponse.title ||
            responseSnapshot.description !== latestSnapshotAtResponse.description);
        const responseIsOlder =
          snapshotIsOlder(responseSnapshot, latestSnapshotAtResponse) ||
          sameTimestampSnapshotAdvancedDuringSave;
        const savedSnapshot = responseIsOlder ? latestSnapshotAtResponse : responseSnapshot;
        latestSnapshotRef.current = savedSnapshot;
        setLatestSnapshot(savedSnapshot);
        const draftChangedDuringSave = draftRevisionRef.current !== requestRevision;
        const currentDraft = draftRef.current;
        const nextDraft = {
          title:
            draftChangedDuringSave && currentDraft.title !== requestDraft.title
              ? currentDraft.title
              : payload.title === undefined && requestDraft.title !== baseSnapshot.title
                ? requestDraft.title
                : responseIsOlder &&
                    payload.title !== undefined &&
                    requestDraft.title !== savedSnapshot.title
                  ? requestDraft.title
                  : savedSnapshot.title,
          description:
            draftChangedDuringSave && currentDraft.description !== requestDraft.description
              ? currentDraft.description
              : payload.description === undefined &&
                  requestDraft.description !== baseSnapshot.description
                ? requestDraft.description
                : responseIsOlder &&
                    payload.description !== undefined &&
                    requestDraft.description !== savedSnapshot.description
                  ? requestDraft.description
                  : savedSnapshot.description,
        };
        replaceDraft(nextDraft);
        const hasDraftAgainstNewerSnapshot =
          nextDraft.title !== savedSnapshot.title ||
          nextDraft.description !== savedSnapshot.description;
        setConflict(
          (keepConflictOnLocalEdit && draftChangedDuringSave) ||
            (responseIsOlder && hasDraftAgainstNewerSnapshot)
        );
        setSaveError(null);
      } catch (error) {
        if (
          cardRef.current.id === requestCardId &&
          cardIdRef.current === requestCardId &&
          saveRequestIdRef.current === requestId &&
          getAuthSessionGeneration() === requestSessionGeneration
        ) {
          setConflict(true);
          setSaveError(getUserFacingApiError(error, "Could not save your changes."));
          if (throwOnError) throw error;
        }
      } finally {
        if (
          cardRef.current.id === requestCardId &&
          cardIdRef.current === requestCardId &&
          saveRequestIdRef.current === requestId &&
          getAuthSessionGeneration() === requestSessionGeneration
        ) {
          pendingSaveRef.current = null;
          setSaving(false);
        }
      }
    },
    [onUpdate, replaceDraft, setConflict, setSaving]
  );

  const saveField = React.useCallback(
    async (field: "title" | "description") => {
      if (isConflictRef.current || isSavingRef.current) return;
      const value = draftRef.current[field];
      const normalizedValue = field === "title" ? value.trim() : value;
      if (!normalizedValue || normalizedValue === latestSnapshotRef.current[field]) return;
      const payload: UpdateCardInput = { updatedAt: latestSnapshotRef.current.updatedAt };
      if (field === "title") payload.title = normalizedValue;
      else payload.description = normalizedValue;
      await sendUpdate(payload, { throwOnError: true, keepConflictOnLocalEdit: false });
    },
    [sendUpdate]
  );

  const saveTitle = React.useCallback(() => saveField("title"), [saveField]);
  const saveDescription = React.useCallback(() => saveField("description"), [saveField]);

  const save = React.useCallback(async () => {
    if (!isConflictRef.current || isSavingRef.current) return;
    const currentDraft = draftRef.current;
    const currentSnapshot = latestSnapshotRef.current;
    const title = currentDraft.title.trim();
    if (!title) {
      setSaveError("Title cannot be empty.");
      return;
    }
    const payload: UpdateCardInput = { updatedAt: currentSnapshot.updatedAt };
    if (title !== currentSnapshot.title) payload.title = title;
    if (currentDraft.description !== currentSnapshot.description) {
      payload.description = currentDraft.description;
    }
    if (payload.title === undefined && payload.description === undefined) {
      replaceDraft(toDraft(currentSnapshot));
      setConflict(false);
      setSaveError(null);
      return;
    }
    await sendUpdate(payload, { keepConflictOnLocalEdit: true });
  }, [replaceDraft, sendUpdate, setConflict]);

  return {
    draft,
    latestSnapshot,
    isConflict,
    isSaving,
    saveError,
    setTitle,
    setDescription,
    saveTitle,
    saveDescription,
    save,
  };
}
