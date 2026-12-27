import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiFailure } from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';
import { useProfessional } from './professional/session';
import { ProfessionalFrame } from './professional/frame';

import { say, spoken } from '../say';

type AttendanceCopy = {
  title: string;
  waiting: string;
  consent: string;
  record: string;
  stop: string;
  consentWait: string;
  connectWait: string;
  saved: string;
  recording: string;
  failed: string;
  deleteRecording: string;
};

const attendanceCopySource: AttendanceCopy = spoken({
  title: 'Atendimento',
  waiting: 'Atendimento',
  consent: 'Consentir gravação',
  record: 'Gravar',
  stop: 'Parar',
  consentWait: 'A gravação espera o sim das duas partes.',
  connectWait: 'A gravação espera a conexão das duas partes.',
  saved: 'Gravação guardada.',
  recording: 'Gravando.',
  failed: 'A conexão direta não abriu.',
  deleteRecording: 'Apagar gravação',
});

function spokenCopy(copy: AttendanceCopy): AttendanceCopy {
  return {
    title: say(copy.title),
    waiting: say(copy.waiting),
    consent: say(copy.consent),
    record: say(copy.record),
    stop: say(copy.stop),
    consentWait: say(copy.consentWait),
    connectWait: say(copy.connectWait),
    saved: say(copy.saved),
    recording: say(copy.recording),
    failed: say(copy.failed),
    deleteRecording: say(copy.deleteRecording),
  };
}

function AttendanceScreen({
  professional, token, copy: source,
}: {
  professional: boolean;
  token: string;
  copy: AttendanceCopy;
}) {
  const copy = spokenCopy(source);
  const { id = '' } = useParams();
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const localStream = useRef<MediaStream | null>(null);
  const remoteStream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [status, setStatus] = useState(copy.waiting);
  const [both, setBoth] = useState(false);
  const [released, setReleased] = useState(false);
  const [stored, setStored] = useState(false);
  const [accessGone, setAccessGone] = useState(false);

  useEffect(() => {
    if (!token || !id) return undefined;
    let stopped = false;
    const readView = () => (
      professional ? api.readProfessionalAttendance(token, id) : api.readAttendance(token, id)
    );
    const pull = async () => {
      try {
        const view = await readView();
        if (stopped) return;
        setAccessGone(false);
        setBoth(view.professionalConsent && view.patientConsent);
        setReleased(view.recordReleased);
        setStored(view.recordingStored);
      } catch (error) {
        if (
          !stopped
          && professional
          && error instanceof ApiFailure
          && (error.status === 404 || error.status === 403)
        ) {
          setAccessGone(true);
        }
      }
    };
    void pull();
    const timer = window.setInterval(() => { void pull(); }, 1000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [id, professional, token]);

  useEffect(() => {
    if (!token || !id) return undefined;
    let stopped = false;
    let timer: number | undefined;
    const connection = new RTCPeerConnection();
    const pendingIce: RTCIceCandidateInit[] = [];
    const read = () => (
      professional ? api.readProfessionalAttendance(token, id) : api.readAttendance(token, id)
    );
    const signalsOf = () => (
      professional
        ? api.professionalAttendanceSignals(token, id)
        : api.attendanceSignals(token, id)
    );
    const send = (kind: 'offer' | 'answer' | 'ice', payload: string) => (
      professional
        ? api.sendProfessionalAttendanceSignal(token, id, kind, payload)
        : api.sendAttendanceSignal(token, id, kind, payload)
    );
    connection.ontrack = (event) => {
      const stream = event.streams[0];
      if (!stream) return;
      remoteStream.current = stream;
      if (remoteVideo.current) remoteVideo.current.srcObject = stream;
    };
    connection.onicecandidate = (event) => {
      if (!event.candidate) return;
      // A lost candidate is not an error of the page: the connection state reports a failed call.
      send('ice', JSON.stringify(event.candidate)).catch(() => undefined);
    };
    const endCall = () => {
      if (!stopped) setStatus(copy.failed);
      stopped = true;
      connection.close();
      localStream.current?.getTracks().forEach((track) => track.stop());
      remoteStream.current?.getTracks().forEach((track) => track.stop());
    };
    connection.oniceconnectionstatechange = () => {
      if (connection.iceConnectionState === 'failed') endCall();
    };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed') endCall();
    };
    const start = async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      if (stopped) {
        // The page was left during the camera prompt, so the cleanup had no track to stop.
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      localStream.current = stream;
      if (localVideo.current) localVideo.current.srcObject = stream;
      stream.getTracks().forEach((track) => connection.addTrack(track, stream));
      const view = await read();
      if (stopped) return;
      if (view.professionalConsent && view.patientConsent) setBoth(true);
      setReleased(view.recordReleased);
      const existing = await signalsOf();
      if (stopped) return;
      if (view.viewerRole === 'professional' && !existing.some((signal) => signal.kind === 'offer')) {
        const offer = await connection.createOffer();
        if (stopped) return;
        await connection.setLocalDescription(offer);
        if (stopped) return;
        await send('offer', JSON.stringify(offer));
        if (stopped) return;
      }
      const seen = new Set<string>();
      const missedRead = (error: unknown) => {
        if (!stopped && professional && error instanceof ApiFailure && error.status === 404) {
          setAccessGone(true);
        }
        return null;
      };
      const exchange = async () => {
        const signals = await signalsOf().catch(missedRead);
        if (stopped || !signals) return;
        await signals.reduce(async (chain, signal) => {
          await chain;
          if (stopped || seen.has(signal.id)) return;
          if (signal.kind === 'offer' && view.viewerRole === 'professional') {
            seen.add(signal.id);
            return;
          }
          if (signal.kind === 'answer' && view.viewerRole === 'patient') {
            seen.add(signal.id);
            return;
          }
          if (signal.kind === 'ice' && !connection.currentRemoteDescription) return;
          seen.add(signal.id);
          if (signal.kind === 'offer') {
            const remote = JSON.parse(signal.payload) as RTCSessionDescriptionInit;
            await connection.setRemoteDescription(remote);
            const answer = await connection.createAnswer();
            await connection.setLocalDescription(answer);
            if (stopped) return;
            await send('answer', JSON.stringify(answer));
            await pendingIce.reduce(async (iceChain, candidate) => {
              await iceChain;
              await connection.addIceCandidate(candidate);
            }, Promise.resolve());
            pendingIce.length = 0;
          } else if (signal.kind === 'answer' && connection.signalingState === 'have-local-offer') {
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
        if (stopped) return;
        const latest = await read().catch(missedRead);
        if (stopped || !latest) return;
        setAccessGone(false);
        setBoth(latest.professionalConsent && latest.patientConsent);
        setReleased(latest.recordReleased);
      };
      // A failed read waits for the next turn. A failed negotiation ends a call that is not open.
      const poll = async () => {
        try {
          await exchange();
        } catch {
          if (!stopped && connection.connectionState !== 'connected') endCall();
        }
        if (!stopped) timer = window.setTimeout(() => { void poll(); }, 1000);
      };
      await poll();
    };
    start().catch(() => endCall());
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      connection.close();
      localStream.current?.getTracks().forEach((track) => track.stop());
    };
  }, [copy.failed, id, professional, token]);

  const consent = async () => {
    const view = professional
      ? await api.consentProfessionalAttendance(token, id)
      : await api.consentAttendance(token, id);
    setBoth(view.professionalConsent && view.patientConsent);
    setReleased(view.recordReleased);
  };

  const release = async () => {
    const view = await api.releaseAttendanceRecord(token, id);
    setReleased(view.recordReleased);
  };

  const record = async () => {
    if (!both) {
      setStatus(copy.consentWait);
      return;
    }
    const local = localStream.current;
    const remote = remoteStream.current;
    if (!local || !remote) {
      setStatus(copy.connectWait);
      return;
    }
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
        const save = professional
          ? api.saveProfessionalAttendanceRecording(token, id, result)
          : api.saveAttendanceRecording(token, id, result);
        void save.then(() => {
          setStatus(copy.saved);
          setStored(true);
        });
      };
      reader.readAsDataURL(blob);
    };
    media.start();
    setStatus(copy.recording);
  };

  const body = (
    <>
      <h1 className="text-2xl font-semibold">{copy.title}</h1>
      {accessGone ? (
        <p role="alert" data-testid="access-gone" className="mt-2 rounded-lg border border-border bg-card p-4 text-sm">
          {say('This access ended or changed.')}
          {' '}
          {say('Ask the person for a new invitation if you still work together.')}
        </p>
      ) : null}
      <p className="mt-2 text-sm">{status}</p>
      {professional ? (
        <p className="mt-2 text-sm text-muted">{`${say('Patient address')}${say(': /atendimento/')}${id}`}</p>
      ) : null}
      {professional ? (
        <p className="mt-2 text-sm">
          {released ? say('The patient released the record.') : say('The patient has not released the record.')}
        </p>
      ) : (
        <button
          type="button"
          className="mt-2 min-h-11 whitespace-nowrap rounded-lg border px-4"
          onClick={() => { void release(); }}
        >
          {say('Liberar registro')}
        </button>
      )}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <video ref={localVideo} autoPlay muted playsInline className="w-full rounded-xl bg-black" />
        <video ref={remoteVideo} autoPlay playsInline className="w-full rounded-xl bg-black" />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="min-h-11 whitespace-nowrap rounded-lg border px-4"
          onClick={() => { void consent(); }}
        >
          {copy.consent}
        </button>
        <button
          type="button"
          className="min-h-11 whitespace-nowrap rounded-lg border px-4"
          onClick={() => { void record(); }}
        >
          {copy.record}
        </button>
        <button
          type="button"
          className="min-h-11 whitespace-nowrap rounded-lg border px-4"
          onClick={() => recorder.current?.stop()}
        >
          {copy.stop}
        </button>
        {!professional && stored ? (
          <button
            type="button"
            className="min-h-11 whitespace-nowrap rounded-lg border px-4"
            onClick={() => {
              void api.deleteAttendanceRecording(token, id).then(() => {
                setStored(false);
                setStatus(copy.waiting);
              });
            }}
          >
            {copy.deleteRecording}
          </button>
        ) : null}
      </div>
    </>
  );

  if (professional) {
    return <ProfessionalFrame>{body}</ProfessionalFrame>;
  }
  return <main className="mx-auto max-w-5xl px-4 py-6">{body}</main>;
}

/** Voice and video between one professional and one patient. Recording waits for both consents. */
export function AttendancePage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  return <AttendanceScreen professional={false} token={token} copy={attendanceCopySource} />;
}

/** The professional joins the same attendance with the professional session. */
export function ProfessionalAttendancePage() {
  const { token } = useProfessional();
  return (
    <ProfessionalFrame>
      <AttendanceScreen professional token={token} copy={attendanceCopySource} />
    </ProfessionalFrame>
  );
}

/** The patient opens an attendance the professional started. */
export function AttendanceListPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const list = useQuery({
    queryKey: ['attendances', token],
    queryFn: () => api.listAttendances(token),
    enabled: token !== '',
    retry: false,
  });
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <h1 className="text-2xl font-semibold">{say('Atendimento')}</h1>
      {list.data?.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{say('Nenhum atendimento aberto.')}</p>
      ) : null}
      <ul className="mt-4 grid gap-3">
        {(list.data ?? []).map((attendance) => (
          <li key={attendance.id}>
            <Link
              to={`/atendimento/${attendance.id}`}
              className="block rounded-xl border border-border p-4 text-sm"
            >
              {say('Abrir atendimento')}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
