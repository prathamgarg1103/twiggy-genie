import { z } from "zod";
import { readBody, userRoute } from "@/src/http/api";
import { addToCartInput, forGuestInput, updateCartInput } from "@/src/mcp/schemas";
import { addToCart, updateCartItem, viewCart } from "@/src/services/cart";

export const GET = userRoute(async ({ db, user }) => Response.json(await viewCart(db, user)));

export const POST = userRoute(async ({ request, db, user }) =>
  Response.json(await addToCart(db, user.id, await readBody(request, z.object({ ...addToCartInput, ...forGuestInput })))),
);

export const PATCH = userRoute(async ({ request, db, user }) =>
  Response.json(await updateCartItem(db, user.id, await readBody(request, z.object({ ...updateCartInput, ...forGuestInput })))),
);
