import { useState } from "react";
import { Dialog, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { HotkeysTab } from "./HotkeysTab";
import { PlaybackTab } from "./PlaybackTab";

export interface SettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

type SettingsTab = "playback" | "hotkeys";

function isSettingsTab(value: string): value is SettingsTab {
  return value === "playback" || value === "hotkeys";
}

export function SettingsDialog({ isOpen, onClose }: SettingsDialogProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("playback");

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      className="flex h-[min(78vh,36rem)] max-w-[640px] flex-col"
    >
      <DialogHeader className="mb-0 shrink-0">
        <DialogTitle>Настройки</DialogTitle>
      </DialogHeader>

      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (isSettingsTab(value)) setActiveTab(value);
        }}
        className="mt-4 flex min-h-0 flex-1 flex-col"
      >
        <TabsList className="shrink-0 gap-6">
          <TabsTrigger value="playback" className="px-0.5 pb-3 pt-0 text-xs">
            Воспроизведение
          </TabsTrigger>
          <TabsTrigger value="hotkeys" className="px-0.5 pb-3 pt-0 text-xs">
            Горячие клавиши
          </TabsTrigger>
        </TabsList>

        <TabsContent value="playback" className="mt-0 min-h-0 flex-1 overflow-y-auto pr-1">
          <PlaybackTab />
        </TabsContent>
        <TabsContent value="hotkeys" className="mt-0 min-h-0 flex-1 overflow-y-auto pr-1">
          <HotkeysTab isOpen={isOpen} />
        </TabsContent>
      </Tabs>
    </Dialog>
  );
}
