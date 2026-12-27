const blue = '#8da4ff';
const track = '#22304d';

export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const step = bytes < 1 ? 0 : Math.min(units.length - 1, Math.floor(Math.log2(bytes) / 10));
  const value = bytes / 1024 ** step;
  return `${value.toFixed(step === 0 ? 0 : 1).replace('.', ',')} ${units[step]}`;
}

export function formatTime(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ${minutes % 60} min` : `${Math.floor(hours / 24)} dias`;
}

export function toneOf(percent: number): string {
  if (percent >= 90) {
    return '#fb7185';
  }
  return percent >= 75 ? '#fbbf24' : blue;
}

function frame(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d');
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!context || width === 0) {
    return null;
  }
  const ratio = window.devicePixelRatio || 1;
  const size = [Math.floor(width * ratio), Math.floor(height * ratio)] as const;
  if (canvas.width !== size[0] || canvas.height !== size[1]) {
    Object.assign(canvas, { width: size[0], height: size[1] });
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  return { context, width, height };
}

export function drawRing(canvas: HTMLCanvasElement, percent: number | null): void {
  const drawing = frame(canvas);
  if (!drawing) {
    return;
  }
  const { context, width, height } = drawing;
  const radius = Math.min(width, height) / 2 - 6;
  const ring = (end: number, color: string) => {
    context.beginPath();
    context.arc(width / 2, height / 2, radius, -Math.PI / 2, -Math.PI / 2 + end * Math.PI * 2);
    context.lineWidth = 8;
    context.strokeStyle = color;
    context.stroke();
  };
  ring(1, track);
  if (percent !== null) {
    ring(Math.min(1, Math.max(0, percent / 100)), toneOf(percent));
  }
  context.fillStyle = '#e2e8f0';
  context.font = '600 16px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(percent === null ? '—' : `${Math.round(percent)}%`, width / 2, height / 2);
}

/** A line from 0 to 100, so that a quiet server looks quiet. */
export function drawLine(canvas: HTMLCanvasElement, values: readonly number[]): void {
  const drawing = frame(canvas);
  if (!drawing || values.length < 2) {
    return;
  }
  const { context, width, height } = drawing;
  context.beginPath();
  values.forEach((value, index) => {
    context.lineTo(
      (index / (values.length - 1)) * width,
      height - 2 - (Math.min(100, Math.max(0, value)) / 100) * (height - 4),
    );
  });
  context.lineWidth = 2;
  context.strokeStyle = blue;
  context.stroke();
  context.lineTo(width, height);
  context.lineTo(0, height);
  context.closePath();
  context.fillStyle = 'rgb(141 164 255 / 15%)';
  context.fill();
}

export function drawCores(canvas: HTMLCanvasElement, cores: readonly number[]): void {
  const drawing = frame(canvas);
  if (!drawing) {
    return;
  }
  const { context, width, height } = drawing;
  const each = width / Math.max(1, cores.length);
  cores.forEach((value, index) => {
    context.fillStyle = track;
    context.fillRect(index * each + 1, 0, each - 2, height);
    const tall = (Math.min(100, value) / 100) * height;
    context.fillStyle = toneOf(value);
    context.fillRect(index * each + 1, height - tall, each - 2, tall);
  });
}
