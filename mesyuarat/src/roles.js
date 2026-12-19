// Roles and permissions for eMesyuarat.
// - Admin: every Portal Ahli admin (role 'admin' in the SSO ticket). Manages
//   roles here and can do everything Urus Setia can.
// - Urus Setia: Setiausaha Agung and the secretariat. Creates and runs
//   meetings, documents, attendance, drafts and reviews minutes, actions.
// - Pengesah: Presiden (or chair). Sees all meetings and approves minutes.
// - Pemantau: e.g. Pengerusi Majlis Eksekutif. Sees all meetings and monitors
//   every action item (nota cadangan 2026-12-19, bahagian 7).
// - Ahli Mesyuarat: default for any Portal Ahli member who signs in. Sees
//   only meetings they are invited to, checks in, sees their own actions.
// Phase 2 features check these permission names; the matrix is the single
// place to change who can do what.
const ROLES = {
  admin: 'Admin',
  urusetia: 'Urus Setia',
  pengesah: 'Pengesah',
  pemantau: 'Pemantau',
  ahli: 'Ahli Mesyuarat',
};
const ASSIGNABLE = ['urusetia', 'pengesah', 'pemantau', 'ahli'];

const PERMISSIONS = {
  'roles.manage': ['admin'],
  'audit.view': ['admin'],
  'meeting.create': ['admin', 'urusetia'],
  'meeting.edit': ['admin', 'urusetia'],
  'meeting.archive': ['admin', 'urusetia'],
  'meeting.view_all': ['admin', 'urusetia', 'pengesah', 'pemantau'],
  'meeting.view_invited': ['admin', 'urusetia', 'pengesah', 'pemantau', 'ahli'],
  'documents.manage': ['admin', 'urusetia'],
  'attendance.manage': ['admin', 'urusetia'],
  'attendance.self': ['admin', 'urusetia', 'pengesah', 'pemantau', 'ahli'],
  'minutes.draft': ['admin', 'urusetia'],
  'minutes.review': ['admin', 'urusetia'],
  'minutes.approve': ['admin', 'pengesah'],
  'actions.manage': ['admin', 'urusetia'],
  'actions.view_all': ['admin', 'urusetia', 'pengesah', 'pemantau'],
  'actions.own': ['admin', 'urusetia', 'pengesah', 'pemantau', 'ahli'],
};

// A Portal Ahli admin is always Admin here; otherwise the stored role.
const effectiveRole = (user) => (!user ? null : user.ahli_admin ? 'admin' : (ROLES[user.role] ? user.role : 'ahli'));

function can(user, permission) {
  const allowed = PERMISSIONS[permission];
  if (!allowed) throw new Error(`Unknown permission: ${permission}`);
  return !!user && !!user.active && allowed.includes(effectiveRole(user));
}

module.exports = { ROLES, ASSIGNABLE, PERMISSIONS, effectiveRole, can };
