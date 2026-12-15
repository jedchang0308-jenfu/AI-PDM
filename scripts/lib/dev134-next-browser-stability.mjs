// Keep each document on its initial compilation while exercising the fixed
// candidate. Next also sends the current compilation hash on reconnection.
export async function stabilizeNextDevelopmentUpdates(context) {
  const hashes = new Map();
  const updates = new Set([
    "building", "built", "reloadPage", "serverComponentChanges",
    "clientChanges", "serverOnlyChanges", "addedPage", "removedPage",
  ]);
  await context.routeWebSocket(
    url => ["/_next/hmr", "/_next/webpack-hmr"].includes(url.pathname),
    route => {
      const upstream = route.connectToServer();
      const connection = route.url();
      upstream.onMessage(message => {
        let event;
        try {
          event = JSON.parse(String(message));
        } catch {
          route.send(message);
          return;
        }
        const type = event.type ?? event.action;
        if (type === "sync" && typeof event.hash === "string") {
          if (!hashes.has(connection)) hashes.set(connection, event.hash);
          route.send(JSON.stringify({ ...event, hash: hashes.get(connection) }));
          return;
        }
        if (!updates.has(type)) route.send(message);
      });
    },
  );
}
