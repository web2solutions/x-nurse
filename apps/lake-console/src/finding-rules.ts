const giMin = 0;
const giMax = 100;
const repeatRun = 3;

/** Console rules for a glycemic-index range and a repeated translation word. */
export default class FindingRules {
  public static giOutOfRange(finding: {
    field: string;
    value: string;
    target_lang: string;
  }): boolean {
    if (finding.target_lang !== '') {
      return false;
    }
    if (finding.field !== '' && finding.field !== 'glycemic_index') {
      return false;
    }
    const parsed = Number.parseFloat(finding.value.trim());
    if (Number.isNaN(parsed)) {
      return true;
    }
    return parsed < giMin || parsed > giMax;
  }

  public static translationRepeat(text: string): boolean {
    const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '');
    let run = 1;
    for (let index = 1; index < words.length; index += 1) {
      const current = words[index];
      const previous = words[index - 1];
      if (current !== undefined && current === previous) {
        run += 1;
        if (run >= repeatRun) {
          return true;
        }
      } else {
        run = 1;
      }
    }
    return false;
  }
}
