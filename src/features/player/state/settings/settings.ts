import { defaultSettingsAdapter, type SettingsAdapter } from "./settingsAdapters";
import {
  readSettings,
  type SettingKey,
  type SettingsValues,
  serializeSetting,
} from "./settingsSchema";

/**
 * Reads every Setting in one operation: the adapter answers the whole row set and the schema
 * decides what each row means. An unavailable backend or unreadable row answers with the
 * default, never a failed start.
 */
export async function loadSettings(
  adapter: SettingsAdapter = defaultSettingsAdapter(),
): Promise<SettingsValues> {
  try {
    return readSettings(await adapter.loadAll());
  } catch (error) {
    console.error(error);
    return readSettings({});
  }
}

/** Writes one validated Setting; persistence is best-effort, like the playback it configures. */
export async function saveSetting<K extends SettingKey>(
  key: K,
  value: SettingsValues[K],
  adapter: SettingsAdapter = defaultSettingsAdapter(),
): Promise<void> {
  const row = serializeSetting(key, value);
  if (!row) return;
  try {
    await adapter.save(row.key, row.value);
  } catch (error) {
    console.error(error);
  }
}
