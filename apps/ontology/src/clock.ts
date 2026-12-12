// Anchors the server's clock at COURSE_NOW: at startup "now" is COURSE_NOW, then it advances
// in real time. Import this module FIRST (see index.ts) so every other module sees the patched Date.
//
//   Date.now()          -> anchored time
//   new Date()          -> anchored time
//   Date()              -> string for the anchored time
//   new Date(value)     -> unchanged (parses/uses `value` as usual)
//
// Only JavaScript's Date is affected: Postgres `now()` (e.g. audit_log.created_at) and timers
// keep using the real clock.

const RealDate = Date;

function anchorOffsetMs(): number | null {
  const raw = process.env.COURSE_NOW;
  if (!raw) return null;
  const anchor = RealDate.parse(raw);
  if (Number.isNaN(anchor)) {
    throw new Error(`COURSE_NOW is not a valid date-time: ${raw}`);
  }
  return anchor - RealDate.now();
}

const offset = anchorOffsetMs();

if (offset === null) {
  console.log("[clock] COURSE_NOW is not set; using the real clock");
} else {
  const anchoredNow = () => RealDate.now() + offset;

  // A Proxy (rather than a subclass) keeps Date callable as a function, `instanceof Date` working
  // and subclassing (`class X extends Date`) intact.
  const AnchoredDate = new Proxy(RealDate, {
    construct(target, args, newTarget) {
      // a bare `new Date()` means "now"; any argument (even undefined) behaves exactly as before
      return Reflect.construct(target, args.length === 0 ? [anchoredNow()] : args, newTarget);
    },
    apply(target) {
      return new target(anchoredNow()).toString(); // Date() called without `new` returns a string
    },
    get(target, prop) {
      if (prop === "now") return anchoredNow;
      return Reflect.get(target, prop, target);
    },
  });

  globalThis.Date = AnchoredDate;
  console.log(`[clock] anchored at ${new RealDate(anchoredNow()).toISOString()} (COURSE_NOW=${process.env.COURSE_NOW})`);
}
