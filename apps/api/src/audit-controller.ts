import type {
  AuditEntryRecord, AuditFilter, AuditQuery, AuditQueryResult, OperatorContext, OperatorSignIn,
} from '@x-nurse/application';
import { auditRowCap } from '@x-nurse/application';
import { addressOf, type ApiRequest, type ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const dayPattern = /^\d{4}-\d{2}-\d{2}$/u;

function day(value: string): Date | null {
  if (!dayPattern.test(value)) {
    return null;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function integer(value: string | null): number | null {
  if (value === null) {
    return 0;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/** One CSV cell; quotes, commas, and line breaks are quoted, quotes doubled (RFC 4180). */
function csvCell(value: string): string {
  return /[",\n]/u.test(value) ? `"${value.replace(/"/gu, '""')}"` : value;
}

function csvRow(values: string[]): string {
  return values.map(csvCell).join(',');
}

/**
 * Audit routes (003/FR-018, AC-018.1): the trail, filtered by operator, action, target, and
 * period, paginated, plus the same result as CSV for export. The use case scopes the rows to the
 * operator's role; the controller only parses and serializes.
 */
export default class AuditController {
  readonly #audit: AuditQuery;

  readonly #operators: OperatorSignIn;

  constructor(audit: AuditQuery, operators: OperatorSignIn) {
    this.#audit = audit;
    this.#operators = operators;
  }

  async entries(request: ApiRequest): Promise<ApiResponse> {
    const parsed = AuditController.#filter(request);
    if ('failure' in parsed) {
      return parsed.failure;
    }
    return this.#operator(request, async (operator) => AuditController.#answer(
      await this.#audit.entries(operator, parsed.filter),
      (page) => ({
        entries: page.entries.map(AuditController.#entry),
        total: page.total,
        page: page.page,
        pageSize: page.pageSize,
      }),
    ));
  }

  /** The filtered trail as CSV, capped at the export row cap (003/FR-018). */
  async export(request: ApiRequest): Promise<ApiResponse> {
    const parsed = AuditController.#filter(request);
    if ('failure' in parsed) {
      return parsed.failure;
    }
    return this.#operator(request, async (operator) => AuditController.#answer(
      await this.#audit.entries(operator, {
        ...parsed.filter, page: 1, pageSize: auditRowCap,
      }),
      (page) => ({ csv: AuditController.#csv(page.entries) }),
    ));
  }

  async #operator(
    request: ApiRequest,
    work: (operator: OperatorContext) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const session = token ? await this.#operators.session(token) : null;
    if (session) request.identify?.(session.id);
    if (!session) {
      return fail(401, 'session_ended');
    }
    const origin = `${addressOf(request)} ${(request.headers['user-agent'] ?? '').slice(0, 120)}`.trim();
    return work({ operatorId: session.id, roles: session.roles, origin });
  }

  static #filter(request: ApiRequest): { filter: AuditFilter } | { failure: ApiResponse } {
    const text = (name: string) => request.query.get(name)?.trim() || undefined;
    const fields: string[] = [];
    const fromText = text('from');
    const toText = text('to');
    const from = fromText ? day(fromText) : undefined;
    const toDay = toText ? day(toText) : undefined;
    if (fromText && !from) {
      fields.push('from');
    }
    if (toText && !toDay) {
      fields.push('to');
    }
    // The `to` day is inclusive: the query bound is the start of the next day.
    const to = toDay ? new Date(toDay.getTime() + 24 * 60 * 60 * 1000) : undefined;
    const page = integer(request.query.get('page'));
    const pageSize = integer(request.query.get('pageSize'));
    if (page === null) {
      fields.push('page');
    }
    if (pageSize === null) {
      fields.push('pageSize');
    }
    if (fields.length > 0) {
      return { failure: fail(400, 'validation_failed', fields) };
    }
    const filter: AuditFilter = { page: page || 1, pageSize: pageSize || 25 };
    const [operator, action, target] = [text('operator'), text('action'), text('target')];
    if (operator) {
      filter.operator = operator;
    }
    if (action) {
      filter.action = action;
    }
    if (target) {
      filter.target = target;
    }
    if (from) {
      filter.from = from;
    }
    if (to) {
      filter.to = to;
    }
    const changes = request.query.get('changes');
    if (changes !== null && changes !== '1' && changes !== '0') {
      return { failure: fail(400, 'validation_failed', ['changes']) };
    }
    if (changes === '1') {
      filter.changesOnly = true;
    }
    return { filter };
  }

  static #answer(
    result: AuditQueryResult,
    body: (page: Extract<AuditQueryResult, { status: 'ok' }>['value']) => unknown,
  ): ApiResponse {
    return result.status === 'ok'
      ? { status: 200, body: body(result.value) }
      : fail(403, 'role_denied');
  }

  static #entry(entry: AuditEntryRecord): unknown {
    return { ...entry, at: entry.at.toISOString() };
  }

  static #csv(entries: AuditEntryRecord[]): string {
    const header = csvRow([
      'quando', 'operador', 'papeis', 'acao', 'alvo', 'resultado', 'origem', 'correlacao',
      'justificativa',
    ]);
    const rows = entries.map((entry) => csvRow([
      entry.at.toISOString(),
      entry.operatorEmail ?? entry.operatorId,
      entry.roles.join(' | '),
      entry.action,
      entry.target,
      entry.result,
      entry.origin,
      entry.correlationId,
      entry.justification ?? '',
    ]));
    return `${[header, ...rows].join('\n')}\n`;
  }
}
