import assert from 'node:assert/strict';
import { test } from 'node:test';

// The switch is read when the settings load, so it is set before anything is imported
process.env.NEXT_PUBLIC_APPLICATIONS_OPEN = 'false';

test('while the new plan is closed, only the rewrite is sold', async () => {
  const { isPlanOpen, mainPlan, planMap } = await import('../src/config/brand');
  assert.equal(mainPlan.slug, 'resume_remake');
  assert.deepEqual(Object.values(planMap).filter(isPlanOpen).map((p) => p.slug), ['free_audit', 'resume_remake']);
});

test('the places left are not told while the plan with matched jobs is closed', async () => {
  const { GET } = await import('../src/app/api/slots/route');
  assert.equal((await GET()).status, 404);
});
