// The course's "now" as an agent process sees it: COURSE_NOW at process start, advancing in real time from there.
// Same rule as the ontology server's clock (apps/ontology/src/clock.ts), but this does NOT patch Date: tools that must stamp
// a course-time value (e.g. a proposal's proposedAt) call courseNow() explicitly.
const startedAt = Date.now();

export function courseNow(): Date {
  const raw = process.env.COURSE_NOW;
  if (!raw) throw new Error("COURSE_NOW is not set (the course's current time, e.g. 2026-04-30T09:00:00Z)");
  const anchor = Date.parse(raw);
  if (Number.isNaN(anchor)) throw new Error(`COURSE_NOW is not a valid date-time: ${raw}`);
  return new Date(anchor + (Date.now() - startedAt));
}
