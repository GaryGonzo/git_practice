// Run with: npm test (node --test, type stripping).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyWeights, goalProgress, mondayOf, pacificDate, weekSummary } from "./fuelTrack.ts";

test("weigh-ins land on their Pacific date, last entry of the day wins", () => {
  // 7:30 AM Pacific on Jan 1 is 15:30 UTC; 11 PM Pacific Dec 31 is 07:00 UTC Jan 1.
  assert.equal(pacificDate("2027-01-01T07:00:00Z"), "2026-12-31");
  const days = dailyWeights([
    { weightLbs: 227.2, recordedAt: "2027-01-01T20:00:00Z" },
    { weightLbs: 228.4, recordedAt: "2027-01-01T15:30:00Z" },
    { weightLbs: 230, recordedAt: "2027-01-01T07:00:00Z" },
  ]);
  assert.deepEqual(days, [
    { date: "2026-12-31", weight: 230 },
    { date: "2027-01-01", weight: 227.2 },
  ]);
});

test("week view counts drink nights, nights over 3 and kitchen closes", () => {
  const start = mondayOf("2027-01-06");
  assert.equal(start, "2027-01-04");
  const s = weekSummary(
    start,
    [
      { logDate: "2027-01-04", kitchenClosedBy: true, drinks: 0 },
      { logDate: "2027-01-05", kitchenClosedBy: true, drinks: null },
      { logDate: "2027-01-07", kitchenClosedBy: false, drinks: 2 },
      { logDate: "2027-01-09", kitchenClosedBy: null, drinks: 4 },
      { logDate: "2027-01-11", kitchenClosedBy: true, drinks: 1 }, // next week
    ],
    [
      { date: "2026-12-30", weight: 229 },
      { date: "2027-01-01", weight: 228 },
      { date: "2027-01-04", weight: 227 },
      { date: "2027-01-06", weight: 226 },
    ],
  );
  assert.equal(s.drinkNights, 2);
  assert.equal(s.overMaxNights, 1);
  assert.equal(s.kitchenClosed, 2);
  assert.equal(s.kitchenLogged, 3);
  assert.equal(s.avgWeight, 226.5);
  assert.equal(s.prevAvgWeight, 228.5);
  assert.equal(s.days.length, 7);
});

test("goal line starts at the first weigh-in on or after Jan 1", () => {
  assert.equal(goalProgress([{ date: "2026-12-30", weight: 229 }]), null);
  const g = goalProgress([
    { date: "2026-12-30", weight: 229 },
    { date: "2027-01-01", weight: 228 },
    { date: "2027-01-15", weight: 224.5 },
  ])!;
  assert.equal(g.startWeight, 228);
  assert.equal(g.toGo, 14.5);
  assert.equal(g.lost, 3.5);
  // 18 lbs: 9 weeks at 2/wk, 12 weeks at 1.5/wk.
  assert.equal(g.reachFast, "2027-03-05");
  assert.equal(g.reachSlow, "2027-03-26");
  assert.equal(g.paceWeightNow, 225); // two weeks at 1.5
  assert.ok(g.onPace);
});
