// PM2 config for the EC2 server. Run from the server folder: pm2 start ecosystem.config.cjs
module.exports = {
  apps: [
    {
      name: 'mirage-server',
      script: 'src/index.ts',
      node_args: '--import tsx', // runs the TypeScript (and @mirage/shared) directly
      cwd: __dirname, // schema.sql and .env are found relative to this folder
      instances: 1, // >1 needs SOCKET_REDIS_ADAPTER=true
      exec_mode: 'fork',
      max_memory_restart: '1G',
      env: { NODE_ENV: 'production' },
    },
  ],
};
