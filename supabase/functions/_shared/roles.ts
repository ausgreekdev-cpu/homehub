// Role sets mirroring packages/shared/src/permissions.ts (keep in sync).
// Pure helpers only (no imports) so they can be unit-tested from vitest.

export const ALL_ROLES = ['tenant', 'landlord', 'agent', 'contractor'] as const;
export const MANAGER_ROLES = ['landlord', 'agent'] as const;
export const RESIDENT_ROLES = ['tenant', 'landlord', 'agent'] as const;

export type PropertyRole = (typeof ALL_ROLES)[number];

export function isRoleAllowed(
  role: string | null | undefined,
  allowedRoles: readonly string[],
): boolean {
  return typeof role === 'string' && allowedRoles.includes(role);
}

export function isManagerRole(role: string | null | undefined): boolean {
  return isRoleAllowed(role, MANAGER_ROLES);
}
