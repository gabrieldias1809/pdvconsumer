import path from "node:path";
import { startLocalServer } from "./httpServer";

async function main() {
  const dbPath =
    process.env.PDV_DB_PATH ||
    path.join(process.cwd(), "data", "balcao-facil.db");
  const port = Number(process.env.PDV_PORT || 3456);
  const staticDir = path.join(process.cwd(), "dist");

  const handle = await startLocalServer({ dbPath, port, staticDir });
  console.log(
    `[BalcãoFácil PDV] API local ativa em http://127.0.0.1:${handle.port}`,
  );
  if (handle.lanUrls.length > 0) {
    console.log(
      `[BalcãoFácil PDV] Acesso na rede local: ${handle.lanUrls.join(" | ")}`,
    );
  }
  console.log(`[BalcãoFácil PDV] Banco SQLite: ${dbPath}`);

  const shutdown = async () => {
    await handle.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[BalcãoFácil PDV] Falha ao iniciar servidor:", err);
  process.exit(1);
});
