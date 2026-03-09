module.exports = {
    apps: [
        {
            name: 'whatsapp-bot',
            script: 'src/server.js',
            instances: 1,
            autorestart: true,
            watch: false,
            max_memory_restart: '250M',
            env: {
                NODE_ENV: 'production',
            },
        },
    ],
};
