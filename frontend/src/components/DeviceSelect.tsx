import { Label, ListBox, Select } from '@heroui/react';
import type { DevicePrefs } from '@/lib/mediaPrefs';

/** Selector de un tipo de dispositivo (micrófono, cámara o parlante). */
export default function DeviceSelect({
  devices,
  kind,
  label,
  value,
  onChange,
}: {
  devices: MediaDeviceInfo[];
  kind: keyof DevicePrefs;
  label: string;
  value: string | undefined;
  onChange: (kind: keyof DevicePrefs, deviceId: string) => void;
}) {
  const options = devices.filter((d) => d.kind === kind);
  if (options.length === 0) return null;
  return (
    <Select
      className="w-full"
      value={value && options.some((o) => o.deviceId === value) ? value : options[0].deviceId}
      onChange={(next) => onChange(kind, String(next))}
    >
      <Label className="text-xs font-medium text-ink-200">{label}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((d, i) => (
            <ListBox.Item key={d.deviceId || i} id={d.deviceId} textValue={d.label || `${label} ${i + 1}`}>
              {d.label || `${label} ${i + 1}`}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
