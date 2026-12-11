/**
 * Runnable check for notification click routing + access gating.
 *   npx tsx lib/notifications/notificationTarget.selfcheck.ts
 * Synthetic users only; no network.
 */
import { notificationTarget } from './notificationTarget';

let failed = 0;
const ok = (cond: boolean, label: string) => {
  if (cond) console.log(`✓ ${label}`);
  else { console.error(`✗ ${label}`); failed++; }
};
const n = (entity_type: string, entity_id: number, entity_key: string | null = null) => ({ entity_type, entity_id, entity_key });

const dev = { roleName: 'Developer', permissions: ['project.view'] };
const staff = { roleName: 'Employee', permissions: ['hr.leave.self'] };
const admin = { roleName: 'Super Admin', permissions: [] as string[] };

const p = notificationTarget(n('project', 0, 'prj-123'), dev);
ok(p?.href === '/dashboard/projects/prj-123' && p.allowed, 'project: string id from entity_key opens the project');
ok(notificationTarget(n('project', 0, null), dev)?.href === '/dashboard/projects', 'legacy project row (id 0, no key) → list, never /projects/0');
ok(notificationTarget(n('project', 0, 'prj-123'), staff)?.allowed === false, 'no project.view → not allowed (no navigation)');
ok(notificationTarget(n('leave', 50, '50'), staff)?.allowed === true, 'leave decision → staff with hr.leave.self may open Leave');
ok(notificationTarget(n('leave', 50, '50'), dev)?.allowed === false, 'leave link refused for a user without any leave permission');
ok(notificationTarget(n('project', 0, 'prj-123'), admin)?.allowed === true, 'Super Admin passes the same route guard as the shell');
ok(notificationTarget(n('lead', 0, null), dev) === null, 'no usable id → no navigation');
ok(notificationTarget(n('discussion', 0, null), dev) === null, 'legacy discussion rows → no navigation');
ok(notificationTarget(n('bug', 12, '12'), dev)?.href === '/dashboard/bugs?bugId=12', 'bug mention → bug deep link');

if (failed) { console.error(`\n${failed} check(s) FAILED`); process.exit(1); }
console.log('\nAll notification routing checks passed.');
