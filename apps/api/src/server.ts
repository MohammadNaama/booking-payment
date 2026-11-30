import "./config/load-env";
import { app } from "./app";
import { prisma } from "./config/prisma";

async function startServer() {
  const parsedPort = Number(process.env.API_PORT ?? 4000);
  if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
    throw new Error("API_PORT must be a valid TCP port.");
  }

  await prisma.$connect();

  app.listen(parsedPort, () => {
    console.info(`QuickBook API listening on http://localhost:${parsedPort}`);
  });
}

startServer().catch(async (error: unknown) => {
  console.error("Failed to start QuickBook API:", error);
  await prisma.$disconnect();
  process.exitCode = 1;
});
