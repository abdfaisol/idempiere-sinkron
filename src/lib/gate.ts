import path from "path";

export async function callGate(opts: {
  client: string;
  action: string;
  user?: any;
  session?: any;
  data?: any;
}) {
  const { client, action, user, session, data } = opts;
  const handlerPath = path.join(
    process.cwd(),
    "src",
    "lib",
    "bank",
    client,
    `${action}.ts`
  );
  try {
    const mod = await import(handlerPath);
    if (!mod || typeof mod.default !== "function") {
      throw new Error("handler not found or default export not a function");
    }
    // call the handler with (user, session, data)
    return await mod.default({ user, session, data });
  } catch (err) {
    throw err;
  }
}

export default callGate;
