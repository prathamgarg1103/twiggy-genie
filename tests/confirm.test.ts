import { describe, expect, it } from "vitest";
import { isYes } from "../src/genie/confirm";

describe("isYes", () => {
  it.each([
    "yes", "Yes!", "YES please", "yes, go ahead", "ok", "okay do it", "sure, place the order", "confirm it",
    "haan", "haan ji", "haan bhai kar do", "theek hai, order kar do", "हाँ", "ठीक है कर दो", "👍", "yes…", "ok :)", "\"yes\"", "हाँ।",
  ])("accepts %j", (text) => expect(isYes(text)).toBe(true));

  it.each([
    "", "no", "yes?", "yes but make it two", "yes and add a coke", "ok cancel it", "not yes", "yes to the dosa",
    "do", "haan do", "ha ha", "please", "now", "is it ok", "yesterday's order", "place it at home", "don't order it",
    "haan lekin paneer hatao", "yes 2", "कर दो दो", "yes？", "yes؟", "yes ✗", "yes ✘", "yes/no", "~~yes~~", "ok :(",
  ])("rejects %j", (text) => expect(isYes(text)).toBe(false));
});

describe("emoji", () => {
  it.each(["👍", "👌🏽", "ok 👍", "haan ji 🙏", "yes 😊"])("%s is a yes", (text) => expect(isYes(text)).toBe(true));
  it.each(["ok 👎", "yes ❌", "👍👎", "yes 🚫", "🙏", "🤔"])("%s is not a yes", (text) => expect(isYes(text)).toBe(false));
});
