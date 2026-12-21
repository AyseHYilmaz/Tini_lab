import type {
  PronunciationEntry,
  StoredHistoryItem,
  VoiceProfile,
} from "../types/studio";
import { createStarterProfiles } from "./presets";

const PROFILES_KEY = "tr_voice_studio_profiles_v1";
const PROFILES_MIGRATION_V2_KEY = "tr_voice_studio_profiles_migrated_v2";
const PROFILES_MIGRATION_V3_KEY = "tr_voice_studio_profiles_migrated_v3";
const DICTIONARY_KEY = "tr_voice_studio_dictionary_v1";

const IDB_NAME = "tr_voice_studio_db";
const IDB_VERSION = 1;
const HISTORY_STORE = "generation_history";
const MAX_HISTORY_ITEMS = 30;

export function loadVoiceProfiles(): VoiceProfile[] {
  try {
    const starters = createStarterProfiles();
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) {
      saveVoiceProfiles(starters);
      localStorage.setItem(PROFILES_MIGRATION_V2_KEY, "1");
      return starters;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      saveVoiceProfiles(starters);
      localStorage.setItem(PROFILES_MIGRATION_V2_KEY, "1");
      return starters;
    }
    let profiles = parsed as VoiceProfile[];
    // Remove inherited private/unverified IDs from old built-in profiles only.
    if (!localStorage.getItem(PROFILES_MIGRATION_V3_KEY)) {
      profiles = profiles.map((profile) => {
        const replacement = starters.find((starter) => starter.id === profile.id);
        if (profile.isDefaultPreset && replacement && (
          profile.voiceId.startsWith("voice_") || profile.voiceId === "tr-tr-tutor-1" || profile.voiceId === "tr-tr-storyteller-1"
        )) return { ...profile, voiceId: replacement.voiceId, voiceDisplayName: replacement.voiceDisplayName, voiceType: replacement.voiceType, description: replacement.description };
        return profile;
      });
      saveVoiceProfiles(profiles);
      localStorage.setItem(PROFILES_MIGRATION_V3_KEY, "1");
    }
    // One-time merge so existing browsers immediately see the newly designed voice profile
    if (!localStorage.getItem(PROFILES_MIGRATION_V2_KEY)) {
      const target = starters.find((p) => p.id === "preset-derin-net-profesyonel");
      if (target && !profiles.some((p) => p.id === target.id || p.voiceId === target.voiceId)) {
        const merged = [target, ...profiles];
        saveVoiceProfiles(merged);
        localStorage.setItem(PROFILES_MIGRATION_V2_KEY, "1");
        return merged;
      }
      localStorage.setItem(PROFILES_MIGRATION_V2_KEY, "1");
    }
    return profiles;
  } catch {
    return createStarterProfiles();
  }
}

export function saveVoiceProfiles(profiles: VoiceProfile[]): void {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadDictionary(): PronunciationEntry[] {
  try {
    const raw = localStorage.getItem(DICTIONARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PronunciationEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveDictionary(entries: PronunciationEntry[]): void {
  try {
    localStorage.setItem(DICTIONARY_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB desteklenmiyor."));
      return;
    }
    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(HISTORY_STORE)) {
        db.createObjectStore(HISTORY_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error("Yerel geçmiş veritabanı açılamadı."));
  });
}

export async function listHistoryItems(): Promise<StoredHistoryItem[]> {
  try {
    const db = await openHistoryDb();
    return await new Promise<StoredHistoryItem[]>((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, "readonly");
      const store = tx.objectStore(HISTORY_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result || []) as StoredHistoryItem[];
        items.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveHistoryItem(item: StoredHistoryItem): Promise<void> {
  try {
    const db = await openHistoryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, "readwrite");
      const store = tx.objectStore(HISTORY_STORE);
      store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    // Enforce maximum stored history items to keep local storage tidy
    const all = await listHistoryItems();
    if (all.length > MAX_HISTORY_ITEMS) {
      const toRemove = all.slice(MAX_HISTORY_ITEMS);
      const tx = db.transaction(HISTORY_STORE, "readwrite");
      const store = tx.objectStore(HISTORY_STORE);
      for (const old of toRemove) {
        store.delete(old.id);
      }
    }
  } catch {
    // Non-fatal if IndexedDB is blocked in private mode
  }
}

export async function deleteHistoryItem(id: string): Promise<void> {
  try {
    const db = await openHistoryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, "readwrite");
      const store = tx.objectStore(HISTORY_STORE);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

export async function clearAllHistoryItems(): Promise<void> {
  try {
    const db = await openHistoryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, "readwrite");
      const store = tx.objectStore(HISTORY_STORE);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}
