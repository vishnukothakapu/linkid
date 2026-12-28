import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTopBreakdown, computePercentChange } from "@/lib/analyticsMath";

test("computePercentChange returns a positive percentage when clicks increased", () => {
    assert.strictEqual(computePercentChange(118, 100), 18);
});

test("computePercentChange returns a negative percentage when clicks decreased", () => {
    assert.strictEqual(computePercentChange(82, 100), -18);
});

test("computePercentChange returns 0 when there is no change", () => {
    assert.strictEqual(computePercentChange(100, 100), 0);
});

test("computePercentChange returns \"new\" when previous period had zero clicks but current has clicks", () => {
    assert.strictEqual(computePercentChange(50, 0), "new");
});

test("computePercentChange returns null when both periods had zero clicks", () => {
    assert.strictEqual(computePercentChange(0, 0), null);
});

test("computePercentChange returns -100 when clicks dropped to zero", () => {
    assert.strictEqual(computePercentChange(0, 50), -100);
});

test("buildTopBreakdown groups empty values and trims labels", () => {
    const breakdown = buildTopBreakdown(
        [
            { key: null, count: 1 },
            { key: "   ", count: 2 },
            { key: "  google.com ", count: 4 },
        ],
        "Direct / Unknown"
    );

    assert.deepStrictEqual(breakdown, [
        { label: "google.com", count: 4 },
        { label: "Direct / Unknown", count: 3 },
    ]);
});

test("buildTopBreakdown rolls overflow rows into Other", () => {
    const breakdown = buildTopBreakdown(
        [
            { key: "one", count: 10 },
            { key: "two", count: 9 },
            { key: "three", count: 8 },
            { key: "four", count: 7 },
            { key: "five", count: 6 },
            { key: "six", count: 5 },
            { key: "seven", count: 4 },
            { key: "eight", count: 3 },
            { key: "nine", count: 2 },
        ],
        "Unknown"
    );

    assert.deepStrictEqual(breakdown, [
        { label: "one", count: 10 },
        { label: "two", count: 9 },
        { label: "three", count: 8 },
        { label: "four", count: 7 },
        { label: "five", count: 6 },
        { label: "six", count: 5 },
        { label: "seven", count: 4 },
        { label: "eight", count: 3 },
        { label: "Other", count: 2 },
    ]);
});

test("buildTopBreakdown merges overflow into existing Other bucket without duplicating it", () => {
    const rows = [
        { key: "one", count: 10 },
        { key: "Other", count: 9 },
        { key: "two", count: 8 },
        { key: "three", count: 7 },
        { key: "four", count: 6 },
        { key: "five", count: 5 },
        { key: "six", count: 4 },
        { key: "seven", count: 3 },
        { key: "eight", count: 2 },
        { key: "nine", count: 1 },
    ];
    const breakdown = buildTopBreakdown(rows, "Unknown");
    const totalInput = rows.reduce((sum, row) => sum + row.count, 0);
    const totalOutput = breakdown.reduce((sum, entry) => sum + entry.count, 0);

    assert.strictEqual(totalOutput, totalInput);
    assert.strictEqual(new Set(breakdown.map((entry) => entry.label)).size, breakdown.length);
    assert.deepStrictEqual(breakdown, [
        { label: "one", count: 10 },
        { label: "two", count: 8 },
        { label: "three", count: 7 },
        { label: "four", count: 6 },
        { label: "five", count: 5 },
        { label: "six", count: 4 },
        { label: "seven", count: 3 },
        { label: "eight", count: 2 },
        { label: "Other", count: 10 },
    ]);
});

test("buildTopBreakdown merges overflow into Other when fallbackLabel is Other", () => {
    const rows = [
        { key: null, count: 6 },
        { key: "   ", count: 3 },
        { key: "one", count: 10 },
        { key: "two", count: 8 },
        { key: "three", count: 7 },
        { key: "four", count: 6 },
        { key: "five", count: 5 },
        { key: "six", count: 4 },
        { key: "seven", count: 3 },
        { key: "eight", count: 2 },
        { key: "nine", count: 1 },
    ];
    const breakdown = buildTopBreakdown(rows, "Other");
    const totalInput = rows.reduce((sum, row) => sum + row.count, 0);
    const totalOutput = breakdown.reduce((sum, entry) => sum + entry.count, 0);

    assert.strictEqual(totalOutput, totalInput);
    assert.strictEqual(new Set(breakdown.map((entry) => entry.label)).size, breakdown.length);
    assert.deepStrictEqual(breakdown, [
        { label: "one", count: 10 },
        { label: "two", count: 8 },
        { label: "three", count: 7 },
        { label: "four", count: 6 },
        { label: "five", count: 5 },
        { label: "six", count: 4 },
        { label: "seven", count: 3 },
        { label: "eight", count: 2 },
        { label: "Other", count: 10 },
    ]);
});

test("buildTopBreakdown merges Other from overflow rows without duplicating it", () => {
    const rows = [
        { key: "one", count: 10 },
        { key: "two", count: 9 },
        { key: "three", count: 8 },
        { key: "four", count: 7 },
        { key: "five", count: 6 },
        { key: "six", count: 5 },
        { key: "seven", count: 4 },
        { key: "eight", count: 3 },
        { key: "nine", count: 2 },
        { key: "Other", count: 1 },
    ];
    const breakdown = buildTopBreakdown(rows, "Unknown");
    const totalInput = rows.reduce((sum, row) => sum + row.count, 0);
    const totalOutput = breakdown.reduce((sum, entry) => sum + entry.count, 0);

    assert.strictEqual(totalOutput, totalInput);
    assert.strictEqual(new Set(breakdown.map((entry) => entry.label)).size, breakdown.length);
    assert.deepStrictEqual(breakdown, [
        { label: "one", count: 10 },
        { label: "two", count: 9 },
        { label: "three", count: 8 },
        { label: "four", count: 7 },
        { label: "five", count: 6 },
        { label: "six", count: 5 },
        { label: "seven", count: 4 },
        { label: "eight", count: 3 },
        { label: "Other", count: 3 },
    ]);
});
