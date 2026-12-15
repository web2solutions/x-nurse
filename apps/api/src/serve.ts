import {
  createSequelize, glossarySeedFile, ImportGlossaryCli, ImportGuidesCli,
  peptideGuideSeedFile, peptideInsightsSeedFile, peptideVialSeedFile,
} from '@x-nurse/adapters';
import Container from './container';

const container = new Container(process.env);
await container.verify();
if (process.env.GUIDE_SEED !== 'off') {
  const seeded = await new ImportGuidesCli(createSequelize).run(
    process.env,
    peptideGuideSeedFile,
    peptideInsightsSeedFile,
    peptideVialSeedFile,
  );
  if (seeded.code !== 0) {
    process.stderr.write(seeded.out);
    await container.close();
    process.exit(seeded.code);
  }
  // XNU-154: the in-house glossary as drafts (origin 'import'); matched by slug, idempotent.
  const glossary = await new ImportGlossaryCli(createSequelize).run(process.env, glossarySeedFile);
  if (glossary.code !== 0) {
    process.stderr.write(glossary.out);
    await container.close();
    process.exit(glossary.code);
  }
}
const { host, port } = container.config;
const server = container.server().create();
server.listen(port, host, () => {
  process.stdout.write(`x-nurse API listening on http://${host}:${port}\n`);
});
const stop = () => {
  server.close(() => {
    container.close().finally(() => process.exit(0));
  });
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
