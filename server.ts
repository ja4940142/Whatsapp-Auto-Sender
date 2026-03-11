import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { Client, LocalAuth } from "whatsapp-web.js";
import qrcode from "qrcode";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);
const PORT = 3000;

app.use(express.json());
app.use(express.static("public"));

let client: Client | null = null;
let isReady = false;
let sendingStatus = "idle"; // idle, sending, paused, waiting
let messagesSent = 0;
let stopRequested = false;

// Initialize WhatsApp Client
function initWhatsApp() {
    if (client) return;

    client = new Client({
        authStrategy: new LocalAuth(),
        puppeteer: {
            headless: true,
            args: [
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-accelerated-2d-canvas",
                "--no-first-run",
                "--no-zygote",
                "--single-process",
                "--disable-gpu"
            ],
        }
    });

    client.on("qr", async (qr) => {
        console.log("QR Received");
        try {
            const url = await qrcode.toDataURL(qr);
            io.emit("qr", url);
            io.emit("status", "Scan the QR code to connect");
        } catch (err) {
            console.error("Failed to generate QR", err);
        }
    });

    client.on("ready", () => {
        console.log("Client is ready!");
        isReady = true;
        io.emit("ready", true);
        io.emit("status", "Connected to WhatsApp");
    });

    client.on("authenticated", () => {
        console.log("Authenticated");
        io.emit("authenticated", true);
    });

    client.on("auth_failure", (msg) => {
        console.error("Auth failure", msg);
        io.emit("status", "Authentication failed: " + msg);
    });

    client.on("disconnected", (reason) => {
        console.log("Disconnected", reason);
        isReady = false;
        client = null;
        io.emit("ready", false);
        io.emit("status", "Disconnected: " + reason);
    });

    client.initialize().catch(err => {
        console.error("Initialization error", err);
        io.emit("status", "Initialization error: " + err.message);
    });
}

// Socket connection
io.on("connection", (socket) => {
    console.log("New client connected");
    socket.emit("ready", isReady);
    socket.emit("status", isReady ? "Connected to WhatsApp" : "Initializing...");
    socket.emit("stats", { messagesSent, sendingStatus });

    if (!isReady && !client) {
        initWhatsApp();
    }
});

// Helper to delay
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Sending Logic
app.post("/api/send", async (req, res) => {
    if (!isReady || !client) {
        return res.status(400).json({ error: "WhatsApp not connected" });
    }

    const { numbers, messages, interval, limit, pauseTime } = req.body;

    if (!numbers || !numbers.length || !messages || !messages.length) {
        return res.status(400).json({ error: "Missing numbers or messages" });
    }

    res.json({ success: true, message: "Sending started" });

    stopRequested = false;
    sendingStatus = "sending";
    messagesSent = 0;
    io.emit("stats", { messagesSent, sendingStatus });

    let count = 0;
    for (const number of numbers) {
        if (stopRequested) break;

        // Clean number
        let formattedNumber = number.replace(/\D/g, "");
        if (!formattedNumber.endsWith("@c.us")) {
            formattedNumber += "@c.us";
        }

        // Pick a random message from the list
        const message = messages[Math.floor(Math.random() * messages.length)];

        try {
            await client.sendMessage(formattedNumber, message);
            messagesSent++;
            count++;
            console.log(`Sent to ${formattedNumber}`);
            io.emit("stats", { messagesSent, sendingStatus: "sending" });

            // Check limit
            if (count >= limit && count < numbers.length) {
                sendingStatus = "paused";
                io.emit("stats", { messagesSent, sendingStatus });
                console.log(`Limit reached. Pausing for ${pauseTime} minutes...`);
                await delay(pauseTime * 60 * 1000);
                count = 0;
                sendingStatus = "sending";
                io.emit("stats", { messagesSent, sendingStatus });
            } else if (count < numbers.length) {
                // Normal interval
                sendingStatus = "waiting";
                io.emit("stats", { messagesSent, sendingStatus });
                await delay(interval * 60 * 1000);
                sendingStatus = "sending";
                io.emit("stats", { messagesSent, sendingStatus });
            }
        } catch (err) {
            console.error(`Failed to send to ${number}`, err);
        }
    }

    sendingStatus = "idle";
    io.emit("stats", { messagesSent, sendingStatus });
    io.emit("status", "Sending completed");
});

app.post("/api/stop", (req, res) => {
    stopRequested = true;
    sendingStatus = "idle";
    res.json({ success: true });
});

httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
