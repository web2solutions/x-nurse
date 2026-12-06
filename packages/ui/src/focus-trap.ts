export type FocusPlace = 'first' | 'last' | 'inside' | 'outside';

/**
 * Decides where Tab should land inside a modal.
 * `null` means the browser may move to the next control.
 */
export default class FocusTrap {
  static tabDestination(place: FocusPlace, shiftKey: boolean): 'first' | 'last' | null {
    if (place === 'outside') {
      return shiftKey ? 'last' : 'first';
    }
    if (!shiftKey && place === 'last') {
      return 'first';
    }
    if (shiftKey && place === 'first') {
      return 'last';
    }
    return null;
  }
}
