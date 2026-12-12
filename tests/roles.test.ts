import { describe, it, expect } from 'vitest';
import {
  ALL_ROLES,
  MANAGER_ROLES,
  RESIDENT_ROLES,
  isManagerRole,
  isRoleAllowed,
} from '../supabase/functions/_shared/roles';

describe('isRoleAllowed', () => {
  it('allows roles in the set', () => {
    expect(isRoleAllowed('landlord', MANAGER_ROLES)).toBe(true);
    expect(isRoleAllowed('agent', MANAGER_ROLES)).toBe(true);
    expect(isRoleAllowed('tenant', RESIDENT_ROLES)).toBe(true);
    expect(isRoleAllowed('contractor', ALL_ROLES)).toBe(true);
  });

  it('rejects roles outside the set', () => {
    expect(isRoleAllowed('tenant', MANAGER_ROLES)).toBe(false);
    expect(isRoleAllowed('contractor', RESIDENT_ROLES)).toBe(false);
    expect(isRoleAllowed('contractor', MANAGER_ROLES)).toBe(false);
  });

  it('rejects null, undefined, empty and unknown roles', () => {
    expect(isRoleAllowed(null, ALL_ROLES)).toBe(false);
    expect(isRoleAllowed(undefined, ALL_ROLES)).toBe(false);
    expect(isRoleAllowed('', ALL_ROLES)).toBe(false);
    expect(isRoleAllowed('superadmin', ALL_ROLES)).toBe(false);
  });
});

describe('isManagerRole', () => {
  it('matches MANAGER_ROLES', () => {
    expect(isManagerRole('landlord')).toBe(true);
    expect(isManagerRole('agent')).toBe(true);
    expect(isManagerRole('tenant')).toBe(false);
    expect(isManagerRole(null)).toBe(false);
  });
});

describe('role sets stay coherent', () => {
  it('manager roles are a subset of all roles', () => {
    for (const role of MANAGER_ROLES) expect(ALL_ROLES).toContain(role);
  });

  it('resident roles exclude contractor but include managers', () => {
    expect(RESIDENT_ROLES).not.toContain('contractor');
    for (const role of MANAGER_ROLES) expect(RESIDENT_ROLES).toContain(role);
  });
});
