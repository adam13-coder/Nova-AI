/**
 * NOVA AI — Firestore Rules Security Spec Checklist
 * Validates structural invariants defined in security_spec.md against firestore.rules.
 */
export const SECURITY_TEST_CASES = [
  { id: 'DD-01', description: 'Cross-user profile read denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-02', description: 'Self-assigned admin role on create denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-03', description: 'Role elevation on profile update denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-04', description: 'Shadow ghost field on conversation create denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-05', description: 'Owner spoofing on conversation create denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-06', description: 'Blanket list query by non-owner denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-07', description: 'Unverified admin email spoof denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-08', description: 'ID poisoning > 128 chars denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-09', description: 'Oversized prompt > 1200 chars denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-10', description: 'Client-forged createdAt timestamp denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-11', description: 'Orphaned message referencing missing conversation denied', expected: 'PERMISSION_DENIED' },
  { id: 'DD-12', description: 'Immutable ownerId mutation on update denied', expected: 'PERMISSION_DENIED' },
] as const;
