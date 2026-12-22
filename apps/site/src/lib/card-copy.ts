const sharedSentence = [
  /não é prescrição/iu,
  /this is not a prescription/iu,
  /não é uma sugestão pessoal/iu,
  /this is not a personal suggestion/iu,
  /não é oferta de dose/iu,
  /not a dose offer/iu,
  /não substitui avaliação profissional/iu,
  /not a substitute for professional care/iu,
  /é uma ficha de referência/iu,
  /is a reference card/iu,
  /^(classe descrita|described class):/iu,
  /^(meia-vida descrita|described half-life):/iu,
  /^(via descrita|described route):/iu,
  /^(frequência descrita|described frequency):/iu,
  /^(intervalo de ciclo descrito|cycle span described)/iu,
  /pontuações registradas|scores recorded/iu,
  /não são grau de evidência|not an evidence grade/iu,
];

/** Summary text that belongs to this record. The shared notice stays off the card. */
export function cardLead(summary: string): string {
  return summary
    .split(/(?<=[.!?])\s+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence !== '' && !sharedSentence.some((pattern) => pattern.test(sentence)))
    .join(' ');
}
