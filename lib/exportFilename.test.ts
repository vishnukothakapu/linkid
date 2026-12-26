import assert from "node:assert/strict";
import { test } from "node:test";

import { exportDisposition } from "@/lib/exportFilename";

const U = "seed-user";
// [name, username, ASCII fallback, full name]
const cases: [string | null, string | null, string, string][] = [
    ["Ada Lovelace", U, "Ada_Lovelace", "Ada_Lovelace"],
    ["देवांग शर्मा", U, U, "देवांग_शर्मा"],
    ["李小龙", U, U, "李小龙"],
    ["Łukasz", U, U, "Łukasz"],
    ["José", U, U, "José"],
    ["Sam 🚀", U, U, "Sam_🚀"],
    ["O’Brien", U, U, "O’Brien"],
    ["O'Brien (Jr)*!", U, "O_Brien__Jr", "O'Brien_(Jr)*!"],
    ['Ann "Annie" Lee', U, "Ann_Annie_Lee", "Ann_Annie_Lee"],
    ["AC/DC", U, "AC_DC", "AC_DC"],
    ["Back\\Slash", U, "Back_Slash", "Back_Slash"],
    ["100% Real %41", U, "100__Real__41", "100%_Real_%41"],
    ["Line\r\nBreak", U, "Line_Break", "Line_Break"],
    ["Ctl\u0001Name", U, "Ctl_Name", "Ctl_Name"],
    ["Del\u007fName", U, "Del_Name", "Del_Name"],
    ["!!! ???", U, U, "!!!_???"],
    ["..", U, U, U],
    ["..", null, "profile", "profile"],
    ["   ", U, U, U],
    ["", U, U, U],
    ["", null, "profile", "profile"],
    [null, U, U, U],
    [null, null, "profile", "profile"],
    ["क".repeat(300), U, U, "क".repeat(60)],
    ["🚀".repeat(300), U, U, "🚀".repeat(60)],
    ["क".repeat(59) + " शर्मा", U, U, "क".repeat(59)],
];

for (const [name, username, fallback, full] of cases) {
    test(`builds a safe header for ${JSON.stringify(name?.slice(0, 20) ?? null)} (username ${username})`, () => {
        const header = exportDisposition({ name, username }, "vcf");

        new Headers({ "Content-Disposition": header });
        assert.match(header, /^[\x20-\x7e]+$/);

        const [, quoted, encoded] =
            header.match(/^attachment; filename="([^"\\/%]*)"(?:; filename\*=UTF-8''([A-Za-z0-9!#$&+.^_`|~%-]+))?$/) ?? [];
        assert.equal(quoted, `${fallback}_profile.vcf`, header);
        assert.ok(Buffer.byteLength(`${full}_profile.vcf`) <= 255);
        assert.equal(encoded && decodeURIComponent(encoded), full === fallback ? undefined : `${full}_profile.vcf`);
    });
}
