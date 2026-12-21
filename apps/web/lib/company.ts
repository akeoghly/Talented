/**
 * Who runs talented. Fill in the nulls before launch (docs/LAUNCH-CHECKLIST, B13):
 * the legal pages say "to be added" until then, and the launch check fails.
 */
export const COMPANY = {
  /** The trading name shown in footers. */
  name: 'Maak',
  /** Full registered name, e.g. "Maak Ltd". */
  legalName: null as string | null,
  /** Companies House number. */
  companyNumber: null as string | null,
  /** Registered office address, one line. */
  registeredAddress: null as string | null,
  country: 'the United Kingdom',
  emails: {
    support: 'support@talented.sg',
    dpo: 'dpo@talented.sg',
    security: 'security@talented.sg',
  },
} as const;

export const companyLine = () =>
  [COMPANY.legalName ?? COMPANY.name, COMPANY.companyNumber && `company number ${COMPANY.companyNumber}`, COMPANY.registeredAddress && `registered office ${COMPANY.registeredAddress}`]
    .filter(Boolean).join(', ');

/** True once every company detail is filled in. */
export const companyComplete = () => Boolean(COMPANY.legalName && COMPANY.companyNumber && COMPANY.registeredAddress);
