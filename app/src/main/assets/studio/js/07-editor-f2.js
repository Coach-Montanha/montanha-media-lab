        // ==============================================================
        // F2 — Editor moderno (fix/editor-f2)
        // Envolve as funções dos módulos 01–06 sem reescrevê-los:
        //  1. Undo/redo com limite (50) + legendas no histórico + sem
        //     entradas fantasmas de ações que não mudaram nada.
        //  2. Atalhos documentados (? abre a ajuda) + '0' ajusta o zoom.
        //  3. Split no playhead: já existia (S); aqui só entra no histórico
        //     v2 e redesenha a waveform — sem duplicar a lógica.
        //  4. Waveform por clipe via Web Audio API (decodeAudioData) com
        //     cache; se o áudio não decodificar, NÃO desenha nada falso.
        //  5. Snap magnético: bordas dos clipes + playhead, 0,25 s, com
        //     botão liga/desliga; vale no arrastar da agulha e no clique
        //     para buscar (o trim já tinha snap só contra bordas).
        //  6. Zoom: '0' / botão ajusta à timeline (1.0x = cabe inteira);
        //     +/- já existiam.
        //  7. Preset Hormozi palavra por palavra (1 clique) a partir das
        //     palavras do Whisper (liveSubwords) ou dos segmentos.
        //  8. Presets de export por destino (ver engine.EXPORT_PRESETS).
        //  9. Progresso REAL de export/transcrição via /api/job-status:
        //     % só quando o ffmpeg reporta out_time_ms; transcrição mostra
        //     estágio + tempo, nunca % estimada.
        // ==============================================================

        const F2_HISTORY_LIMIT = 50;
        const F2_SNAP_TOL_S = 0.25;
        const F2_WAVE_BUCKETS = 96;
        let f2SnapEnabled = true;
        let f2HormoziWordMode = false;
        const f2WaveCache = new Map(); // chave -> picos [] | 'unavailable' | 'pending'
        let f2WaveDecoding = false;

        // --- 1. Histórico v2 (cap + legendas + sem no-op) ----------------
        function f2Snapshot() {
            return {
                clips: JSON.parse(JSON.stringify(clips)),
                selectedClipIndex,
                videoScale, videoPosX, videoPosY, videoRotation, videoFlipH,
                currentFilter, currentRatio,
                captionSegments: JSON.parse(JSON.stringify(captionSegments || [])),
                liveSubwords: JSON.parse(JSON.stringify(liveSubwords || []))
            };
        }

        saveHistory = function () {
            if (isRestoringHistory) return;
            const state = f2Snapshot();
            const last = undoStack[undoStack.length - 1];
            // Sem entrada fantasma: ação que não mudou nada (ex.: S fora
            // do clipe, que já chamou saveHistory antes de validar).
            if (last && JSON.stringify(last) === JSON.stringify(state)) return;
            undoStack.push(state);
            if (undoStack.length > F2_HISTORY_LIMIT) undoStack.shift();
            redoStack = [];
            updateUndoUI();
        };

        const f2OrigRestoreState = restoreState;
        restoreState = function (s) {
            f2OrigRestoreState(s);
            if (s.captionSegments) captionSegments = JSON.parse(JSON.stringify(s.captionSegments));
            if (s.liveSubwords) liveSubwords = JSON.parse(JSON.stringify(s.liveSubwords));
            if (typeof renderCaptionSegmentsList === 'function') renderCaptionSegmentsList();
            updateUndoUI();
        };

        const f2OrigUpdateUndoUI = updateUndoUI;
        updateUndoUI = function () {
            f2OrigUpdateUndoUI();
            const redoBadge = document.getElementById('redoCount');
            if (redoBadge) redoBadge.innerText = redoStack.length;
            const bU = document.getElementById('btnUndo');
            const bR = document.getElementById('btnRedo');
            if (bU) bU.style.opacity = undoStack.length ? '1' : '0.4';
            if (bR) bR.style.opacity = redoStack.length ? '1' : '0.4';
        };

        // --- 5. Snap magnético (bordas + playhead) -----------------------
        function f2SnapTargets(excludeIdx) {
            const targets = [];
            clips.forEach((c, i) => {
                if (i !== excludeIdx) { targets.push(c.start); targets.push(c.end); }
            });
            const vid = document.getElementById('studioVideo');
            if (vid && !isNaN(vid.currentTime)) targets.push(vid.currentTime);
            return targets;
        }

        function f2SnapTime(t, excludeIdx) {
            if (!f2SnapEnabled) return { time: t, snapped: false, target: null };
            let best = t, bestD = F2_SNAP_TOL_S, bestTarget = null;
            for (const cand of f2SnapTargets(excludeIdx)) {
                const d = Math.abs(cand - t);
                if (d < bestD) { bestD = d; best = cand; bestTarget = cand; }
            }
            return { time: best, snapped: bestTarget !== null, target: bestTarget };
        }

        function f2SnapGuidePx(t) {
            const trackArea = document.getElementById('timelineTracksArea');
            const offset = getTrackStartOffset();
            const availableWidth = Math.max(300, (trackArea.clientWidth - offset - 40) * timelineZoom);
            const total = currentVideoDuration || 1;
            return offset + (t / total) * availableWidth;
        }

        function f2ToggleSnap() {
            f2SnapEnabled = !f2SnapEnabled;
            const btn = document.getElementById('btnSnapToggle');
            if (btn) {
                btn.classList.toggle('f2-toggle-on', f2SnapEnabled);
                btn.setAttribute('aria-pressed', String(f2SnapEnabled));
            }
            showToast(f2SnapEnabled ? 'Snap magnético ativado (0,25s)' : 'Snap magnético desativado');
        }

        function f2SeekTimeFromX(clientX, rectLeft, scrollLeft) {
            const trackArea = document.getElementById('timelineTracksArea');
            const offset = getTrackStartOffset();
            const clickX = clientX - rectLeft + scrollLeft - offset;
            if (clickX < 0) return null;
            const availableWidth = Math.max(300, (trackArea.clientWidth - offset - 40) * timelineZoom);
            const pct = Math.min(1, Math.max(0, clickX / availableWidth));
            let t = pct * (currentVideoDuration || 1);
            const snap = f2SnapTime(t, -1);
            if (snap.snapped) {
                t = snap.time;
                showMagneticContactGuide(f2SnapGuidePx(t), `Encaixe Magnético (${t.toFixed(1)}s)`);
                setTimeout(hideMagneticContactGuide, 600);
            }
            return t;
        }

        seekByRulerClick = function (e) {
            const ruler = document.getElementById('timelineRuler');
            const trackArea = document.getElementById('timelineTracksArea');
            const t = f2SeekTimeFromX(e.clientX, ruler.getBoundingClientRect().left, ruler.scrollLeft);
            if (t === null) return;
            document.getElementById('studioVideo').currentTime = t;
            updatePlayheadPosition();
        };

        seekByTimelineClick = function (e) {
            const trackArea = document.getElementById('timelineTracksArea');
            const t = f2SeekTimeFromX(e.clientX, trackArea.getBoundingClientRect().left, trackArea.scrollLeft);
            if (t === null) return;
            document.getElementById('studioVideo').currentTime = t;
            updatePlayheadPosition();
        };

        startNeedleDrag = function (e) {
            e.stopPropagation();
            e.preventDefault();
            function onNeedleMove(me) {
                const curX = me.clientX || (me.touches && me.touches[0].clientX);
                const trackArea = document.getElementById('timelineTracksArea');
                const rect = trackArea.getBoundingClientRect();
                const offset = getTrackStartOffset();
                const offsetX = curX - rect.left + trackArea.scrollLeft - offset;
                const availableWidth = Math.max(300, (trackArea.clientWidth - offset - 40) * timelineZoom);
                const pct = Math.min(1, Math.max(0, offsetX / availableWidth));
                let seekTime = pct * (currentVideoDuration || 1);
                const snap = f2SnapTime(seekTime, -1);
                if (snap.snapped) {
                    seekTime = snap.time;
                    showMagneticContactGuide(f2SnapGuidePx(seekTime), `Encaixe Magnético (${seekTime.toFixed(1)}s)`);
                } else {
                    hideMagneticContactGuide();
                }
                document.getElementById('studioVideo').currentTime = seekTime;
                updatePlayheadPosition();
            }
            function onNeedleUp() {
                hideMagneticContactGuide();
                window.removeEventListener('mousemove', onNeedleMove);
                window.removeEventListener('mouseup', onNeedleUp);
                window.removeEventListener('touchmove', onNeedleMove);
                window.removeEventListener('touchend', onNeedleUp);
            }
            window.addEventListener('mousemove', onNeedleMove);
            window.addEventListener('mouseup', onNeedleUp);
            window.addEventListener('touchmove', onNeedleMove);
            window.addEventListener('touchend', onNeedleUp);
        };

        // --- 6. Zoom: ajustar à timeline ---------------------------------
        function f2ZoomFit() {
            // availableWidth = (largura útil) * zoom; zoom 1.0x = a timeline
            // inteira cabe na área sem rolagem horizontal.
            setTimelineZoom(1.0);
            showToast('Zoom ajustado à timeline (1.0x)');
        }

        // --- 4. Waveform por clipe ---------------------------------------
        function f2WaveKey(clip) {
            return (clip.url || currentVideoUrl || '') + '|' + clip.start.toFixed(2) + '-' + clip.end.toFixed(2);
        }

        function f2PeaksFromBuffer(buffer, startS, endS) {
            const data = buffer.getChannelData(0);
            const sr = buffer.sampleRate;
            const s0 = Math.max(0, Math.floor(startS * sr));
            const s1 = Math.min(data.length, Math.ceil(endS * sr));
            const peaks = [];
            if (s1 <= s0) return peaks;
            const step = Math.max(1, Math.floor((s1 - s0) / F2_WAVE_BUCKETS));
            for (let i = 0; i < F2_WAVE_BUCKETS; i++) {
                let min = 1.0, max = -1.0;
                const from = s0 + i * step;
                for (let j = 0; j < step && from + j < s1; j++) {
                    const v = data[from + j];
                    if (v < min) min = v;
                    if (v > max) max = v;
                }
                peaks.push(Math.max(0.02, max - min));
            }
            return peaks;
        }

        function f2DrawPeaks(canvas, peaks) {
            const w = canvas.clientWidth || canvas.width;
            const h = canvas.clientHeight || 20;
            if (canvas.width !== w) canvas.width = Math.max(1, w);
            if (canvas.height !== h) canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = 'rgba(212, 175, 55, 0.85)';
            const bw = canvas.width / peaks.length;
            peaks.forEach((p, i) => {
                const bh = Math.max(1, p * canvas.height);
                ctx.fillRect(i * bw, (canvas.height - bh) / 2, Math.max(1, bw - 1), bh);
            });
        }

        async function f2DecodeClipWaveform(clip) {
            const key = f2WaveKey(clip);
            const src = clip.url || currentVideoUrl;
            if (!src) { f2WaveCache.set(key, 'unavailable'); return; }
            if (f2WaveCache.get(key) === 'pending' || f2WaveDecoding) return;
            f2WaveCache.set(key, 'pending');
            f2WaveDecoding = true;
            try {
                const res = await fetch(src);
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const buf = await res.arrayBuffer();
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                const ctx = new AudioCtx();
                try {
                    const audioBuf = await ctx.decodeAudioData(buf);
                    f2WaveCache.set(key, f2PeaksFromBuffer(audioBuf, clip.start, clip.end));
                } finally {
                    if (ctx.close) ctx.close().catch(() => {});
                }
            } catch (err) {
                // Honesto: sem waveform fingida; o clipe segue sem onda.
                console.warn('F2 waveform indisponível:', clip.label || clip.id, err);
                f2WaveCache.set(key, 'unavailable');
            } finally {
                f2WaveDecoding = false;
                renderTimelineClips();
            }
        }

        function f2DrawClipWaveforms() {
            const track = document.getElementById('trackVideo');
            if (!track) return;
            const els = track.querySelectorAll('.timeline-clip');
            els.forEach((el, idx) => {
                const c = clips[idx];
                if (!c || c.isImage) return;
                let cv = el.querySelector('canvas.f2-waveform');
                if (!cv) {
                    cv = document.createElement('canvas');
                    cv.className = 'f2-waveform';
                    el.appendChild(cv);
                }
                const key = f2WaveKey(c);
                const cached = f2WaveCache.get(key);
                if (Array.isArray(cached)) {
                    cv.title = 'Waveform do áudio do clipe';
                    f2DrawPeaks(cv, cached);
                } else if (cached === 'unavailable') {
                    cv.title = 'Waveform indisponível (áudio não decodificável neste navegador)';
                    const ctx = cv.getContext('2d');
                    if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
                } else {
                    cv.title = 'Carregando waveform…';
                    f2DecodeClipWaveform(c);
                }
            });
        }

        const f2OrigRenderTimelineClips = renderTimelineClips;
        renderTimelineClips = function () {
            f2OrigRenderTimelineClips();
            f2DrawClipWaveforms();
        };

        // --- 7. Preset Hormozi palavra por palavra (1 clique) ------------
        function f2WordsForSegment(seg) {
            if (liveSubwords && liveSubwords.length > 0) {
                const words = liveSubwords.filter(w => w.end > seg.start && w.start < seg.end);
                if (words.length > 0) return words;
            }
            // Sem palavras do Whisper: distribui as palavras do segmento
            // uniformemente (timing ESTIMADO — o destaque ainda segue o
            // segmento, não o áudio; ver PENDENCIAS-F2.md).
            const parts = (seg.text || '').split(/\s+/).filter(Boolean);
            if (parts.length === 0) return [];
            const dur = Math.max(0.1, seg.end - seg.start);
            return parts.map((word, i) => ({
                word,
                start: seg.start + (i / parts.length) * dur,
                end: seg.start + ((i + 1) / parts.length) * dur,
                estimated: true
            }));
        }

        function f2RenderWordBox(box, words, time) {
            if (!box) return;
            box.innerHTML = '';
            words.forEach(w => {
                const span = document.createElement('span');
                span.textContent = (w.word || '').toUpperCase() + ' ';
                const active = time >= w.start && time <= w.end;
                span.style.color = active ? '#FFE600' : '#00FFFF';
                if (active) span.style.textShadow = '0 0 12px rgba(255,230,0,0.9)';
                box.appendChild(span);
            });
        }

        function f2ApplyHormoziPreset() {
            if ((!captionSegments || captionSegments.length === 0) &&
                (!liveSubwords || liveSubwords.length === 0)) {
                return showToast('Gere as legendas primeiro (Whisper) para usar o Hormozi palavra por palavra.', true);
            }
            applySubtitlePreset('hormozi_pop');
            const sel = document.getElementById('selCaptionPreset');
            if (sel) sel.value = 'hormozi_pop';
            if (subtitleFontSize < 28) setSubtitleFontSize(28);
            f2HormoziWordMode = true;
            const btn = document.getElementById('btnHormoziWord');
            if (btn) btn.classList.add('f2-toggle-on');
            showToast('Hormozi palavra por palavra ativo — palavra atual em amarelo.');
        }

        function f2DisableHormoziWordMode() {
            f2HormoziWordMode = false;
            const btn = document.getElementById('btnHormoziWord');
            if (btn) btn.classList.remove('f2-toggle-on');
        }

        const f2OrigUpdateLiveSubtitles = updateLiveSubtitles;
        updateLiveSubtitles = function (time) {
            if (!f2HormoziWordMode) return f2OrigUpdateLiveSubtitles(time);
            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');
            const deskWrap = document.getElementById('subtitleDraggableWrapper');
            const mobWrap = document.getElementById('mobileSubtitleDraggableWrapper');
            if (isMutedSubs) {
                if (deskBox) deskBox.innerHTML = '';
                if (mobBox) mobBox.innerHTML = '';
                return;
            }
            const activeSeg = (captionSegments || []).find(s => time >= s.start && time <= s.end);
            if (!activeSeg) {
                const vid = document.getElementById('studioVideo');
                if (vid && !vid.paused) {
                    if (deskBox) deskBox.innerHTML = '';
                    if (mobBox) mobBox.innerHTML = '';
                }
                return;
            }
            const words = f2WordsForSegment(activeSeg);
            f2RenderWordBox(deskBox, words, time);
            f2RenderWordBox(mobBox, words, time);
            if (deskWrap) deskWrap.style.opacity = '1';
            if (mobWrap) mobWrap.style.opacity = '1';
            if (typeof highlightActiveCaptionCard === 'function') highlightActiveCaptionCard(activeSeg.id);
        };

        // Se o usuário trocar o estilo manualmente, o modo palavra por
        // palavra sai (o estilo novo manda no texto inteiro).
        const f2OrigApplySubtitlePreset = applySubtitlePreset;
        applySubtitlePreset = function (styleKey) {
            if (styleKey !== 'hormozi_pop') f2DisableHormoziWordMode();
            return f2OrigApplySubtitlePreset(styleKey);
        };

        // --- 9. Progresso real: poll de /api/job-status ------------------
        function f2SetJobProgress(percent, msg) {
            // setJobStatus() tem contador de profundidade: chamar 1x por
            // job; nos polls seguintes só atualiza texto/preenchimento.
            const bar = document.getElementById('jobStatusBar');
            const txt = document.getElementById('jobStatusText');
            if (bar && bar.classList.contains('hidden')) setJobStatus(msg);
            else if (txt) txt.textContent = msg;
            const fill = document.querySelector('#jobStatusBar .job-status-fill');
            if (!fill) return;
            if (percent === null || percent === undefined) {
                fill.classList.remove('determinate');
                fill.style.width = '';
            } else {
                fill.classList.add('determinate');
                fill.style.width = Math.min(100, Math.max(0, percent)) + '%';
            }
        }

        async function f2PollJob(jobId, label) {
            const started = Date.now();
            while (Date.now() - started < 600000) {
                await new Promise(r => setTimeout(r, 700));
                let data;
                try {
                    const res = await fetch('/api/job-status?job_id=' + encodeURIComponent(jobId));
                    data = await res.json();
                } catch (err) {
                    f2SetJobProgress(null, label + ' (sem contato com o servidor…)');
                    continue;
                }
                const job = data.job;
                if (!job) throw new Error(data.message || 'Job não encontrado');
                if (job.status === 'done') {
                    f2SetJobProgress(100, label + ' concluído');
                    return job;
                }
                if (job.status === 'error') throw new Error(job.error || job.message || 'Falha no job');
                const stageMsg = job.message || job.stage || label;
                if (job.percent === null || job.percent === undefined) {
                    f2SetJobProgress(null, stageMsg + ' (' + job.elapsed_s + 's)');
                } else {
                    f2SetJobProgress(job.percent, stageMsg + ' ' + job.percent + '%');
                }
            }
            throw new Error('Tempo limite de 10 min aguardando o job');
        }

        // --- 8+9. Export com preset por destino + progresso real ---------
        const F2_EXPORT_PRESETS = {
            reels: { label: 'Reels 9:16', ratio: '9/16', detail: '1080×1920 · CRF 20 · 6.000 kbps' },
            tiktok: { label: 'TikTok 9:16', ratio: '9/16', detail: '1080×1920 · CRF 21 · 5.000 kbps' },
            youtube: { label: 'YouTube 16:9', ratio: '16/9', detail: '1920×1080 · CRF 18 · 8.000 kbps' },
            feed: { label: 'Feed 1:1', ratio: '1/1', detail: '1080×1080 · CRF 20 · 5.000 kbps' }
        };

        function f2SelectedExportPreset() {
            const sel = document.getElementById('selExportPreset');
            return sel ? sel.value : '';
        }

        function f2OnExportPresetChange() {
            const key = f2SelectedExportPreset();
            const detail = document.getElementById('exportPresetDetails');
            const preset = F2_EXPORT_PRESETS[key];
            if (preset) {
                setPlayerRatio(preset.ratio);
                if (detail) detail.innerText = preset.label + ' — ' + preset.detail;
            } else if (detail) {
                detail.innerText = 'Personalizado — usa a proporção atual do player (' + currentRatio + ').';
            }
        }

        startExportFinal = async function () {
            const btn = document.getElementById('btnConfirmExport');
            const presetKey = f2SelectedExportPreset();
            const resSel = document.getElementById('selExportRes');
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = 'Renderizando com FFmpeg...';
            }
            f2SetJobProgress(null, 'Iniciando export…');
            try {
                const res = await fetch('/api/export-final', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        video_path: currentVideoPath,
                        clips: clips,
                        ass_path: generatedAss,
                        filter_name: currentFilter !== 'none' ? currentFilter : '',
                        aspect_ratio: currentRatio,
                        resolution: resSel ? resSel.value : '1080p',
                        export_preset: presetKey || undefined,
                        mute_video_audio: isMutedVideoAudio,
                        extra_audio_path: isMutedAudio ? '' : extractedAudioPath,
                        async_job: true
                    })
                });
                const data = await res.json();
                if (data.status === 'accepted' && data.job_id) {
                    const job = await f2PollJob(data.job_id, 'Renderizando vídeo final com FFmpeg');
                    const result = job.result || {};
                    closeExportModal();
                    showToast('✓ Vídeo renderizado! Baixando arquivo MP4...');
                    if (typeof downloadAudioFileDirectly === 'function') {
                        downloadAudioFileDirectly(result.download_url, result.filename || 'montanha_video_final.mp4');
                    } else {
                        window.location.href = result.download_url;
                    }
                } else if (data.status === 'success') {
                    // Compat: servidor antigo sem jobs.
                    closeExportModal();
                    showToast('✓ Vídeo renderizado! Baixando arquivo MP4...');
                    if (typeof downloadAudioFileDirectly === 'function') {
                        downloadAudioFileDirectly(data.download_url, data.filename || 'montanha_video_final.mp4');
                    } else {
                        window.location.href = data.download_url;
                    }
                } else {
                    showToast(data.message || 'Erro na renderização', true);
                }
            } catch (err) {
                showToast(err.message || 'Erro durante a renderização do vídeo', true);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fa-solid fa-check text-xs mr-1"></i> Renderizar & Baixar MP4';
                }
                clearJobStatus();
                const fill = document.querySelector('#jobStatusBar .job-status-fill');
                if (fill) { fill.classList.remove('determinate'); fill.style.width = ''; }
            }
        };

        // --- 9. Transcrição com estágio honesto (sem % fingida) ----------
        triggerAutoCaptions = async function () {
            if (!currentVideoPath) return showToast('Carregue um vídeo primeiro na timeline!', true);
            const btnAction = document.getElementById('btnActionCaptions');
            const btnModal = document.getElementById('btnConfirmTranscribe');
            if (btnAction) {
                btnAction.disabled = true;
                btnAction.innerHTML = 'Transcrevendo com Whisper IA...';
            }
            if (btnModal) {
                btnModal.disabled = true;
                btnModal.innerHTML = 'Transcrevendo...';
            }
            f2SetJobProgress(null, 'Transcrevendo áudio com Whisper…');
            showToast('Transcrevendo áudio com Whisper Neural INT8 local...');
            try {
                const presetEl = document.getElementById('selCaptionPreset');
                const presetVal = presetEl ? presetEl.value : 'capcut_karaoke';
                const res = await fetch('/api/auto-captions', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        video_path: currentVideoPath,
                        style_preset: presetVal,
                        language: 'pt',
                        async_job: true
                    })
                });
                const data = await res.json();
                let result = null;
                if (data.status === 'accepted' && data.job_id) {
                    const job = await f2PollJob(data.job_id, 'Transcrevendo áudio com Whisper');
                    result = job.result || {};
                } else if (data.status === 'success') {
                    result = data; // compat: servidor antigo sem jobs
                } else {
                    showToast(data.message || 'Falha na transcrição', true);
                    return;
                }
                generatedAss = result.ass_path || '';
                generatedSrt = result.srt_path || '';
                liveSubwords = result.words || [];
                captionSegments = buildCaptionSegmentsFromWords(liveSubwords);
                renderCaptionSegmentsList();
                const subTrack = document.getElementById('trackSubs');
                if (subTrack) {
                    subTrack.innerHTML = `
                        <div class="flex items-center space-x-2 text-emerald-300 font-medium truncate">
                            <i class="fa-solid fa-circle-check text-emerald-400"></i>
                            <span>${result.total_words} palavras sincronizadas (${(result.language || 'PT').toUpperCase()})</span>
                        </div>
                    `;
                }
                showToast(`✓ Legendas geradas com sucesso (${result.total_words} palavras)!`);
                if (liveSubwords.length > 0) {
                    const sBox = document.getElementById('subtitleBox');
                    if (sBox) sBox.innerText = liveSubwords[0].word.toUpperCase();
                }
            } catch (err) {
                console.error('Erro na transcrição:', err);
                showToast(err.message || 'Erro de comunicação ao gerar legendas', true);
            } finally {
                if (btnAction) {
                    btnAction.disabled = false;
                    btnAction.innerHTML = '<i class="fa-solid fa-microphone text-xs"></i> Gerar Legendas Sincronizadas';
                }
                if (btnModal) {
                    btnModal.disabled = false;
                    btnModal.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles text-xs mr-1.5"></i><span>Transcrever mídia</span>';
                }
                clearJobStatus();
                const fill = document.querySelector('#jobStatusBar .job-status-fill');
                if (fill) { fill.classList.remove('determinate'); fill.style.width = ''; }
            }
        };

        // --- 2. Atalhos extras + ajuda ('?') ------------------------------
        function f2OpenShortcuts() {
            const m = document.getElementById('shortcutsModal');
            if (m) m.classList.remove('hidden');
        }
        function f2CloseShortcuts() {
            const m = document.getElementById('shortcutsModal');
            if (m) m.classList.add('hidden');
        }

        window.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
            if (e.key === '?') { e.preventDefault(); f2OpenShortcuts(); }
            else if (e.key === 'Escape') { f2CloseShortcuts(); }
            else if (e.key === '0' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); f2ZoomFit(); }
        });
