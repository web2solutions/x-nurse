// 035/AC-016.1 (T-037): visitors that send requests through nginx while the instances change. Each
// request uses a new connection. It prints how many were answered and every failure.
// Usage: bun load.mjs SECONDS VISITORS [api]     with `api`, nobody asks for the site
const [seconds, visitors] = process.argv.slice(2).map(Number);
const end = Date.now() + seconds * 1000;
const requests = [
  {
    method: 'POST', path: '/v1/health', body: '{}', status: 405,
  },
  { method: 'GET', path: '/v1/health', status: 200 },
  { method: 'GET', path: '/robots.txt', status: 200 },
].filter(({ path }) => process.argv[4] !== 'api' || path.startsWith('/v1/'));
const failures = {};
let answered = 0;

const send = async ({
  method, path, body, status,
}) => {
  try {
    const answer = await fetch(`http://127.0.0.1:8081${path}`, {
      method, body, keepalive: false, headers: { connection: 'close' },
    });
    await answer.arrayBuffer();
    return answer.status === status ? null : answer.status;
  } catch (error) {
    return error.code ?? error.message;
  }
};

const visit = async (count) => {
  if (Date.now() >= end) return;
  const request = requests[count % requests.length];
  const failure = await send(request);
  if (failure === null) answered += 1;
  else {
    const name = `${request.method} ${request.path} ${failure}`;
    failures[name] = (failures[name] ?? 0) + 1;
  }
  await visit(count + 1);
};

await Promise.all(Array.from({ length: visitors }, (_, index) => visit(index)));
process.stdout.write(`${JSON.stringify({ answered, failures })}\n`);
