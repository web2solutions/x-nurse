export const termsDesk = 'terms';

export function createTerms() {
  let published = 1;
  let accepted = 1;
  return {
    publish() {
      published += 1;
    },
    customerScreen(): 'home' | 'acceptance' {
      return accepted >= published ? 'home' : 'acceptance';
    },
    accept() {
      accepted = published;
    },
  };
}
