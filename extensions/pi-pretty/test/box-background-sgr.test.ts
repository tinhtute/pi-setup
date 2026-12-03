/**
 * The box background is re-applied on every painted line, so `preserveBoxBackground`
 * strips the SGR codes that would repaint the background and keeps everything else.
 * Getting the argument counts wrong drops colour instead of background: a 256-colour
 * foreground index in the 40-49/100-107 range reads as a background code when it is
 * parsed on its own, and an extended background that swallows one argument too many
 * eats the next code. Both are pinned here through `fillToolBackground`, the only
 * path that applies the filter.
 */

import { describe, expect, it } from "vitest";

import { fillToolBackground } from "../src/render.js";

/** Paint an empty background so only the stripped sequence is left to inspect. */
function stripped(sgr: string): string {
	return fillToolBackground(`${sgr}X`, "").replace("X", "");
}

describe("box background SGR filtering", () => {
	it("keeps a 256-colour foreground index that collides with the background range", () => {
		expect(stripped("\x1b[38;5;42m")).toBe("\x1b[38;5;42m");
		expect(stripped("\x1b[38;5;41m")).toBe("\x1b[38;5;41m");
		expect(stripped("\x1b[38;5;104m")).toBe("\x1b[38;5;104m");
	});

	it("keeps a truecolor foreground whole", () => {
		expect(stripped("\x1b[38;2;1;2;3m")).toBe("\x1b[38;2;1;2;3m");
	});

	it("drops basic and 256-colour backgrounds", () => {
		expect(stripped("\x1b[41m")).toBe("");
		expect(stripped("\x1b[104m")).toBe("");
		expect(stripped("\x1b[48;5;42m")).toBe("");
	});

	it("skips exactly the arguments an extended background owns", () => {
		expect(stripped("\x1b[48;2;1;2;3m")).toBe("");
		// The `31` after the background belongs to the foreground and must survive;
		// consuming it left the line with no colour at all.
		expect(stripped("\x1b[1;48;2;1;2;3;31m")).toBe("\x1b[1;31m");
		expect(stripped("\x1b[1;48;5;42;31m")).toBe("\x1b[1;31m");
	});
});
