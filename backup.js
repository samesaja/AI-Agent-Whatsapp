import { useMultiFileAuthState, makeWASocket, DisconnectReason } from '@whiskeysockets/baileys';
import express from 'express';
import axios from 'axios';
import * as fs from 'fs';

const app = express();
const PORT = process.env.PORT || 8080;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

const sentMessages = new Set();

async function startWhatsApp() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: true,
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            if (lastDisconnect.error?.output?.statusCode !== DisconnectReason.loggedOut) {
                console.log('Connection closed. Reconnecting...');
                startWhatsApp();
            }
        } else if (connection === 'open') {
            console.log('Connected to WhatsApp');
        }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const message = messages[0];
        if (!message.message) return;
        
        if (message.key.fromMe) return;

        const messageType = Object.keys(message.message)[0];
        const chatId = message.key.remoteJid;
        const messageId = message.key.id;

        let text = '';
        if (messageType === 'conversation') {
            text = message.message.conversation;
        } else if (messageType === 'extendedTextMessage') {
            text = message.message.extendedTextMessage.text;
        }

        
        if (text && !sentMessages.has(messageId)) {
            console.log(`Pesan diterima: ${text}`);
            sentMessages.add(messageId);

            
            const cleanText = text.toLowerCase().trim();
            
            
            console.log('Clean text:', cleanText);
            console.log('Length:', cleanText.length);
            console.log('ASCII:', [...cleanText].map(c => c.charCodeAt(0)));

            if (cleanText === "buatkan saya meeting hari ini") {
                console.log('Kondisi cocok! Mengirim ke webhook...');
                
                const webhookUrl = 'http://aiflow.senapati.co.id/webhook/958a985f-021f-4cb0-aa7e-090481349158';
                const payload = {
                    chatId: chatId,
                    message: text,
                };

                try {
                    const response = await axios.post(webhookUrl, payload);
                    console.log('Response dari n8n:', response.data);

                    const linkMeeting = response.data.link_meeting;
                    if (linkMeeting) {
                        await sock.sendMessage(chatId, { text: `Meeting telah dibuat! Link: ${linkMeeting}` });
                    } else {
                        await sock.sendMessage(chatId, { text: 'Maaf, terjadi kesalahan dalam membuat meeting.' });
                    }
                } catch (error) {
                    console.error('Error mengirim pesan ke n8n:', error);
                    await sock.sendMessage(chatId, { text: 'Maaf, terjadi kesalahan dalam membuat meeting.' });
                }
            } else {
                console.log('Kondisi tidak cocok');
                await sock.sendMessage(chatId, { text: 'Maaf, saya hanya bisa membantu membuat meeting. Silakan ketik "buatkan saya meeting hari ini"' });
            }
        } else {
            console.log('Pesan tidak dikenali atau sudah direspon:', message);
        }
    });
}


app.listen(PORT, () => {
    console.log(`App listening at http://localhost:${PORT}`);
    startWhatsApp(); 
});
