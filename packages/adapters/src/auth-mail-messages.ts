/**
 * Message bodies of the account mails, shared by every transport (Mailpit, Gmail) so the
 * copy cannot diverge. PT-BR, except the professional accounts (decision 0027), and no
 * secrets; the FR-028 notice has no sign-in link.
 */
export type AuthMailMessage = { subject: string; text: string };

export function confirmationMessage(link: string): AuthMailMessage {
  return {
    subject: 'Confirme seu e-mail',
    text: `Abra este link para confirmar seu e-mail no x-nurse:\n\n${link}\n\nO link vale por 24 horas.`,
  };
}

export function recoveryMessage(link: string): AuthMailMessage {
  return {
    subject: 'Recupere sua senha',
    text: `Abra este link para definir uma nova senha no x-nurse:\n\n${link}\n\nO link vale por 1 hora e só pode ser usado uma vez. Se você não pediu a troca, ignore este e-mail.`,
  };
}

/** Confirmation of a new account address (002/FR-029). */
export function emailChangeConfirmationMessage(link: string): AuthMailMessage {
  return {
    subject: 'Confirme o novo e-mail',
    text: `Abra este link para confirmar o novo e-mail da sua conta x-nurse:\n\n${link}\n\nO link vale por 24 horas e só pode ser usado uma vez. Se você não pediu a troca, ignore este e-mail.`,
  };
}

/** Notice to the previous address after the e-mail change (002/FR-028). */
export function emailChangedNoticeMessage(): AuthMailMessage {
  return {
    subject: 'Seu e-mail mudou',
    text: 'O e-mail da sua conta x-nurse foi alterado.\n\nSe não foi você, avise o suporte imediatamente.',
  };
}

/** Notice after a second-factor enrollment or removal (002/FR-028). */
export function secondFactorNoticeMessage(action: 'enrolled' | 'removed'): AuthMailMessage {
  return action === 'enrolled'
    ? {
      subject: 'Segundo fator ativado',
      text: 'O segundo fator da sua conta x-nurse foi ativado.\n\nSe não foi você, avise o suporte imediatamente.',
    }
    : {
      subject: 'Segundo fator removido',
      text: 'O segundo fator da sua conta x-nurse foi removido.\n\nSe não foi você, avise o suporte imediatamente.',
    };
}

/** The notice of 002/FR-028: it carries no secret and no link that signs anyone in. */
export function passwordChangedNoticeMessage(): AuthMailMessage {
  return {
    subject: 'Sua senha mudou',
    text: 'A senha da sua conta x-nurse foi alterada e todas as sessões anteriores terminaram.\n\nSe não foi você, peça uma nova recuperação de senha imediatamente e avise o suporte.',
  };
}

/** The operator invite of 003/FR-004: the link sets the password once and expires. */
export function operatorInviteMessage(link: string, days: number): AuthMailMessage {
  return {
    subject: 'Convite para o backoffice do x-nurse',
    text: `Você foi convidado para o backoffice do x-nurse.\n\nAbra este link para definir sua senha:\n\n${link}\n\nO link vale por ${days} dias e só pode ser usado uma vez. Se você não esperava este convite, ignore este e-mail.`,
  };
}

/** The link that confirms an account deletion support recorded (003/FR-013). */
export function deletionConfirmationMessage(link: string, days: number): AuthMailMessage {
  return {
    subject: 'Confirme a exclusão da sua conta x-nurse',
    text: `O suporte do x-nurse registrou um pedido para excluir sua conta.\n\nSe foi você quem pediu, abra este link e confirme:\n\n${link}\n\nO link vale por ${days} dias. Depois da confirmação, o suporte conclui a exclusão, que não pode ser desfeita. Se você não pediu, ignore este e-mail: nada será excluído.`,
  };
}

/** The mail of the professional accounts (021/FR-020). */
export class ProfessionalMailMessages {
  /** The link that sets the password of a professional account, at first or again (021/FR-020). */
  static password(link: string): AuthMailMessage {
    return {
      subject: 'Set the password of your professional account',
      text: `Open this link to set the password of your professional account on x-nurse:\n\n${link}\n\nThe link works for 24 hours and only once. If you did not ask for it, ignore this email.`,
    };
  }

  /** A professional sign-up with the address of a customer account (021, section 10). */
  static emailInUse(): AuthMailMessage {
    return {
      subject: 'Use another email for the professional account',
      text: 'This email already belongs to a personal account on x-nurse. A professional account is separate: register with another email.\n\nIf you did not ask for this, ignore this email. Your account did not change.',
    };
  }
}
