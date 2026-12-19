import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { api } from '../api';
import { useSession } from '../session';

/** Voice and video between one professional and one patient. Recording waits for both consents. */
export function AttendancePage() {
  const { id = '' } = useParams();
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [status, setStatus] = useState('Atendimento');
  const [both, setBoth] = useState(false);

  useEffect(() => {
    if (!token || !id) return undefined;
    let stopped = false;
    const connection = new RTCPeerConnection();
    peer.current = connection;
    connection.ontrack = (event) => {
      const stream = event.streams[0];
      if (remoteVideo.current && stream) remoteVideo.current.srcObject = stream;
    };
    connection.onicecandidate = (event) => {
      if (!event.candidate) return;
      void api.sendAttendanceSignal(token, id, 'ice', JSON.stringify(event.candidate));
    };
    const start = async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      if (localVideo.current) localVideo.current.srcObject = stream;
      stream.getTracks().forEach((track) => connection.addTrack(track, stream));
      const view = await api.readAttendance(token, id);
      if (view.professionalConsent && view.patientConsent) setBoth(true);
      const existing = await api.attendanceSignals(token, id);
      const mineEmail = state.status === 'signed_in' ? state.session.email : '';
      if (!existing.some((signal) => signal.kind === 'offer') && mineEmail) {
        const offer = await connection.createOffer();
        await connection.setLocalDescription(offer);
        await api.sendAttendanceSignal(token, id, 'offer', JSON.stringify(offer));
      }
      const seen = new Set<string>();
      const poll = async () => {
        if (stopped) return;
        const signals = await api.attendanceSignals(token, id);
        await signals.reduce(async (chain, signal) => {
          await chain;
          if (seen.has(signal.id)) return;
          if (signal.kind === 'offer' && connection.signalingState !== 'stable') return;
          seen.add(signal.id);
          if (signal.kind === 'offer') {
            const remote = JSON.parse(signal.payload) as RTCSessionDescriptionInit;
            await connection.setRemoteDescription(remote);
            const answer = await connection.createAnswer();
            await connection.setLocalDescription(answer);
            await api.sendAttendanceSignal(token, id, 'answer', JSON.stringify(answer));
          } else if (signal.kind === 'answer' && !connection.currentRemoteDescription) {
            const remote = JSON.parse(signal.payload) as RTCSessionDescriptionInit;
            await connection.setRemoteDescription(remote);
          } else if (signal.kind === 'ice') {
            await connection.addIceCandidate(JSON.parse(signal.payload) as RTCIceCandidateInit);
          }
        }, Promise.resolve());
        const latest = await api.readAttendance(token, id);
        setBoth(latest.professionalConsent && latest.patientConsent);
        window.setTimeout(() => { void poll(); }, 1000);
      };
      await poll();
    };
    start().catch(() => setStatus('A conexão direta não abriu.'));
    return () => {
      stopped = true;
      connection.close();
    };
  }, [id, state, token]);

  const consent = async () => {
    const view = await api.consentAttendance(token, id);
    setBoth(view.professionalConsent && view.patientConsent);
  };

  const record = async () => {
    if (!both) {
      setStatus('A gravação espera o sim das duas partes.');
      return;
    }
    const stream = localVideo.current?.srcObject;
    if (!(stream instanceof MediaStream)) return;
    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream);
    recorder.current = media;
    media.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
    media.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        void api.saveAttendanceRecording(token, id, result).then(() => setStatus('Gravação guardada.'));
      };
      reader.readAsDataURL(blob);
    };
    media.start();
    setStatus('Gravando.');
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <h1 className="text-2xl font-semibold">Atendimento</h1>
      <p className="mt-2 text-sm">{status}</p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <video ref={localVideo} autoPlay muted playsInline className="w-full rounded-xl bg-black" />
        <video ref={remoteVideo} autoPlay playsInline className="w-full rounded-xl bg-black" />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="min-h-11 rounded-lg border px-4" onClick={() => { void consent(); }}>
          Consentir gravação
        </button>
        <button type="button" className="min-h-11 rounded-lg border px-4" onClick={() => { void record(); }}>
          Gravar
        </button>
        <button
          type="button"
          className="min-h-11 rounded-lg border px-4"
          onClick={() => recorder.current?.stop()}
        >
          Parar
        </button>
      </div>
    </main>
  );
}
