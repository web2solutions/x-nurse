export type RegisterCommand = {
  email: string;
  password: string;
  displayName: string;
  timeZone: string;
};

export type SignInCommand = {
  email: string;
  password: string;
};

export type StoredPublicAccount = {
  accountId: string;
  email: string;
  displayName: string;
};

export type PublicAccount = StoredPublicAccount & {
  status: 'confirmation_required' | 'signed_in';
};

export type AccountRefusal = {
  status: 'rejected';
  code: 'validation_failed' | 'rejected' | 'rate_limited';
  fields: string[];
};

export type AccountResult =
  | { status: 'ready'; account: PublicAccount }
  | AccountRefusal;

export interface DisplayNames {
  saveDisplayName(accountId: string, displayName: string): Promise<void>;
  readPublicByEmail(email: string): Promise<StoredPublicAccount | null>;
}

export interface BreachedPasswords {
  contains(password: string): boolean;
}
