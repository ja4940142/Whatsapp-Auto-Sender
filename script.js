const socket = io();

const connectionStatus = document.getElementById('connection-status');
const qrCodeImg = document.getElementById('qr-code');
const qrContainer = document.getElementById('qr-container');
const readyMessage = document.getElementById('ready-message');

const numbersInput = document.getElementById('numbers');
const messagesInput = document.getElementById('messages');
const intervalInput = document.getElementById('interval');
const limitInput = document.getElementById('limit');
const pauseTimeInput = document.getElementById('pauseTime');

const startBtn = document.getElementById('start-btn');
const stopBtn = document.getElementById('stop-btn');

const totalNumbersSpan = document.getElementById('total-numbers');
const sentCountSpan = document.getElementById('sent-count');
const currentStatusSpan = document.getElementById('current-status');
const progressBar = document.getElementById('progress-bar');

let totalNumbers = 0;

// Socket events
socket.on('qr', (url) => {
    qrCodeImg.src = url;
    qrCodeImg.style.display = 'block';
    qrContainer.querySelector('p').style.display = 'none';
});

socket.on('ready', (isReady) => {
    if (isReady) {
        qrContainer.style.display = 'none';
        readyMessage.style.display = 'block';
        startBtn.disabled = false;
    } else {
        qrContainer.style.display = 'block';
        readyMessage.style.display = 'none';
        startBtn.disabled = true;
    }
});

socket.on('status', (status) => {
    connectionStatus.textContent = status;
});

socket.on('stats', (stats) => {
    sentCountSpan.textContent = stats.messagesSent;
    currentStatusSpan.textContent = stats.sendingStatus.toUpperCase();
    
    if (totalNumbers > 0) {
        const percent = (stats.messagesSent / totalNumbers) * 100;
        progressBar.style.width = `${percent}%`;
    }

    if (stats.sendingStatus === 'sending' || stats.sendingStatus === 'waiting' || stats.sendingStatus === 'paused') {
        startBtn.disabled = true;
        stopBtn.disabled = false;
    } else {
        startBtn.disabled = false;
        stopBtn.disabled = true;
    }
});

// UI Logic
startBtn.addEventListener('click', async () => {
    const rawNumbers = numbersInput.value.split(',').map(n => n.trim()).filter(n => n);
    const rawMessages = messagesInput.value.split('\n').map(m => m.trim()).filter(m => m);
    
    if (rawNumbers.length === 0) {
        alert('Please enter at least one phone number.');
        return;
    }
    if (rawMessages.length === 0) {
        alert('Please enter at least one message.');
        return;
    }

    totalNumbers = rawNumbers.length;
    totalNumbersSpan.textContent = totalNumbers;

    const config = {
        numbers: rawNumbers,
        messages: rawMessages,
        interval: parseFloat(intervalInput.value),
        limit: parseInt(limitInput.value),
        pauseTime: parseInt(pauseTimeInput.value)
    };

    try {
        const response = await fetch('/api/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(config)
        });
        const result = await response.json();
        if (result.error) {
            alert(result.error);
        }
    } catch (err) {
        console.error('Failed to start sending', err);
    }
});

stopBtn.addEventListener('click', async () => {
    try {
        await fetch('/api/stop', { method: 'POST' });
    } catch (err) {
        console.error('Failed to stop sending', err);
    }
});
