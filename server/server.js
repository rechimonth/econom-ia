import 'dotenv/config';
import app from './app.js';

// Vercel detects this default Express export and serves it as a single
// Node.js function. Local development still starts a normal HTTP listener.
export default app;

if (process.env.VERCEL !== '1') {
  const port = Number(process.env.PORT || 8787);
  process.on('unhandledRejection', (reason) => {
    console.error('[server] Unhandled promise rejection:', reason);
  });
  process.on('uncaughtException', (error) => {
    console.error('[server] Uncaught exception, shutting down:', error);
    process.exit(1);
  });
  app.listen(port, () => {
    console.log(`Econom-IA API listening on port ${port}`);
  });
}
