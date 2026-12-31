import { median } from 'd3-array';
import {
  Blocks, Boxes, Database, DatabaseBackup, FlaskConical, GitCommitHorizontal, PackageCheck, Repeat,
  Rocket, ServerCog, Undo2, Wrench, type LucideIcon,
} from 'lucide-react';
import type { CiJob, PipelineRun, PipelineView } from '../../../outside.ts';
import type {
  ReleaseEvent, ReleaseView, Stage, StageKey,
} from '../../../release.ts';

/**
 * 040/FR-031: everything between a commit and the visitor, in one shape: jobs of GitHub and parts
 * of the server.
 */
export type Lane = 'checks' | 'package' | 'server';
export type TaskState = 'waiting' | 'running' | 'good' | 'bad' | 'cancelled';
export type Task = {
  key: string; lane: Lane; name: string; state: TaskState;
  from: number | null; to: number | null;
  /** How long it took in the version before, or null when nobody knows. */
  usual: number | null;
  job?: CiJob;
  stage?: StageKey;
};
export type Phase = {
  key: 'code' | Lane | 'live'; name: string; Icon: LucideIcon; state: TaskState; done: number; total: number;
  from: number | null; to: number | null; usual: number | null;
};

export const stageWords: Readonly<Record<StageKey,
readonly [name: string, does: string, Icon: LucideIcon]>> = {
  package: ['Baixar e conferir', 'Baixa o pacote e confere a assinatura. Só entra o que a main construiu.', PackageCheck],
  backup: ['Copiar o banco', 'Faz uma cópia cifrada antes de tocar em qualquer coisa.', DatabaseBackup],
  migrate: ['Preparar o banco', 'Aplica as mudanças das tabelas. A versão no ar continua atendendo.', Wrench],
  seed: ['Atualizar os dados', 'Carrega o catálogo e os dados de demonstração, só quando mudaram.', Database],
  trial: ['Ensaiar ao lado', 'Liga a versão nova em outra porta, testa e faz todas as páginas. O visitante não percebe.', FlaskConical],
  swap: ['Trocar', 'Substitui uma instância de cada vez. Cada uma sai depois de terminar os pedidos abertos.', Repeat],
  prepare: ['Preparar a volta', 'Separa as páginas da versão anterior.', Undo2],
  back: ['Voltar à anterior', 'A versão nova não funcionou, e a anterior volta ao ar.', Undo2],
};
const way: readonly StageKey[] = ['package', 'backup', 'migrate', 'seed', 'trial', 'swap'];
const sum = (values: readonly (number | null)[]) => (
  values.reduce<number>((total, value) => total + (value ?? 0), 0));

/** How long each part of the server takes here, from the releases that worked. */
export function usualStages(history: readonly ReleaseEvent[]): Partial<Record<StageKey, number>> {
  const good = history.filter(({ code, stages, kind }) => code === 0 && kind === 'release' && stages && stages.length > 0);
  return Object.fromEntries(way.flatMap((key) => {
    const times = good.flatMap(({ stages, at }) => {
      const place = stages!.findIndex((stage) => stage.key === key);
      return place < 0 ? [] : [(stages![place + 1]?.at ?? at) - stages![place]!.at];
    });
    const usual = median(times);
    return usual === undefined ? [] : [[key, usual]];
  }));
}

function jobTasks(run: PipelineRun | null, lane: Lane, before: PipelineRun | null): Task[] {
  // Before the run exists, the jobs of the version before say what is to come.
  if (!run) {
    return (before?.jobs ?? []).filter(({ skipped }) => !skipped).map(({ name, seconds }) => ({
      key: `${lane}:${name}`, lane, name, state: 'waiting', from: null, to: null, usual: seconds === null ? null : seconds * 1000,
    }));
  }
  const idle = new Set(before?.jobs.filter(({ skipped }) => skipped).map(({ name }) => name));
  return run.jobs.filter(({ skipped, state, name }) => !skipped && !(state === 'waiting' && idle.has(name))).map((job) => {
    const usual = before?.jobs.find(({ name, state }) => name === job.name && state === 'good')?.seconds ?? null;
    const from = job.state === 'waiting' ? null : job.startedAt;
    return {
      key: `${lane}:${job.id}`, lane, name: job.name, state: job.state, from, to: from === null || job.seconds === null ? null : from + job.seconds * 1000, usual: usual === null ? null : usual * 1000, job,
    };
  });
}

export function stageTasks({
  stages, endedAt, code, usual, planned,
}: {
  stages: readonly Stage[];
  endedAt: number | null;
  code: number;
  usual: Partial<Record<StageKey, number>>;
  planned: boolean;
}): Task[] {
  const back = stages.findIndex(({ key }) => key === 'back');
  // The part before the way back is the one that failed, or the last one when nothing had to come
  // back.
  const failed = code === 0 ? -1 : (back > 0 ? back : stages.length) - 1;
  const seen = stages.map((stage, index): Task => {
    const to = stages[index + 1]?.at ?? endedAt;
    return {
      key: `server:${stage.key}`, lane: 'server', name: stageWords[stage.key][0], stage: stage.key, from: stage.at, to, usual: usual[stage.key] ?? null, state: (to === null && 'running') || (index === failed && 'bad') || 'good',
    };
  });
  const last = way.indexOf(stages.at(-1)?.key as StageKey);
  // A server that did not load seeds in a release yet has no time for it, and may not do it at all.
  const rest = planned ? way.slice(last + 1).filter((key) => key !== 'seed' || usual.seed !== undefined).map((key): Task => ({
    key: `server:${key}`, lane: 'server', name: stageWords[key][0], stage: key, from: null, to: null, usual: usual[key] ?? null, state: 'waiting',
  })) : [];
  return [...seen, ...rest];
}

export type Way = {
  commit: string;
  tasks: Task[];
  phases: Phase[];
  settled: boolean;
  endsAt: number | null
};
const stateOf = (
  tasks: readonly Task[],
  run: PipelineRun | null | undefined,
): TaskState => (run?.state)
  ?? ((tasks.length === 0 && 'waiting') || (tasks.some(({ state }) => state === 'running') && 'running')
  || (tasks.some(({ state }) => state === 'bad') && 'bad') || (tasks.every(({ state }) => state === 'good') && 'good')
  || (tasks.some(({ state }) => state === 'good') && 'running') || 'waiting');

/** Where one version is now, and when it should arrive. */
export function wayOf({
  commit, pipeline, before, release, event, now,
}: {
  commit: string;
  pipeline: PipelineView | null;
  before: PipelineView | null;
  release: ReleaseView;
  event: ReleaseEvent | undefined;
  now: number;
}): Way {
  const usual = usualStages(release.history);
  const running = release.running?.commit === commit ? release.running : null;
  const returning = event?.kind === 'return';
  const server = (running && stageTasks({
    stages: running.stages, endedAt: null, code: 0, usual, planned: running.stages[0]?.key !== 'prepare',
  })) || (event && stageTasks({
    stages: event.stages ?? [], endedAt: event.at, code: event.code, usual, planned: false,
  })) || stageTasks({
    stages: [], endedAt: null, code: 0, usual, planned: true,
  });
  const tasks = [
    ...(returning || pipeline === null ? [] : jobTasks(pipeline?.checks ?? null, 'checks', before?.checks ?? null)),
    ...(returning || pipeline === null ? [] : jobTasks(pipeline?.package ?? null, 'package', before?.package ?? null)),
    ...server,
  ];
  const span = (run: PipelineRun | null | undefined) => (run?.endedAt
    ? run.endedAt - run.at
    : null);
  const phase = (
    key: Lane,
    name: string,
    Icon: LucideIcon,
    run: PipelineRun | null | undefined,
    long: number | null,
  ): Phase => {
    const own = tasks.filter(({ lane }) => lane === key);
    const begun = own.flatMap(({ from }) => from ?? []);
    const ended = own.flatMap(({ to }) => to ?? []);
    const state = stateOf(own, run);
    return {
      key, name, Icon, state, done: own.filter((task) => task.state === 'good').length, total: own.length, from: run?.at ?? (begun.length > 0 ? Math.min(...begun) : null), to: state === 'running' || state === 'waiting' ? null : run?.endedAt ?? (ended.length > 0 ? Math.max(...ended) : null), usual: long,
    };
  };
  const main = [
    phase('checks', 'Testes', Blocks, pipeline?.checks, span(before?.checks)),
    phase('package', 'Pacote', Boxes, pipeline?.package, span(before?.package)),
    phase('server', 'Servidor', ServerCog, null, Object.keys(usual).length > 0 ? sum(Object.values(usual)) : null),
  ].filter(({ key }) => !returning || key === 'server');
  const good = release.current === commit && !running;
  const settled = good || main.some(({ state }) => state === 'bad' || state === 'cancelled') || (event !== undefined && !running);
  // What is still to come, by the time that each phase took before. A late one counts as ready to
  // end.
  const left = main.map(({
    key, state, from, usual: long,
  }) => {
    if (state === 'good') return 0;
    // The parts of the server come one after the other, so what was won in one of them counts.
    if (key === 'server' && long !== null) {
      return sum(
        server.map((task) => (task.to === null
          ? Math.max(0, (task.usual ?? 0) - (task.from === null ? 0 : now - task.from))
          : 0)),
      );
    }
    if (long === null) return null;
    return Math.max(0, long - (from === null ? 0 : now - from));
  });
  const code: Phase = {
    key: 'code', name: 'Código', Icon: GitCommitHorizontal, state: 'good', done: 1, total: 1, from: null, to: null, usual: null,
  };
  const inUse: Phase = {
    key: 'live', name: 'No ar', Icon: Rocket, state: (good && 'good') || (settled && event?.code === 0 ? 'cancelled' : 'waiting'), done: Number(good), total: 1, from: null, to: null, usual: null,
  };
  return {
    commit,
    tasks,
    phases: [code, ...main, inUse],
    settled,
    endsAt: settled || left.includes(null)
      ? null
      : now + sum(left),
  };
}
