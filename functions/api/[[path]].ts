/**
 * GoalCron Pages entry point.
 * The static SPA is served by Pages; every /api/* request is proxied to the
 * Worker that owns D1, cron, Telegram, Web Push and settlement.
 */
export const onRequest: PagesFunction = async (context) => {
  const incoming = new URL(context.request.url);
  const target = new URL(incoming.pathname + incoming.search, "https://goalcron.goalcron.workers.dev");
  const headers = new Headers(context.request.headers);
  headers.delete("host");
  const init: RequestInit = {
    method: context.request.method,
    headers,
    redirect: "manual",
  };
  if (!["GET", "HEAD"].includes(context.request.method)) {
    init.body = context.request.body;
  }
  return fetch(new Request(target.toString(), init));
};
