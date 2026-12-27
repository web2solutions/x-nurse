import {
  type FormEvent, useEffect, useState,
} from 'react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Field, PageHeader, RangeField,
} from '@x-nurse/ui';
import {
  ApiFailure, type AlertPreferenceView, type DeviceItemView,
} from '@x-nurse/contracts';
import { TimeField } from '../fields';
import { api } from '../api';
import { formatDay } from '../format';
import { useSession } from '../session';
import { NutritionRemindersCard } from './nutrition/reminders';
import { say } from '../say';

const failure = (error: unknown) => {
  const code = error instanceof ApiFailure ? error.code : '';
  if (code === 'validation_failed') return say('Revise a janela (HH:MM) e a antecedência (1 a 240 minutos).');
  if (code === 'unauthorized') return say('Sua sessão terminou. Entre de novo.');
  return say('Não foi possível concluir. Tente de novo.');
};

/** The PushManager key form: base64url to bytes. */
function applicationServerKey(publicKey: string): Uint8Array {
  const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
  const base64 = (publicKey + padding).replace(/-/gu, '+').replace(/_/gu, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((char) => char.charCodeAt(0)));
}

const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window;

/**
 * Alert preferences and device registrations (001/FR-047, AC-047.1; 002/FR-011): alerts start
 * off; the account turns them on, sets the local window and the lead, and subscribes this
 * device. The push payload never names substance, dose, or member.
 */
export function AlertsPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [preference, setPreference] = useState<AlertPreferenceView | null>(null);
  const [devices, setDevices] = useState<DeviceItemView[]>([]);
  const [pushKey, setPushKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void Promise.all([api.alertPreference(token), api.devices(token), api.pushKey()])
      .then(([saved, registered, key]) => {
        if (!current) return;
        setPreference(saved);
        setDevices(registered);
        setPushKey(key);
      }, (problem: unknown) => { if (current) setError(failure(problem)); });
    return () => { current = false; };
  }, [token]);

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    setNotice(null);
    api.saveAlertPreference(token, {
      enabled: data.get('enabled') === 'on',
      windowStart: String(data.get('windowStart') ?? ''),
      windowEnd: String(data.get('windowEnd') ?? ''),
      leadMinutes: Number(data.get('leadMinutes') ?? 0),
    }).then((saved) => {
      setPreference(saved);
      setNotice(say('Preferências salvas.'));
    }, (problem: unknown) => setError(failure(problem))).finally(() => setBusy(false));
  };

  const subscribe = () => {
    if (!pushKey || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    void (async () => {
      const registrations = await navigator.serviceWorker.getRegistrations();
      const held = (await Promise.all(registrations.map(async (entry) => ({
        entry,
        subscription: await entry.pushManager.getSubscription(),
      })))).find((row) => row.subscription !== null);
      const registration = held?.entry ?? await navigator.serviceWorker.register(
        `${import.meta.env.BASE_URL}push-sw.js`,
        { scope: `${import.meta.env.BASE_URL}${'push/'}` },
      );
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(pushKey) as BufferSource,
      });
      const json = subscription.toJSON();
      await api.registerDevice(token, {
        endpoint: json.endpoint ?? '',
        keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
        platform: 'web',
      });
      setDevices(await api.devices(token));
      setNotice(say('Este dispositivo recebe os alertas.'));
    })().catch(() => setError(say('O navegador não autorizou as notificações neste dispositivo.')))
      .finally(() => setBusy(false));
  };

  const remove = (id: string) => {
    setError(null);
    void api.removeDevice(token, id)
      .then(() => api.devices(token))
      .then(setDevices, (problem: unknown) => setError(failure(problem)));
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title={say('Alertas')}
        description={say('Receba um aviso quando a janela de uma dose abrir e, se quiser, na hora das refeições e da água. O aviso nunca carrega nome de substância, dose, alimento ou membro.')}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}
      {preference !== null ? (
        <Card>
          <CardHeader><CardTitle>{say('Doses')}</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={save} className="space-y-5" noValidate>
              <label className="flex items-center gap-3 text-sm font-medium">
                <input
                  type="checkbox"
                  name="enabled"
                  defaultChecked={preference.enabled}
                  data-testid="alerts-enabled"
                  className="h-4 w-4"
                />
                {say('Alertas de dose ativados')}
              </label>
              <div className="grid grid-cols-2 gap-4">
                <Field label={say('Janela — início')}>
                  {(id) => (
                    <TimeField
                      id={id}
                      name="windowStart"
                      defaultValue={preference.windowStart}
                      required
                    />
                  )}
                </Field>
                <Field label={say('Janela — fim')}>
                  {(id) => (
                    <TimeField
                      id={id}
                      name="windowEnd"
                      defaultValue={preference.windowEnd}
                      required
                    />
                  )}
                </Field>
              </div>
              <Field label={say('Antecedência (minutos)')}>
                {(id) => (
                  <RangeField
                    id={id}
                    name="leadMinutes"
                    min={1}
                    max={240}
                    defaultValue={preference.leadMinutes}
                    required
                  />
                )}
              </Field>
              <Button type="submit" disabled={busy} data-testid="alerts-save">
                {busy ? say('Salvando…') : say('Salvar preferências')}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <NutritionRemindersCard settled={preference !== null} />
      <Card>
        <CardHeader><CardTitle>{say('Dispositivos')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {pushKey !== null && pushSupported() ? (
            <Button variant="secondary" onClick={subscribe} disabled={busy} data-testid="alerts-subscribe">
              {say('Ativar neste dispositivo')}
            </Button>
          ) : (
            <p className="text-sm text-subtle" data-testid="alerts-unavailable">
              {pushKey === null
                ? say('Os alertas por notificação não estão disponíveis neste ambiente.')
                : say('Este navegador não tem suporte a notificações push.')}
            </p>
          )}
          {devices.length === 0 ? (
            <p className="text-sm text-subtle" data-testid="devices-empty">
              {say('Nenhum dispositivo registrado.')}
            </p>
          ) : (
            <ul className="space-y-2" data-testid="devices-list">
              {devices.map((device) => (
                <li key={device.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {device.platform === 'web' ? say('Navegador') : device.platform}
                      {device.invalidAt !== null ? (
                        <span className="ml-2 text-xs text-danger">{'inativo'}</span>
                      ) : null}
                    </p>
                    <p className="text-xs text-subtle">
                      {say('registrado em')} {formatDay(device.createdAt.slice(0, 10))}
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => remove(device.id)}>
                    {say('Remover')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
