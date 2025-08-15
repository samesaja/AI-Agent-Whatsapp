import { useMultiFileAuthState, makeWASocket, DisconnectReason, delay } from '@whiskeysockets/baileys';
import express from 'express';
import axios from 'axios';
import * as fs from 'fs';

const app = express();
const PORT = process.env.PORT || 8080;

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
            let requestId = Date.now().toString();
            let targetNumbersDolanan = [];
            let targetNumbersCarakan = [];
            let targetNumbersDKI = [];
            let targetNumbersAIDriven = [];

            if (cleanText.includes("buatkan saya meeting hari ini")) {
                targetNumbersDolanan.push(chatId);
                pendingMeetings.set(requestId, { chatId, targetNumbersDolanan, requestId });
                console.log(`Chat ID disimpan untuk diri sendiri: ${chatId}`);
            } else if (cleanText.includes("buatkan saya meeting dengan grup dolanan ai")) {
                try {
                    const dolananResponse = await axios.get(' ');
                    console.log('Response dari API Dolanan AI:', dolananResponse.data);
                    targetNumbersDolanan = dolananResponse.data.map(entry => entry.nomor);
                    pendingMeetings.set(requestId, { chatId, targetNumbersDolanan, requestId });
                    console.log(`Chat ID disimpan untuk grup dolanan AI: ${chatId}`);
                } catch (error) {
                    console.error('Error mengambil nomor dari API Dolanan AI:', error.message);
                    await sock.sendMessage(chatId, { text: 'Maaf, terjadi kesalahan dalam mengambil nomor grup Dolanan AI.' });
                    return;
                }
            } else if (cleanText.includes("buatkan saya meeting dengan tim carakan")) {
                try {
                    const carakanResponse = await axios.get('');
                    console.log('Response dari API Carakan:', carakanResponse.data);
                    targetNumbersCarakan = carakanResponse.data.map(entry => entry.nomor);
                    pendingMeetings.set(requestId, { chatId, targetNumbersCarakan, requestId });
                    console.log(`Chat ID disimpan untuk grup carakan: ${chatId}`);
                } catch (error) {
                    console.error('Error mengambil nomor dari API Carakan:', error.message);
                    await sock.sendMessage(chatId, { text: 'Maaf, terjadi kesalahan dalam mengambil nomor grup Carakan.' });
                    return;
                }
            } else if (cleanText.includes("buatkan saya meeting dengan tim core pt dki")) {
                try {
                    const dkiResponse = await axios.get(' ');
                    console.log('Response dari API PT DKI:', dkiResponse.data);
                    targetNumbersDKI = dkiResponse.data.map(entry => entry.Nomor);
                    pendingMeetings.set(requestId, { chatId, targetNumbersDKI, requestId });
                    console.log(`Chat ID disimpan untuk grup PT DKI: ${chatId}`);
                } catch (error) {
                    console.error('Error mengambil nomor dari API PT DKI:', error.message);
                    await sock.sendMessage(chatId, { text: 'Maaf, terjadi kesalahan dalam mengambil nomor grup PT DKI.' });
                    return;
                }
            } else if (cleanText.includes("buatkan saya meeting dengan grup ai driven")) {
                try {
                    const aiDrivenResponse = await axios.get('');
                    console.log('Response dari API AI Driven:', aiDrivenResponse.data);
                    targetNumbersAIDriven = aiDrivenResponse.data.map(entry => entry.nomor);
                    pendingMeetings.set(requestId, { chatId, targetNumbersAIDriven, requestId });
                    console.log(`Chat ID disimpan untuk grup AI Driven: ${chatId}`);
                } catch (error) {
                    console.error('Error mengambil nomor dari API AI Driven:', error.message);
                    await sock.sendMessage(chatId, { text: 'Maaf, terjadi kesalahan dalam mengambil nomor grup AI Driven.' });
                    return;
                }
            } else {
                console.log('Kondisi tidak cocok');
                await sock.sendMessage(chatId, { text: 'baboe tidak dapat membantumu dengan itu , apakah ada hal lain yang dapat baboe carik bantu ?' });
                return;
            }

            const webhookUrl = ' ';

            const payload = {
                requestId: requestId,
                chatId: chatId,
                message: text,
            };

            try {
                const response = await axios.post(webhookUrl, payload);
                console.log('Response dari n8n:', response.data);
                
            } catch (error) {
                console.error('Error mengirim pesan ke n8n atau mengirim pesan WhatsApp:', error.message);
                await sock.sendMessage(chatId, { text: 'maaf ada sedikit kendala , baboe akan segera mengatasinya...' });
                const keys = Array.from(pendingMeetings.keys());
                for (const key of keys) {
                    if (key === requestId) {
                        pendingMeetings.delete(key);
                        break;
                    }
                }
            }
        } else {
            console.log('Pesan tidak dikenali atau sudah direspon:', message);
        }
    });

    return sock;
}

app.post('/receive-meeting-link', async (req, res) => {
    try {
        const { link_meeting } = req.body;
        const chatId = req.body.body.chatId;

        console.log(`Link Meeting: ${link_meeting}, Chat ID: ${chatId}`);

        if (!link_meeting) {
            return res.status(400).json({ 
                success: false, 
                message: 'link_meeting is required' 
            });
        }

        if (!chatId) {
            return res.status(404).json({ 
                success: false, 
                message: 'No active chatId found' 
            });
        }

        const pendingMeeting = Array.from(pendingMeetings.values()).find(meeting => meeting.chatId === chatId);
        if (pendingMeeting) {
            const targetNumbersDolanan = pendingMeeting.targetNumbersDolanan || [];
            const targetNumbersCarakan = pendingMeeting.targetNumbersCarakan || [];
            const targetNumbersDKI = pendingMeeting.targetNumbersDKI || [];
            const targetNumbersAIDriven = pendingMeeting.targetNumbersAIDriven || [];
            
            const sock = global.sock;
            await sock.sendMessage(chatId, { 
                text: `Hi Baboe sudah buatkan ruang Meeting, berikut ini linknya : ${link_meeting}` 
            });

            async function sendWhatsAppMessageToMultiple(targetNumbers, text) {
                for (const number of targetNumbers) {
                    try {
                        console.log(`Mengirim pesan ke ${number}`);
                        const jidd = `${number}@s.whatsapp.net`;
                        await sock.presenceSubscribe(jidd);
                        await delay(500);
                        await sock.sendPresenceUpdate('composing', jidd);
                        await delay(2000);
                        await sock.sendPresenceUpdate('paused', jidd);
                        const mess = await sock.sendMessage(jidd, { text: text });
                        console.log(mess.key);
                    } catch (error) {
                        console.error(`Error mengirim pesan ke ${number}:`, error);
                    }
                }
            }
            
            if (targetNumbersDolanan.length > 0) {
                await sendWhatsAppMessageToMultiple(targetNumbersDolanan, `Hi Baboe sudah buatkan ruang Meeting, berikut ini linknya : ${link_meeting}`);
            }
            if (targetNumbersCarakan.length > 0) {
                await sendWhatsAppMessageToMultiple(targetNumbersCarakan, `Hi Baboe sudah buatkan ruang Meeting, berikut ini linknya : ${link_meeting}`);
            }
            if (targetNumbersDKI.length > 0) {
                await sendWhatsAppMessageToMultiple(targetNumbersDKI, `Hi Baboe sudah buatkan ruang Meeting, berikut ini linknya : ${link_meeting}`);
            }
            if (targetNumbersAIDriven.length > 0) {
                await sendWhatsAppMessageToMultiple(targetNumbersAIDriven, `Hi Baboe sudah buatkan ruang Meeting, berikut ini linknya : ${link_meeting}`);
            }
            console.log(pendingMeeting,"sebelum di hapus")
            const keys = Array.from(pendingMeetings.keys());
            for (const key of keys) {
                if (key === pendingMeeting.requestId) {
                    pendingMeetings.delete(key);
                    break; // Exit the loop once the entry is deleted
                }
            }
            console.log(pendingMeeting,"sesudah")

            res.json({ 
                success: true, 
                message: 'Meeting link sent successfully' 
            });
        } else {
            res.status(404).json({ 
                success: false, 
                message: 'No pending meeting found for this chatId' 
            });
        }
    } catch (error) {
        console.error('Error handling meeting link:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Internal server error' 
        });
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
    
    app.post('/sendwa', async (req, res) => {
        const { GSM, link_meeting } = req.body;
        if (!GSM || !link_meeting) {
            return res.status(400).json({ success: false, message: 'GSM and link_meeting are required' });
        }

        try {
            const result = await sendWhatsAppMessage(GSM, `Hi Baboe sudah buatkan ruang Meeting, Topik Meeting "isi topik", berikut ini linknya : ${link_meeting}`);
            res.json({ success: true, result });
        } catch (error) {
            res.status(500).json({ success: false, message: 'Failed to send message' });
        }
    });
});

app.listen(PORT, () => {
    console.log(`App listening at http://localhost:${PORT}`);
    startWhatsApp(); 
});
