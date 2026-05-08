module.exports = {
  apps: [
    {
      name: 'vero',
      script: 'server.js',
      instances: 'max',      // use all CPU cores
      exec_mode: 'cluster',  // share the port across instances
      watch: false,
      max_memory_restart: '512M',

      // Limit V8 heap per worker to leave RAM for Redis / Nginx / OS
      node_args: '--max-old-space-size=384',

      env: {
        NODE_ENV: 'development',
        PORT: 5000,
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 5000,
      },

      // Graceful shutdown — wait for in-flight requests
      kill_timeout: 5000,
      wait_ready: true,
      listen_timeout: 10_000,

      // Auto-restart on crash
      max_restarts: 10,
      restart_delay: 4000,       // 4s — prevents rapid restart loop
      min_uptime: '10s',         // process that dies within 10s is a code bug

      // Log rotation
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
};
