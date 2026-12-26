import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';

/** Operator voice and video for a customer identity check or a test session. */
export function OperatorAttendancePage() {
  const { id = '' } = useParams();
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const token = session?.token ?? '';
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const localStream = useRef<MediaStream | null>(null);
  const remoteStream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [status, setStatus] = useState(t('Atendimento', 'Attendance'));
  const [both, setBoth] = useState(false);

  useEffect(() => {
    if (!token || !id) return undefined;
    let stopped = false;
    const pull = async () => {
      try {
        const view = await api.readOperatorAttendance(token, id);
        if (!stopped) setBoth(view.professionalConsent && view.patientConsent);
      } catch {
        // A poll that loses the session or the row must not reject unhandled.
      }
    };
    void pull();
    const timer = window.setInterval(() => { void pull(); }, 1000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [id, token]);

  useEffect(() => {
    if (!token || !id) return undefined;
    let stopped = false;
    const connection = new RTCPeerConnection();
    const pendingIce: RTCIceCandidateInit[] = [];
    connection.ontrack = (event) => {
      const stream = event.streams[0];
      if (!stream) return;
      remoteStream.current = stream;
      if (remoteVideo.current) remoteVideo.current.srcObject = stream;
    };
    connection.onicecandidate = (event) => {
      if (!event.candidate) return;
      void api.sendOperatorAttendanceSignal(
        token,
        id,
        'ice',
        JSON.stringify(event.candidate),
      );
    };
    const endCall = () => {
      stopped = true;
      connection.close();
      localStream.current?.getTracks().forEach((track) => track.stop());
      remoteStream.current?.getTracks().forEach((track) => track.stop());
      setStatus(t(
        'A conexão direta não abriu.',
        'The direct connection did not open.',
      ));
    };
    connection.oniceconnectionstatechange = () => {
      if (connection.iceConnectionState === 'failed') endCall();
    };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed') endCall();
    };
    const start = async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      localStream.current = stream;
      if (localVideo.current) localVideo.current.srcObject = stream;
      stream.getTracks().forEach((track) => connection.addTrack(track, stream));
      const existing = await api.operatorAttendanceSignals(token, id);
      if (!existing.some((signal) => signal.kind === 'offer')) {
        const offer = await connection.createOffer();
        await connection.setLocalDescription(offer);
        await api.sendOperatorAttendanceSignal(token, id, 'offer', JSON.stringify(offer));
      }
      const seen = new Set<string>();
      const poll = async () => {
        if (stopped) return;
        const signals = await api.operatorAttendanceSignals(token, id);
        await signals.reduce(async (chain, signal) => {
          await chain;
          if (seen.has(signal.id) || signal.kind === 'offer') {
            seen.add(signal.id);
            return;
          }
          seen.add(signal.id);
          if (signal.kind === 'answer' && connection.signalingState === 'have-local-offer') {
            const remote = JSON.parse(signal.payload) as RTCSessionDescriptionInit;
            await connection.setRemoteDescription(remote);
            await pendingIce.reduce(async (iceChain, candidate) => {
              await iceChain;
              await connection.addIceCandidate(candidate);
            }, Promise.resolve());
            pendingIce.length = 0;
          } else if (signal.kind === 'ice') {
            const candidate = JSON.parse(signal.payload) as RTCIceCandidateInit;
            if (!connection.currentRemoteDescription) pendingIce.push(candidate);
            else await connection.addIceCandidate(candidate);
          }
        }, Promise.resolve());
        window.setTimeout(() => { void poll(); }, 1000);
      };
      await poll();
    };
    start().catch(() => endCall());
    return () => {
      stopped = true;
      connection.close();
      localStream.current?.getTracks().forEach((track) => track.stop());
    };
  }, [id, t, token]);

  const consent = async () => {
    if (!await confirmWrite(t('Consentir com a gravação?', 'Consent to recording?'), id)) return;
    const view = await api.consentOperatorAttendance(token, id);
    setBoth(view.professionalConsent && view.patientConsent);
  };

  const record = async () => {
    if (!both) {
      setStatus(t(
        'A gravação espera o sim das duas partes.',
        'Recording waits for both parties to agree.',
      ));
      return;
    }
    const local = localStream.current;
    const remote = remoteStream.current;
    if (!local || !remote) {
      setStatus(t(
        'A gravação espera a conexão das duas partes.',
        'Recording waits for both parties to connect.',
      ));
      return;
    }
    if (!await confirmWrite(t('Gravar e salvar o atendimento?', 'Record and save attendance?'), id)) return;
    const mixed = new MediaStream([...local.getTracks(), ...remote.getTracks()]);
    const chunks: Blob[] = [];
    const media = new MediaRecorder(mixed);
    recorder.current = media;
    media.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
    media.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        void api.saveOperatorAttendanceRecording(token, id, result)
          .then(() => setStatus(t('Gravação guardada.', 'Recording stored.')));
      };
      reader.readAsDataURL(blob);
    };
    media.start();
    setStatus(t('Gravando.', 'Recording.'));
  };

  return (
    <main className="space-y-4">
      {writeDialog}
      <h1 className="text-2xl font-semibold">{t('Atendimento', 'Attendance')}</h1>
      <p className="text-sm">{status}</p>
      <p className="text-sm text-muted">{`/atendimento/${id}`}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <video ref={localVideo} autoPlay muted playsInline className="w-full rounded-xl bg-black" />
        <video ref={remoteVideo} autoPlay playsInline className="w-full rounded-xl bg-black" />
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="min-h-11 whitespace-nowrap rounded-lg border px-4"
          onClick={() => { void consent(); }}
        >
          {t('Consentir gravação', 'Consent to recording')}
        </button>
        <button
          type="button"
          className="min-h-11 whitespace-nowrap rounded-lg border px-4"
          onClick={() => { void record(); }}
        >
          {t('Gravar', 'Record')}
        </button>
        <button
          type="button"
          className="min-h-11 whitespace-nowrap rounded-lg border px-4"
          onClick={() => recorder.current?.stop()}
        >
          {t('Parar', 'Stop')}
        </button>
      </div>
    </main>
  );
}
