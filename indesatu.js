import { useMultiFileAuthState } from '@whiskeysockets/baileys';
import { makeWASocket } from '@whiskeysockets/baileys';
import express from 'express';
import axios from 'axios';
import * as fs from 'fs';

const app = express();
const PORT = process.env.PORT || 8080;

// Middleware untuk parsing JSON
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Fungsi untuk menghubungkan ke WhatsApp
async function connectToWhatsApp() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: true,
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            if (lastDisconnect.error.output.statusCode !== DisconnectReason.loggedOut) {
                console.log('Connection closed, reconnecting...');
                connectToWhatsApp();
            }
        } else if (connection === 'open') {
            console.log('Connected to WhatsApp');
        }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const m = messages[0];
        if (!m.message) return; // Jika tidak ada pesan

        const pesan = m.message.conversation || m.message.extendedTextMessage?.text;

        // Kirim pesan ke webhook n8n
        try {
            await axios.post('http://localhost:5678/webhook-test/958a985f-021f-4cb0-aa7e-090481349158', {
                chatId: m.key.remoteJid,
                message: pesan,
            });
        } catch (error) {
            console.error('Error sending to n8n:', error);
        }

        // Cek apakah pesan dikenali
        if (pesan.toLowerCase() === "buatkan saya meeting hari ini") {
            console.log("Pesan dikenali: " + pesan);
        } else {
            console.log("Pesan tidak dikenali: " + pesan);
        }
    });
}

// Jalankan fungsi untuk menghubungkan ke WhatsApp
connectToWhatsApp();

// Jalankan server Express
app.listen(PORT, () => {
    console.log(`App listening at http://localhost:${PORT}`);
});
