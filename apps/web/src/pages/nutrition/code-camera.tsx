import { useEffect, useRef, useState } from 'react';
import { barcodeCopy } from './copy';
import { SteadyCode } from './barcode';
import { say } from '../../say';

const pauseMs = 120;

/**
 * Reads a barcode with the camera while it is on the screen (021/FR-001, FR-004). Without a camera
 * or the permission it says so, and the field beside it still takes the code.
 */
export function CodeCamera({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'opening' | 'reading' | 'unavailable'>('opening');
  const report = useRef(onCode);
  report.current = onCode;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const stop = () => {
      closed = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
    const start = async () => {
      const [opened, { default: BarcodeDecoder }] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: 'environment', width: { ideal: 1280 } },
        }).then((one) => {
          stream = one;
          return one;
        }),
        import('./barcode-decoder'),
      ]);
      if (closed || video.current === null) {
        stop();
        return;
      }
      const screen = video.current;
      screen.srcObject = opened;
      await screen.play();
      const decoder = new BarcodeDecoder();
      const steady = new SteadyCode();
      const look = () => {
        if (closed) {
          return;
        }
        const code = steady.accept(decoder.read(screen));
        if (code === null) {
          timer = setTimeout(look, pauseMs);
        } else {
          stop();
          report.current(code);
        }
      };
      setState('reading');
      look();
    };
    // `mediaDevices` is missing outside HTTPS, which lands here as well.
    start().catch(() => {
      if (!closed) {
        stop();
        setState('unavailable');
      }
    });
    return () => {
      stop();
    };
  }, []);

  if (state === 'unavailable') {
    return <p role="status" data-testid="barcode-no-camera" className="rounded-lg border border-border bg-elevated p-3 text-sm">{barcodeCopy.noCamera}</p>;
  }
  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl border border-border bg-black">
        <video ref={video} muted playsInline aria-label={say('Imagem da câmera')} className="aspect-video w-full object-cover" />
        <span className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 bg-primary" aria-hidden />
      </div>
      <p role="status" className="text-sm text-muted">{state === 'opening' ? say('Abrindo a câmera…') : barcodeCopy.aim}</p>
    </div>
  );
}
