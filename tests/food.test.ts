import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DRAWINGS, FoodArt } from "../components/food/food";

const dishes: { name: string }[] = JSON.parse(readFileSync("data/raw/twiggy_genie_v1/dishes.json", "utf8"));
const names = [...new Set(dishes.map((dish) => dish.name))];

/** The picture without its label, so that two dishes with the same picture count as the same. */
const draw = (name: string) => renderToStaticMarkup(createElement(FoodArt, { name })).replace(/ aria-label="[^"]*"/, "");

describe("FoodArt", () => {
  it("has a drawing for every dish on the menu", () => {
    const lid = draw("A dish nobody has drawn");
    expect(names.filter((name) => draw(name) === lid)).toEqual([]);
  });

  it("draws every base dish differently", () => {
    const pictures = Object.keys(DRAWINGS).map(draw);
    expect(new Set(pictures).size).toBe(46);
  });

  it("uses the same picture for every size of a dish", () => {
    expect(draw("Idli Sambar (Large)")).toBe(draw("Idli Sambar"));
  });

  it("never writes a broken number into a path", () => {
    expect(names.filter((name) => /NaN|undefined|Infinity/.test(draw(name)))).toEqual([]);
  });
});
