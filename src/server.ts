import { createApp } from './app';
import { env } from './config/env';
import { startSyncCronJob } from './jobs/sync.job';

const app = createApp();

app.listen(env.port, () => {
  console.log(`Te Ahorro Backend corriendo en http://localhost:${env.port}`);
  startSyncCronJob();
});
