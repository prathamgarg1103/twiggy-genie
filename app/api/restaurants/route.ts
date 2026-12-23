import { z } from "zod";
import { userRoute } from "@/src/http/api";
import { searchInput } from "@/src/mcp/schemas";
import { searchRestaurants } from "@/src/services/catalog";

const isNumber = new Set(["max_price", "min_rating", "max_eta_minutes", "min_spice", "max_spice", "limit"]);
const isBoolean = new Set(["veg_only", "include_closed"]);

/** Query strings are all text, so convert them before the shared schema checks them. */
function parseParams(params: URLSearchParams): Record<string, unknown> {
  return Object.fromEntries(
    [...params].map(([key, value]) => {
      if (isNumber.has(key)) return [key, Number(value)];
      if (isBoolean.has(key)) return [key, value === "true" ? true : value === "false" ? false : value];
      if (key === "exclude_allergens") return [key, value.split(",")];
      return [key, value];
    }),
  );
}

export const GET = userRoute(async ({ request, db, user }) => {
  const filters = z.strictObject(searchInput).parse(parseParams(new URL(request.url).searchParams));
  return Response.json(await searchRestaurants(db, user, filters));
});
