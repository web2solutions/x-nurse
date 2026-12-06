export default class WebOrigin {
  readonly value: string;

  constructor(value: string | undefined) {
    const origin = value && value.length > 0 ? value : 'http://127.0.0.1:5176';
    if (origin === '*') {
      throw new Error('WEB_ORIGIN must be an explicit origin');
    }
    this.value = origin;
  }
}
