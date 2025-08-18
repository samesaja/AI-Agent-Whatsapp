import { useMultiFileAuthState, makeWASocket, DisconnectReason, delay } from '@whiskeysockets/baileys';
import express from 'express';
import axios from 'axios';
import * as fs from 'fs';

const app = express();
const PORT = process.env.PORT || 8080;


const OLLAMA_URL = 'http://localhost:11434/api/generate';
const OLLAMA_MODEL = 'mistral'; 


const meetingGroups = {
    dolanan_ai: {
        name: 'Grup Dolanan AI',
        apiUrl: ' '
    },
    carakan: {
        name: 'Tim Carakan',
        apiUrl: ' '
    },
    pt_dki: {
        name: 'Tim Core PT DKI',
        apiUrl: ' '
    },
    ai_driven: {
        name: 'Grup AI Driven',
        apiUrl: ' '
    },
    self: {
        name: 'Diri Sendiri',
        apiUrl: null 
    }
};

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

const sentMessages = new Set();
let pendingMeetings = new Map();

let lastQR = '';
let isConnected = false;

app.get('/whatsapp-status', (req, res) => {
    res.json({
        connected: isConnected,
        qr: lastQR
    });
});

app.get('/get-qr-code', (req, res) => {
    res.json({
        qr: lastQR
    });
});

async function askOllama(userPrompt) {
    const toolList = Object.keys(meetingGroups).map(key => `"${key}"`).join(', ');

    const systemPrompt = `Anda adalah asisten cerdas yang tugasnya adalah memahami permintaan pengguna dan memilih tindakan yang tepat.
    Anda harus memilih salah satu dari alat berikut: ${toolList}, atau "general_conversation".
    Prioritaskan untuk memilih alat meeting jika permintaan pengguna terkait dengan membuat rapat.
    Balas HANYA dengan objek JSON yang berisi "tool_choice" dan "original_request".

    Contoh:
    Pengguna: "buatkan saya meeting dengan tim carakan"
    JSON: {"tool_choice": "carakan", "original_request": "buatkan saya meeting dengan tim carakan"}
    
    Pengguna: "siapa kamu?"
    JSON: {"tool_choice": "general_conversation", "original_request": "siapa kamu?"}`;

    try {
        console.log(`Menganalisis permintaan pengguna: "${userPrompt}"`);
        const response = await axios.post(OLLAMA_URL, {
            model: OLLAMA_MODEL,
            prompt: `${systemPrompt}\n\nPengguna: "${userPrompt}"\nJSON: `,
            stream: false,
            format: 'json' 
        });
      
        return JSON.parse(response.data.response);
    } catch (error) {
        console.error('Error saat menghubungi atau mem-parsing respons Ollama:', error.message);
        return { tool_choice: 'error', original_request: userPrompt };
    }
}

async function startWhatsApp() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: true,
    });
    
    global.sock = sock;

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        
        if(qr) {
            lastQR = qr;
            isConnected = false;
            console.log('QR Code updated:', qr);
        }

        if(connection === 'close') {
            isConnected = false;
            const shouldReconnect = (lastDisconnect?.error)?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('Koneksi ditutup karena:', lastDisconnect.error, 'Reconnecting:', shouldReconnect);
            
            if(shouldReconnect) {
                startWhatsApp();
            }
        } else if(connection === 'open') {
            isConnected = true;
            lastQR = ''; 
            console.log('Terhubung dengan sukses!');
        }
    });

    sock.ev.on('creds.update', saveCreds);
    
    sock.ev.on('messages.upsert', async ({ messages }) => {
        const message = messages[0];
        if (!message.message || message.key.fromMe) return;
        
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

            await sock.sendPresenceUpdate('composing', chatId);

            const ollamaChoice = await askOllama(text);
            const { tool_choice, original_request } = ollamaChoice;
            console.log(`Ollama memilih alat: ${tool_choice}`);

            const selectedGroup = meetingGroups[tool_choice];

            if (selectedGroup) { 
                const requestId = Date.now().toString();
                let targetNumbers = [];

                if (tool_choice === 'self') {
                    targetNumbers.push(chatId);
                    pendingMeetings.set(requestId, { chatId, targetNumbers, requestId });
                } else {
                    try {
                        const apiResponse = await axios.get(selectedGroup.apiUrl);
                        targetNumbers = apiResponse.data.map(entry => entry.nomor || entry.Nomor);
                        pendingMeetings.set(requestId, { chatId, targetNumbers, requestId });
                    } catch (error) {
                        console.error(`Error mengambil nomor dari API ${selectedGroup.name}:`, error.message);
                        await sock.sendMessage(chatId, { text: `Maaf, terjadi kesalahan dalam mengambil nomor grup ${selectedGroup.name}.` });
                        return;
                    }
                }
                
                const webhookUrl = ' '; 
                const payload = { requestId, chatId, message: original_request };
                try {
                    await axios.post(webhookUrl, payload);
                    console.log('Permintaan meeting berhasil dikirim ke webhook.');
                } catch (error) {
                    console.error('Error mengirim ke webhook:', error.message);
                    await sock.sendMessage(chatId, { text: 'Maaf, ada sedikit kendala saat memproses permintaan meeting Anda.' });
                    pendingMeetings.delete(requestId);
                }

            } else if (tool_choice === 'general_conversation') {
                
                await sock.sendMessage(chatId, { text: 'Tentu, saya akan proses permintaan Anda. Mohon tunggu sebentar...' });

            } else { 
                await sock.sendMessage(chatId, { text: 'Maaf, saya tidak mengerti permintaan Anda. Bisa coba dengan kalimat lain?' });
            }
        }
    });

    return sock;
}

app.post('/receive-meeting-link', async (req, res) => {
    try {
        const { link_meeting } = req.body;
        const chatId = req.body.body.chatId;

        console.log(`Link Meeting: ${link_meeting}, Chat ID: ${chatId}`);

        if (!link_meeting || !chatId) {
            return res.status(400).json({ success: false, message: 'link_meeting and chatId are required' });
        }

        const pendingMeeting = Array.from(pendingMeetings.values()).find(meeting => meeting.chatId === chatId);
        if (pendingMeeting) {
            const targetNumbers = pendingMeeting.targetNumbers || [];
            const sock = global.sock;
            const messageText = `Hi Baboe sudah buatkan ruang Meeting, berikut ini linknya : ${link_meeting}`;

            await sock.sendMessage(chatId, { text: messageText });

            for (const number of targetNumbers) {
                if (`${number}@s.whatsapp.net` === chatId) continue;
                
                try {
                    const jidd = `${number}@s.whatsapp.net`;
                    await sock.presenceSubscribe(jidd);
                    await delay(500);
                    await sock.sendPresenceUpdate('composing', jidd);
                    await delay(1000);
                    await sock.sendPresenceUpdate('paused', jidd);
                    await sock.sendMessage(jidd, { text: messageText });
                    console.log(`Pesan terkirim ke ${number}`);
                } catch (error) {
                    console.error(`Error mengirim pesan ke ${number}:`, error);
                }
            }

            pendingMeetings.delete(pendingMeeting.requestId);
            console.log(`Meeting request ${pendingMeeting.requestId} selesai dan dihapus.`);

            res.json({ success: true, message: 'Meeting link sent successfully' });
        } else {
            res.status(404).json({ success: false, message: 'No pending meeting found for this chatId' });
        }
    } catch (error) {
        console.error('Error handling meeting link:', error);
        res.status(500).json({ success: false, message: 'Internal server error' });
    }
});

app.post('/restart-whatsapp', async (req, res) => {
    try {
        const authFolder = 'auth_info_baileys';
        if (fs.existsSync(authFolder)) {
            fs.rmSync(authFolder, { recursive: true, force: true });
        }
        
        await startWhatsApp();
        
        res.json({
            success: true,
            message: 'WhatsApp connection restarted. Please scan QR code.'
        });
    } catch (error) {
        console.error('Error restarting WhatsApp:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to restart WhatsApp connection'
        });
    }
});

app.listen(PORT, () => {
    console.log(`Aplikasi berjalan di http://localhost:${PORT}`);
    startWhatsApp(); 
});