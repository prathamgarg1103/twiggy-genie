import { userRoute } from "@/src/http/api";
import { trackOrder, watchOrder } from "@/src/services/orders";

/** Seconds. When the host cuts the stream off, the browser's EventSource connects again by itself. */
export const maxDuration = 300;

export const GET = userRoute<{ id: string }>(async ({ request, db, user, params }) => {
  // Someone else's order answers 404 here, before the stream has started.
  await trackOrder(db, user.id, params.id);

  const changes = watchOrder(db, user.id, params.id, request.signal);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value: order, done } = await changes.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`data: ${JSON.stringify(order)}\n\n`));
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" },
  });
});
