import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@heroui/react';
import { Mic, MicOff, Video, VideoOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DeviceSelect from '@/components/DeviceSelect';
import UserAvatar from '@/components/UserAvatar';
import { audioConstraints, getDevicePrefs, setDevicePref, videoConstraints, type DevicePrefs } from '@/lib/mediaPrefs';
import { useNotificationStore } from '@/stores/notificationStore';
import { useAuthStore } from '@/stores/authStore';

interface CallPreJoinProps {
  /** Videollamada: arranca con cámara (salvo "entrar sin cámara"). */
  withVideo: boolean;
  onJoin: (opts: { stream: MediaStream; micOff: boolean; camOff: boolean }) => void;
  onCancel: () => void;
}

/**
 * Vista previa antes de entrar a una llamada grupal: cámara, nivel del
 * micrófono, elegir dispositivos y entrar con micrófono/cámara prendidos o no.
 * El stream que se abre acá es el que usa la llamada (no se pide dos veces).
 */
export default function CallPreJoin({ withVideo, onJoin, onCancel }: CallPreJoinProps) {
  const { t } = useTranslation();
  const settings = useNotificationStore((s) => s.settings);
  const self = useAuthStore((s) => s.user);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [micOff, setMicOff] = useState(Boolean(settings?.join_muted));
  const [camOff, setCamOff] = useState(!withVideo || Boolean(settings?.join_camera_off));
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [prefs, setPrefs] = useState<DevicePrefs>(getDevicePrefs);
  const [level, setLevel] = useState(0);
  const [failed, setFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // El stream pasa a la llamada al entrar: ahí no hay que cortarlo al desmontar.
  const handedOver = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);

  const open = useCallback(async () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints(settings, prefs.audioinput),
        video: withVideo ? videoConstraints(prefs.videoinput) : false,
      });
      streamRef.current = next;
      setStream(next);
      setFailed(false);
      navigator.mediaDevices.enumerateDevices().then(setDevices).catch(() => setDevices([]));
    } catch {
      setFailed(true);
    }
  }, [settings, prefs.audioinput, prefs.videoinput, withVideo]);

  useEffect(() => { void open(); }, [open]);
  useEffect(() => () => {
    if (!handedOver.current) streamRef.current?.getTracks().forEach((tr) => tr.stop());
  }, []);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
  }, [stream]);

  // Barra de nivel del micrófono, para ver que el que se eligió funciona.
  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) return;
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    let frame = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
      setLevel(Math.min(1, peak / 64));
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      void ctx.close().catch(() => {});
      setLevel(0);
    };
  }, [stream]);

  const choose = (kind: keyof DevicePrefs, deviceId: string) => {
    setDevicePref(kind, deviceId || null);
    setPrefs(getDevicePrefs());
  };

  const join = () => {
    if (!stream) return;
    handedOver.current = true;
    onJoin({ stream, micOff, camOff });
  };

  const showVideo = !!stream && stream.getVideoTracks().length > 0 && !camOff;

  return (
    <div className="flex flex-col gap-4">
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-ink-900 ring-1 ring-white/10">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full -scale-x-100 object-cover transition-opacity ${showVideo ? 'opacity-100' : 'opacity-0'}`}
        />
        {!showVideo && (
          <div className="absolute inset-0 flex items-center justify-center echo-grad-brand-soft">
            <UserAvatar user={{ display_name: self?.display_name, avatar_url: self?.avatar_url }} size="lg" />
          </div>
        )}
        <div className="absolute inset-x-3 bottom-3 flex items-center gap-2">
          <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
            <span
              className="h-full rounded-full bg-success transition-[width] duration-75"
              style={{ width: `${micOff ? 0 : Math.round(level * 100)}%` }}
            />
          </span>
        </div>
      </div>

      {failed && <p className="text-sm text-echo-dnd">{t('call.permissionDenied')}</p>}

      <div className="flex items-center justify-center gap-3">
        <Button
          isIconOnly
          onPress={() => setMicOff((v) => !v)}
          aria-label={micOff ? t('call.unmute') : t('call.mute')}
          className={`h-12 w-12 rounded-full ${micOff ? 'bg-ink-600 text-ink-100' : 'bg-ink-700 text-foreground hover:bg-ink-600'}`}
        >
          {micOff ? <MicOff size={20} /> : <Mic size={20} />}
        </Button>
        {withVideo && (
          <Button
            isIconOnly
            onPress={() => setCamOff((v) => !v)}
            aria-label={camOff ? t('call.cameraOn') : t('call.cameraOff')}
            className={`h-12 w-12 rounded-full ${camOff ? 'bg-ink-600 text-ink-100' : 'bg-ink-700 text-foreground hover:bg-ink-600'}`}
          >
            {camOff ? <VideoOff size={20} /> : <Video size={20} />}
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <DeviceSelect devices={devices} kind="audioinput" label={t('call.devices.microphone')} value={prefs.audioinput} onChange={choose} />
        {withVideo && (
          <DeviceSelect devices={devices} kind="videoinput" label={t('call.devices.camera')} value={prefs.videoinput} onChange={choose} />
        )}
      </div>

      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onPress={onCancel}>{t('call.preview.cancel')}</Button>
        <Button className="flex-1 bg-success text-white" isDisabled={!stream} onPress={join}>{t('call.preview.join')}</Button>
      </div>
    </div>
  );
}
