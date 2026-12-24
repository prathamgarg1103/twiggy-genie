import { readBody, userRoute } from "@/src/http/api";
import { addToCartInput, forGuestInput, inputObject, updateCartInput } from "@/src/mcp/schemas";
import { addToCart, updateCartItem, viewCart } from "@/src/services/cart";

export const GET = userRoute(async ({ db, user }) => Response.json(await viewCart(db, user)));

export const POST = userRoute(async ({ request, db, user }) =>
  Response.json(await addToCart(db, user.id, await readBody(request, inputObject({ ...addToCartInput, ...forGuestInput })))),
);

export const PATCH = userRoute(async ({ request, db, user }) =>
  Response.json(await updateCartItem(db, user.id, await readBody(request, inputObject({ ...updateCartInput, ...forGuestInput })))),
);
