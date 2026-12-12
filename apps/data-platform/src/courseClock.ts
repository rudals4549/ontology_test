// The frontend's notion of "now", anchored at COURSE_NOW (same idea as the ontology server's clock):
// it starts at COURSE_NOW when the page loads and advances in real time from there.
// Use courseNow() instead of new Date() / Date.now() whenever a date window is computed.

const anchor = __COURSE_NOW__ ? Date.parse(__COURSE_NOW__) : Number.NaN;
const loadedAt = Date.now();

if (__COURSE_NOW__ && Number.isNaN(anchor)) {
  console.warn(`COURSE_NOW is not a valid date-time (${__COURSE_NOW__}); using the real clock`);
}

/** true when COURSE_NOW is set and valid */
export const courseClockActive = !Number.isNaN(anchor);

export function courseNow(): Date {
  return courseClockActive ? new Date(anchor + (Date.now() - loadedAt)) : new Date();
}
