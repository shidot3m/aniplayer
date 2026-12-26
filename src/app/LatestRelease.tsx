import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useState } from "react";
import { call } from "@/shared/lib/ipc";

const repository = "shidot3m/aniplayer";

export function LatestRelease() {
  const [available, setAvailable] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      if (await call<boolean>("app_is_installed")) return;
      const current = await getVersion();
      const response = await fetch(
        `https://github.com/${repository}/releases/download/latest/latest.json`,
        { signal: controller.signal },
      );
      if (!response.ok) return;
      const { version } = await response.json();
      const valid = /^\d+\.\d+\.\d+$/;
      if (typeof version !== "string" || !valid.test(version) || !valid.test(current)) return;
      const installed = current.split(".").map(Number);
      const candidate = version.split(".").map(Number);
      const index = candidate.findIndex((part, i) => part !== installed[i]);
      if (index >= 0 && candidate[index] > installed[index] && !controller.signal.aborted) {
        setAvailable(version);
      }
    }
    void check().catch(() => setAvailable(""));
    return () => controller.abort();
  }, []);
  if (!available) return null;
  return (
    <a
      className="text-accent hover:underline"
      href={`https://github.com/${repository}/releases/download/latest/Aniplayer-portable.zip`}
      target="_blank"
      rel="noreferrer"
    >
      Доступна версия {available}
    </a>
  );
}
