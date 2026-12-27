// 035/AC-017.1: the link of the first access goes from the address to the form.
const link = document.getElementById('link') as HTMLInputElement;
if (window.location.hash.length > 1) {
  link.value = window.location.hash.slice(1);
  window.history.replaceState(null, '', '/criar');
}

export {};
