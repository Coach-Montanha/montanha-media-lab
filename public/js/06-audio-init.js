        // --- AUDIO STUDIO STANDALONE ENGINE ---
        let audioStudioBuffer = null;
        let audioStudioContext = null;

        async function loadAudioStudioFile(e) {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            const player = document.getElementById('audioStudioPlayer');
            player.src = URL.createObjectURL(file);
            try {
                audioStudioContext = new (window.AudioContext || window.webkitAudioContext)();
                const arrayBuf = await file.arrayBuffer();
                audioStudioBuffer = await audioStudioContext.decodeAudioData(arrayBuf);
                const durMs = Math.round(audioStudioBuffer.duration * 1000);
                document.getElementById('audioStudioStartMs').value = 0;
                document.getElementById('audioStudioEndMs').value = durMs;
                document.getElementById('audioStudioDuration').textContent = `00:00 / ${formatMs(durMs)}`;
                drawAudioStudioWaveform(audioStudioBuffer);
                showToast(`Áudio [${file.name}] carregado com sucesso!`);
            } catch (err) {
                console.error("Audio decode error", err);
                showToast("Erro ao decodificar áudio.");
            }
        }

        function formatMs(ms) {
            const s = Math.floor(ms / 1000);
            const m = Math.floor(s / 60);
            const sec = s % 60;
            return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
        }

        function drawAudioStudioWaveform(buffer) {
            const canvas = document.getElementById('audioStudioWaveform');
            if (!canvas) return;
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            const rawData = buffer.getChannelData(0);
            const step = Math.ceil(rawData.length / canvas.width);
            const amp = canvas.height / 2;
            ctx.fillStyle = '#FF9F0A';
            for (let i = 0; i < canvas.width; i++) {
                let min = 1.0;
                let max = -1.0;
                for (let j = 0; j < step; j++) {
                    const datum = rawData[(i * step) + j];
                    if (datum < min) min = datum;
                    if (datum > max) max = datum;
                }
                ctx.fillRect(i, (1 + min) * amp, 1, Math.max(1, (max - min) * amp));
            }
        }

        async function exportAudioStudioCut() {
            if (!audioStudioBuffer) {
                showToast("Selecione um áudio primeiro!");
                return;
            }
            showToast("Renderizando corte de áudio...");
            const startMs = parseInt(document.getElementById('audioStudioStartMs').value) || 0;
            const endMs = parseInt(document.getElementById('audioStudioEndMs').value) || Math.round(audioStudioBuffer.duration * 1000);
            const vol = (parseInt(document.getElementById('audioStudioVolume').value) || 100) / 100;
            const rate = parseFloat(document.getElementById('audioStudioSpeed').value) || 1.0;

            const startSec = Math.max(0, startMs / 1000);
            const endSec = Math.min(audioStudioBuffer.duration, endMs / 1000);
            const cutDuration = Math.max(0.1, (endSec - startSec) / rate);

            const offlineCtx = new OfflineAudioContext(
                audioStudioBuffer.numberOfChannels,
                Math.ceil(cutDuration * audioStudioBuffer.sampleRate),
                audioStudioBuffer.sampleRate
            );

            const src = offlineCtx.createBufferSource();
            src.buffer = audioStudioBuffer;
            src.playbackRate.value = rate;

            const gain = offlineCtx.createGain();
            gain.gain.value = vol;

            src.connect(gain);
            gain.connect(offlineCtx.destination);
            src.start(0, startSec, endSec - startSec);

            const rendered = await offlineCtx.startRendering();
            const wavBlob = audioBufferToWav(rendered);
            const url = URL.createObjectURL(wavBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `audio_editado_${Date.now()}.wav`;
            a.click();
            showToast("✓ Áudio exportado com sucesso!");
        }

        function audioBufferToWav(buffer) {
            const numChannels = buffer.numberOfChannels;
            const sampleRate = buffer.sampleRate;
            const format = 1; // PCM
            const bitDepth = 16;
            const bytesPerSample = bitDepth / 8;
            const blockAlign = numChannels * bytesPerSample;

            const dataLength = buffer.length * blockAlign;
            const bufferLength = 44 + dataLength;
            const arrayBuffer = new ArrayBuffer(bufferLength);
            const view = new DataView(arrayBuffer);

            function writeString(offset, string) {
                for (let i = 0; i < string.length; i++) {
                    view.setUint8(offset + i, string.charCodeAt(i));
                }
            }

            writeString(0, 'RIFF');
            view.setUint32(4, 36 + dataLength, true);
            writeString(8, 'WAVE');
            writeString(12, 'fmt ');
            view.setUint32(16, 16, true);
            view.setUint16(20, format, true);
            view.setUint16(22, numChannels, true);
            view.setUint32(24, sampleRate, true);
            view.setUint32(28, sampleRate * blockAlign, true);
            view.setUint16(32, blockAlign, true);
            view.setUint16(34, bitDepth, true);
            writeString(36, 'data');
            view.setUint32(40, dataLength, true);

            let offset = 44;
            for (let i = 0; i < buffer.length; i++) {
                for (let ch = 0; ch < numChannels; ch++) {
                    let sample = buffer.getChannelData(ch)[i];
                    sample = Math.max(-1, Math.min(1, sample));
                    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
                    offset += 2;
                }
            }
            return new Blob([view], { type: 'audio/wav' });
        }

        // --- INICIALIZAÇÃO DA APLICAÇÃO (DESKTOP & WEB) ---
        window.addEventListener('DOMContentLoaded', () => {
            const hash = window.location.hash.replace('#', '');
            if (hash && document.getElementById(`tabContent_${hash}`)) {
                switchAppTab(hash);
            } else {
                switchAppTab('home');
            }
            if (typeof loadAndRenderLibrary === 'function') {
                loadAndRenderLibrary();
            }
        });
