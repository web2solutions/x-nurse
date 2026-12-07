import type { GroupSettingsEditor, GroupSettingsResult } from '@x-nurse/application';
import { groupSettingsSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

/** The group's settings routes (XNU-81, 001/FR-003, decision 0010). */
export default class GroupController {
  readonly #editor: GroupSettingsEditor;

  readonly #gate: CustomerGate;

  constructor(editor: GroupSettingsEditor, gate: CustomerGate) {
    this.#editor = editor;
    this.#gate = gate;
  }

  read(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => GroupController.#answer(
      await this.#editor.read(customer),
    ));
  }

  change(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = groupSettingsSchema.safeParse(request.body);
      if (!input.success) {
        return {
          status: 400,
          body: { code: 'validation_failed', fields: CustomerGate.fields(input.error.issues) },
        };
      }
      return GroupController.#answer(await this.#editor.change(customer, input.data));
    });
  }

  static #answer(result: GroupSettingsResult): ApiResponse {
    if (result.status === 'ok') {
      return { status: 200, body: result.value };
    }
    if (result.status === 'not_found') {
      return { status: 404, body: { code: 'not_found', fields: [] } };
    }
    return { status: 400, body: { code: 'validation_failed', fields: result.fields } };
  }
}
