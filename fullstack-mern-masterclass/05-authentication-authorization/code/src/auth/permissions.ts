export const ROLES = ['customer', 'support', 'manager', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export type Permission = 'products:write' | 'products:delete' | 'orders:read-any' | 'users:manage-roles';

// Code asks for permissions, never for roles. Changing what a role may do is
// then an edit in this table, not a search through every route.
const GRANTS: Record<Role, readonly Permission[]> = {
  customer: [],
  support: ['orders:read-any'],
  manager: ['orders:read-any', 'products:write'],
  admin: ['orders:read-any', 'products:write', 'products:delete', 'users:manage-roles'],
};
export const can = (role: Role, permission: Permission): boolean => GRANTS[role].includes(permission);

/** Role-based plus ownership: the question depends on the record, not only on the user. */
export const canReadOrder = (user: { userId: string; role: Role }, order: { customerId: string }): boolean =>
  order.customerId === user.userId || can(user.role, 'orders:read-any');
