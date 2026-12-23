export const pilot = [
  {
    id: "reserve",
    prompt:
      "The last available seat cannot be booked. Fix the booking check, keeping cancelled trips closed.",
    start: "function canBook(seats, cancelled) { return seats > 1 && !cancelled; }",
    reference: "seats > 0 && !cancelled",
    tests: [
      [[0, false], false],
      [[1, false], true],
      [[4, true], false],
      [[4, false], true],
      [[1, true], false],
    ],
  },
  {
    id: "sort",
    prompt:
      "Sort integer order IDs in ascending order. Return a negative, zero, or positive integer as in a normal comparator. Limit the result to the range -1 to 1.",
    start: "function compare(left, right) { return left < right ? -1 : 1; }",
    reference: "left === right ? 0 : left < right ? -1 : 1",
    tests: [
      [[1, 3], -1],
      [[2, 2], 0],
      [[7, 3], 1],
      [[-2, -2], 0],
      [[0, 1], -1],
    ],
  },
  {
    id: "quota",
    prompt:
      "A paid account is incorrectly blocked by the monthly quota. Fix upload admission. Preserve suspension behavior.",
    start:
      "function canUpload(paid, suspended, credits) { return !suspended && credits > 0; }",
    reference: "!suspended && (paid || credits > 0)",
    tests: [
      [[true, false, 0], true],
      [[true, true, 2], false],
      [[false, false, 0], false],
      [[false, false, 1], true],
      [[false, true, 0], false],
    ],
  },
  {
    id: "arrivals",
    prompt:
      "Fix the platform display when an inbound train is delayed. Show the latest absolute arrival time in minutes, preserving the fallback when no estimate is available.",
    start:
      "function arrival(scheduled, estimate, offset) { return estimate || scheduled; }",
    reference: "(estimate ?? scheduled) + offset",
    tests: [
      [[20, 30, 3], 33],
      [[20, null, 3], 23],
      [[20, 0, 2], 2],
      [[20, null, 0], 20],
      [[20, 22, 0], 22],
    ],
  },
  {
    id: "coupon",
    prompt:
      "Make weekend coupons work for members. Keep the existing weekday and guest rules.",
    start:
      "function discount(member, weekend, coupon) { return member ? 10 : coupon && !weekend ? 5 : 0; }",
    reference: "member ? weekend && coupon ? 15 : 10 : coupon && !weekend ? 5 : 0",
    tests: [
      [[true, true, true], 15],
      [[true, false, true], 10],
      [[false, true, true], 0],
      [[false, false, true], 5],
      [[true, true, false], 10],
    ],
  },
  {
    id: "fulfilment",
    prompt:
      "Allow backorders for unavailable stock. Preserve order admission for normal quantities. A warehouse may be offline.",
    start:
      "function allowed(stock, units, backorder, online) { return online && units > 0 && units <= stock; }",
    reference: "units > 0 && (units <= stock ? online : backorder)",
    tests: [
      [[2, 1, false, true], true],
      [[2, 1, true, false], false],
      [[1, 0, true, true], false],
      [[0, 3, true, false], true],
      [[1, 2, true, true], true],
      [[1, 2, false, true], false],
    ],
  },
]
