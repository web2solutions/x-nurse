// 035/FR-016 (plan 2.12): the instances of the product. infra/server/instances.sh reads the same
// list, and a test compares it with the upstreams of nginx.
const path = require('node:path');

const services = {
  api: { instances: 2, port: 8788, memory: '400M' },
  // Each instance of the site has its own port, because the API calls every one (AC-016.3).
  site: { instances: 1, port: 3100, memory: '700M' },
};

/** Distance from the port of a service to the one where a new version is tried. */
const spareOffset = 1000;

// PM2 keeps the path of the first start in every later reload. It must be the link that moves from
// one release to the next, and never the directory of a release.
const current = '/opt/xnurse/current';

/** The PM2 file of a service. With XNURSE_TRY it describes one instance of a release under trial. */
module.exports.configuration = (name) => {
  const { instances, port, memory } = services[name];
  const trial = process.env.XNURSE_TRY;
  const release = trial || current;
  const first = String(trial ? port + spareOffset : port);
  return {
    apps: [{
      name: trial ? `${name}-try` : name,
      cwd: release,
      script: path.join(release, `infra/server/pm2/${name}.cjs`),
      exec_mode: 'cluster',
      instances: trial ? 1 : instances,
      autorestart: !trial,
      wait_ready: true,
      // PM2 ends the former instance after this time even without the word, so it is generous.
      listen_timeout: 30_000,
      // The API cuts what is still open after 45 s; systemd ends everything after 60 s.
      kill_timeout: 50_000,
      max_memory_restart: memory,
      exp_backoff_restart_delay: 100,
      // systemd writes the output in the journal, which has its own limits.
      out_file: '/dev/null',
      error_file: '/dev/null',
      pmx: false,
      ...(name === 'api'
        ? { env: { API_HOST: '127.0.0.1', API_PORT: first, API_SHARED_PORT: trial ? 'off' : 'on' } }
        : {
          increment_var: 'PORT',
          env: {
            PORT: first,
            // The pages of a new version come from its own API, which is on trial beside it. When a stopped
            // site gets its pages after the change, that API is already in use.
            ...(trial ? {
              API_ORIGIN: `http://127.0.0.1:${services.api.port + (process.env.XNURSE_TRY_API === 'in-use' ? 0 : spareOffset)}`,
              SITE_PAGES_TRIAL: 'on',
            } : {}),
          },
        }),
    }],
  };
};
module.exports.services = services;
module.exports.spareOffset = spareOffset;
