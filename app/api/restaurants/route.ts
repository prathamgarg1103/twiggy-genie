import { userRoute } from "@/src/http/api";
import { searchParams } from "@/src/http/schemas";
import { searchRestaurants } from "@/src/services/catalog";

export const GET = userRoute(async ({ request, db, user }) =>
  Response.json(await searchRestaurants(db, user, searchParams(new URL(request.url).searchParams))),
);
