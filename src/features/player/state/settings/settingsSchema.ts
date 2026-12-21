import type { PlayerHotkeysConfig, VideoQuality } from "@/shared/types";
import { ANIME4K_PRESETS, DEFAULT_ANIME4K_PRESET, DEFAULT_HOTKEYS } from "../playerStoreDefaults";

/** Every persisted user preference, by its logical name. */
export interface SettingsValues {
  volume: number;
  preferredQuality: VideoQuality;
  anime4kPreset: string;
  anime4kEnabled: boolean;
  hotkeys: PlayerHotkeysConfig;
}

export type SettingKey = keyof SettingsValues;

/**
 * One Setting's shape: the storage key it is written under, the value it takes when nothing
 * valid is stored, and the parse -> validate -> serialize rules in between. `parse` turns the
 * stored text into a candidate and `validate` accepts, repairs or rejects it, so no Setting
 * reaches the app unchecked.
 */
export interface SettingDefinition<T> {
  readonly key: string;
  readonly defaultValue: T;
  readonly parse: (raw: string) => T | null;
  readonly validate: (value: T) => T | null;
  readonly serialize: (value: T) => string;
}

const QUALITIES: VideoQuality[] = ["1080p", "720p", "480p"];

/** The one Volume rule: a finite number brought into 0..100, or null when it is not a number. */
export function clampVolume(value: number): number | null {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
}

/**
 * The one declaration of every Setting: its key, default, parse, validation and serialization.
 * A stored row is meaningful only through this map; anything it does not name is ignored.
 */
export const SETTINGS: { [K in SettingKey]: SettingDefinition<SettingsValues[K]> } = {
  volume: {
    key: "volume",
    defaultValue: 80,
    parse: (raw) => {
      const text = raw.trim();
      if (text === "") return null;
      const value = Number(text);
      return Number.isFinite(value) ? value : null;
    },
    validate: (value) => clampVolume(value),
    serialize: (value) => String(value),
  },
  preferredQuality: {
    key: "preferred_quality",
    defaultValue: "1080p",
    parse: (raw) => raw as VideoQuality,
    validate: (value) => (QUALITIES.includes(value) ? value : null),
    serialize: (value) => value,
  },
  anime4kPreset: {
    key: "anime4k_preset",
    defaultValue: DEFAULT_ANIME4K_PRESET,
    parse: (raw) => raw,
    validate: (value) => (ANIME4K_PRESETS.some((preset) => preset.id === value) ? value : null),
    serialize: (value) => value,
  },
  anime4kEnabled: {
    key: "anime4k_enabled",
    defaultValue: true,
    parse: (raw) => (raw === "true" ? true : raw === "false" ? false : null),
    validate: (value) => value,
    serialize: (value) => String(value),
  },
  hotkeys: {
    key: "hotkeys",
    defaultValue: DEFAULT_HOTKEYS,
    parse: (raw) => {
      try {
        const parsed: unknown = JSON.parse(raw);
        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
          ? (parsed as PlayerHotkeysConfig)
          : null;
      } catch {
        return null;
      }
    },
    validate: (value) => {
      const merged: PlayerHotkeysConfig = { ...DEFAULT_HOTKEYS };
      for (const action of Object.keys(DEFAULT_HOTKEYS) as (keyof PlayerHotkeysConfig)[]) {
        const code = value[action];
        if (typeof code === "string" && code.length > 0) merged[action] = code;
      }
      return merged;
    },
    serialize: (value) => JSON.stringify(value),
  },
};

function readSetting<T>(definition: SettingDefinition<T>, stored: Record<string, string>): T {
  const raw = stored[definition.key];
  if (raw === undefined) return definition.defaultValue;
  const parsed = definition.parse(raw);
  const validated = parsed === null ? null : definition.validate(parsed);
  return validated ?? definition.defaultValue;
}

/** Applies the schema to the stored rows: unknown keys are ignored, broken values fall back. */
export function readSettings(stored: Record<string, string>): SettingsValues {
  return {
    volume: readSetting(SETTINGS.volume, stored),
    preferredQuality: readSetting(SETTINGS.preferredQuality, stored),
    anime4kPreset: readSetting(SETTINGS.anime4kPreset, stored),
    anime4kEnabled: readSetting(SETTINGS.anime4kEnabled, stored),
    hotkeys: readSetting(SETTINGS.hotkeys, stored),
  };
}

export interface StoredSetting {
  key: string;
  value: string;
}

/** The row a Setting writes, or null when the value is not one the schema accepts. */
export function serializeSetting<K extends SettingKey>(
  key: K,
  value: SettingsValues[K],
): StoredSetting | null {
  const definition = SETTINGS[key];
  const validated = definition.validate(value);
  return validated === null
    ? null
    : { key: definition.key, value: definition.serialize(validated) };
}
