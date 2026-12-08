import { buildApp } from './app.js';

const port = Number(process.env.PORT ?? 3001);

async function start() {
  const app = await buildApp();
  await app.listen({ port, host: '0.0.0.0' });
  console.log(`RouteMind AI Backend API listening on http://localhost:${port}`);
}

start().catch((err) => {
  console.error('Failed to start RouteMind AI server:', err);
  process.exit(1);
});
