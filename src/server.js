const express = require('express');
const dotenv = require('dotenv');
const pino = require('pino');
const qrTerminal = require('qrcode-terminal');
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    jidNormalizedUser,
} = require('@whiskeysockets/baileys');

dotenv.config();

const app = express();
const logger = pino({ level: process.env.LOG_LEVEL || 'info' });

app.use(express.json({ limit: '1mb' }));

const state = {
    socket: null,
    isReady: false,
    qr: null,
    lastDisconnectReason: null,
};

const PORT = Number(process.env.PORT || 3000);
const AUTH_DIR = process.env.BAILEYS_AUTH_DIR || 'auth_info_baileys';
const API_KEY = process.env.BOT_API_KEY || '';

function normalizePhoneNumber(rawNumber) {
    if (typeof rawNumber !== 'string' && typeof rawNumber !== 'number') {
        return null;
    }

    const digits = String(rawNumber).replace(/\D/g, '');

    if (!digits) {
        return null;
    }

    if (digits.startsWith('0')) {
        return `62${digits.slice(1)}`;
    }

    if (digits.startsWith('62')) {
        return digits;
    }

    return digits;
}

function shouldAuthenticate(req) {
    return API_KEY.length > 0;
}

function isAuthorized(req) {
    if (!shouldAuthenticate(req)) {
        return true;
    }

    return req.header('x-api-key') === API_KEY;
}

async function connectToWhatsApp() {
    const { state: authState, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const { version, isLatest } = await fetchLatestBaileysVersion();

    logger.info({ version, isLatest }, 'Starting WhatsApp socket');

    const socket = makeWASocket({
        version,
        auth: authState,
        browser: ['paspos-bot', 'Chrome', '1.0.0'],
        markOnlineOnConnect: false,
        syncFullHistory: false,
        logger: logger.child({ service: 'baileys' }),
        connectTimeoutMs: 60_000,
        keepAliveIntervalMs: 20_000,
    });

    state.socket = socket;

    socket.ev.on('creds.update', saveCreds);

    socket.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            state.qr = qr;
            logger.info('QR received. Please scan from WhatsApp mobile app.');
            qrTerminal.generate(qr, { small: true });
        }

        if (connection === 'open') {
            state.isReady = true;
            state.qr = null;
            state.lastDisconnectReason = null;
            logger.info('WhatsApp connection is open and ready');
        }

        if (connection === 'close') {
            state.isReady = false;

            const disconnectCode = lastDisconnect?.error?.output?.statusCode;
            const shouldReconnect = disconnectCode !== DisconnectReason.loggedOut;
            state.lastDisconnectReason = disconnectCode || 'unknown';

            logger.warn(
                {
                    disconnectCode,
                    shouldReconnect,
                },
                'WhatsApp connection closed'
            );

            if (shouldReconnect) {
                setTimeout(() => {
                    connectToWhatsApp().catch((error) => {
                        logger.error({ error }, 'Reconnect attempt failed');
                    });
                }, 3_000);
            } else {
                logger.error('Logged out from WhatsApp session. Delete auth folder and scan QR again.');
            }
        }
    });

    socket.ev.on('messages.upsert', ({ messages, type }) => {
        if (type !== 'notify') {
            return;
        }

        const incomingMessage = messages?.[0];
        const from = incomingMessage?.key?.remoteJid;

        if (from) {
            logger.debug({ from }, 'Incoming message received');
        }
    });
}

app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        whatsapp: {
            ready: state.isReady,
            lastDisconnectReason: state.lastDisconnectReason,
            hasQr: Boolean(state.qr),
        },
        uptime: process.uptime(),
    });
});

app.post('/send-message', async (req, res) => {
    if (!isAuthorized(req)) {
        return res.status(401).json({
            status: 'error',
            message: 'Unauthorized',
        });
    }

    const { number, message } = req.body || {};

    if (!number || !message) {
        return res.status(422).json({
            status: 'error',
            message: 'Fields "number" and "message" are required',
        });
    }

    if (!state.socket || !state.isReady) {
        return res.status(503).json({
            status: 'error',
            message: 'WhatsApp socket is not ready',
        });
    }

    const normalizedPhone = normalizePhoneNumber(number);

    if (!normalizedPhone) {
        return res.status(422).json({
            status: 'error',
            message: 'Invalid phone number format',
        });
    }

    const jid = jidNormalizedUser(`${normalizedPhone}@s.whatsapp.net`);

    try {
        const result = await state.socket.sendMessage(jid, { text: String(message) });

        return res.json({
            status: 'success',
            data: {
                id: result.key.id,
                to: jid,
            },
        });
    } catch (error) {
        logger.error({ error, jid }, 'Failed to send WhatsApp message');

        return res.status(500).json({
            status: 'error',
            message: error?.message || 'Failed to send message',
        });
    }
});

app.listen(PORT, async () => {
    logger.info({ port: PORT }, 'HTTP server started');

    try {
        await connectToWhatsApp();
    } catch (error) {
        logger.error({ error }, 'Initial WhatsApp connection failed');
    }
});

function shutdown(signal) {
    logger.info({ signal }, 'Graceful shutdown started');
    process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
