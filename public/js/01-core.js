        // State
        let currentMode = 'desktop';
        let currentVideoPath = '';
        let currentVideoUrl = '';
        let currentVideoDuration = 0;
        let generatedAss = '';
        let generatedSrt = '';
        let extractedAudioPath = '';
        let liveSubwords = [];
        let captionSegments = [];
        let lastActiveCardId = null;
        let currentFilter = 'none';
        let currentRatio = '9/16';
        let fitCoverMode = 'cover';
        let videoScale = 1.0;
        let videoPosX = 0;
        let videoPosY = 0;
        let videoRotation = 0;
        let videoFlipH = 1;
        let timelineZoom = 1.0;
        let isMutedSubs = false;
        let isMutedVideoAudio = false;
        let isMutedVideoDisplay = false;
        let isMutedAudio = false;
        let clips = [];
        let selectedClipIndex = 0;
        let undoStack = [];
        let redoStack = [];
        let isClipchampDrawerOpen = true;
        let activeClipchampTool = 'media';
        let isRightInspectorOpen = true;
        let ttsGeneratedAudioUrl = '';
        let ttsGeneratedAudioPath = '';
        let ttsLastVoice = 'pt-BR-FranciscaNeural';
        let ttsLastDuration = 0;
        let isRestoringHistory = false;


        // [ponteiro-puro:inicio]
        // Posição: uma única fonte de verdade — o currentTime do vídeo
        // dono do modo (studio no desktop, mobile no telefone). A agulha
        // só lê essa posição; seek do usuário manda e troca a seleção
        // para o clipe que contém o ponto, nunca é desfeito pela guarda.
        function clipIndexAtTime(clipsList, t) {
            if (!clipsList || clipsList.length === 0 || isNaN(t)) return -1;
            for (let i = 0; i < clipsList.length; i++) {
                const c = clipsList[i];
                const isLast = i === clipsList.length - 1;
                if (t >= c.start && (t < c.end || (isLast && t <= c.end))) return i;
            }
            return -1;
        }

        function resolvePlayback(clipsList, selectedIdx, cur, isPlaying, eventType) {
            if (!clipsList || clipsList.length === 0) {
                return { action: 'none', clipIdx: selectedIdx, time: cur };
            }
            if (eventType === 'ended') {
                if (selectedIdx + 1 < clipsList.length) {
                    return { action: 'next', clipIdx: selectedIdx + 1, time: clipsList[selectedIdx + 1].start };
                }
                return { action: 'reset', clipIdx: 0, time: clipsList[0].start };
            }
            const containing = clipIndexAtTime(clipsList, cur);
            if (containing !== -1) {
                // Dentro de um clipe: a seleção acompanha a posição, sem seek.
                return {
                    action: containing !== selectedIdx ? 'select' : 'none',
                    clipIdx: containing, time: cur
                };
            }
            if (!isPlaying) {
                // Pausado fora de clipe = seek/ajuste do usuário. Não desfaz.
                return { action: 'none', clipIdx: selectedIdx, time: cur };
            }
            // Tocando em vão entre clipes: pula para o próximo trecho.
            for (let i = 0; i < clipsList.length; i++) {
                if (clipsList[i].start > cur) {
                    return { action: 'seek', clipIdx: i, time: clipsList[i].start };
                }
            }
            // Tocando depois do fim do último clipe: para e volta ao início.
            return { action: 'reset', clipIdx: 0, time: clipsList[0].start };
        }
        // Clipe dividido: start = tempo na fonte. Clipe anexado de
        // outro arquivo: start = offset na timeline e sourceStart = 0.
        // Sem separar os dois, buscar c.start dentro do arquivo novo
        // joga para o fim dele e o clipe nunca toca.
        function clipSourceStart(c) {
            if (!c) return 0;
            return (typeof c.sourceStart === 'number') ? c.sourceStart : c.start;
        }
        function timelineToSource(clipsList, t) {
            const idx = clipIndexAtTime(clipsList, t);
            if (idx === -1) return { clipIdx: -1, sourceTime: t };
            const c = clipsList[idx];
            return { clipIdx: idx, sourceTime: clipSourceStart(c) + (t - c.start) };
        }
        function sourceToTimeline(clipsList, clipIdx, sourceTime) {
            const c = clipsList && clipsList[clipIdx];
            if (!c) return sourceTime;
            return c.start + (sourceTime - clipSourceStart(c));
        }
        // [ponteiro-puro:fim]

        // Save History (Undo / Redo)
        function saveHistory() {
            if (isRestoringHistory) return;
            const state = {
                clips: JSON.parse(JSON.stringify(clips)),
                selectedClipIndex,
                videoScale,
                videoPosX,
                videoPosY,
                videoRotation,
                videoFlipH,
                currentFilter,
                currentRatio
            };
            undoStack.push(state);
            redoStack = [];
            updateUndoUI();
        }

        function undoAction() {
            if (undoStack.length === 0) return showToast("Nada para desfazer");
            const currentState = {
                clips: JSON.parse(JSON.stringify(clips)),
                selectedClipIndex,
                videoScale,
                videoPosX,
                videoPosY,
                videoRotation,
                videoFlipH,
                currentFilter,
                currentRatio
            };
            redoStack.push(currentState);
            const prev = undoStack.pop();
            restoreState(prev);
            showToast("Ação desfeita");
        }

        function redoAction() {
            if (redoStack.length === 0) return showToast("Nada para refazer");
            const next = redoStack.pop();
            const currentState = {
                clips: JSON.parse(JSON.stringify(clips)),
                selectedClipIndex,
                videoScale,
                videoPosX,
                videoPosY,
                videoRotation,
                videoFlipH,
                currentFilter,
                currentRatio
            };
            undoStack.push(currentState);
            restoreState(next);
            showToast("Ação refeita");
        }

        function restoreState(s) {
            isRestoringHistory = true;
            try {
                clips = s.clips || [];
                selectedClipIndex = s.selectedClipIndex || 0;
                videoScale = s.videoScale || 1.0;
                videoPosX = s.videoPosX || 0;
                videoPosY = s.videoPosY || 0;
                videoRotation = s.videoRotation || 0;
                videoFlipH = s.videoFlipH || 1;
                currentFilter = s.currentFilter || 'none';
                currentRatio = s.currentRatio || '9/16';

                const sliderScale = document.getElementById('sliderScale');
                if (sliderScale) sliderScale.value = Math.round(videoScale * 100);
                const sliderPosX = document.getElementById('sliderPosX');
                if (sliderPosX) sliderPosX.value = videoPosX;
                const sliderPosY = document.getElementById('sliderPosY');
                if (sliderPosY) sliderPosY.value = videoPosY;

                updateVideoTransform();
                applyInstagramFilter(currentFilter, currentFilter);
                setPlayerRatio(currentRatio);
                renderTimelineClips();
            } finally {
                isRestoringHistory = false;
                updateUndoUI();
            }
        }

        function updateUndoUI() {
            const badge = document.getElementById('undoCount');
            if (badge) badge.innerText = undoStack.length;
        }

        // Initialize Responsive Mode on Load
        window.addEventListener('DOMContentLoaded', () => {
            // Detecção Técnica Estrita: App Mobile no Celular vs Versão Desktop no PC Browser
            const isMobileApp = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth <= 768;
            setUIMode(isMobileApp ? 'mobile' : 'desktop');
            const initialTab = window.location.hash ? window.location.hash.substring(1) : (window.defaultStudioTab || 'home');
            switchAppTab(initialTab);
            initCanvasDirectDrag();
            setupVideoEventListeners();
            setupKeyboardShortcuts();
            setupGlobalDragAndDrop();
            setupPanelResizers();
            updateTimelineRuler();
            refreshMediaLibrary();

            // Synchronize Horizontal Scrolling Between Timeline Tracks and Time Ruler
            const tracksArea = document.getElementById('timelineTracksArea');
            const ruler = document.getElementById('timelineRuler');
            if (tracksArea && ruler) {
                tracksArea.addEventListener('scroll', () => {
                    ruler.scrollLeft = tracksArea.scrollLeft;
                });
            }

            setInterval(updateClock, 1000);
            updateClock();
        });

        function updateClock() {
            const d = new Date();
            const h = String(d.getHours()).padStart(2, '0');
            const m = String(d.getMinutes()).padStart(2, '0');
            const el = document.getElementById('mobileClock');
            if (el) el.innerText = `${h}:${m}`;
        }

        // Keyboard Shortcuts
        function setupKeyboardShortcuts() {
            window.addEventListener('keydown', (e) => {
                if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
                
                if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) {
                    e.preventDefault();
                    duplicateSelectedClip();
                } else if (e.key === 'f' || e.key === 'F') {
                    e.preventDefault();
                    freezeSelectedClipFrame();
                } else if (e.key === 'Escape') {
                    closeClipContextMenu();
                } else if (e.key === ' ' || e.code === 'Space') {
                    e.preventDefault();
                    togglePlayPause();
                } else if (e.key === 's' || e.key === 'S') {
                    e.preventDefault();
                    splitSelectedClip();
                } else if (e.key === 'q' || e.key === 'Q') {
                    e.preventDefault();
                    trimClipStartToPlayhead();
                } else if (e.key === 'w' || e.key === 'W') {
                    e.preventDefault();
                    trimClipEndToPlayhead();
                } else if (e.key === 'Delete' || e.key === 'Backspace') {
                    deleteSelectedClip();
                } else if ((e.ctrlKey || e.metaKey) && (e.key === 'x' || e.key === 'X')) {
                    e.preventDefault();
                    cutSelectedClip();
                } else if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
                    e.preventDefault();
                    copySelectedClip();
                } else if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
                    e.preventDefault();
                    pasteClipAtPlayhead();
                } else if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
                    e.preventDefault();
                    if (e.shiftKey) redoAction(); else undoAction();
                } else if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
                    e.preventDefault();
                    redoAction();
                } else if (e.key === 'j' || e.key === 'J') {
                    stepFrame(-10);
                } else if (e.key === 'k' || e.key === 'K') {
                    togglePlayPause();
                } else if (e.key === 'l' || e.key === 'L') {
                    stepFrame(10);
                } else if (e.key === '+' || e.key === '=') {
                    adjustTimelineZoom(0.25);
                } else if (e.key === '-' || e.key === '_') {
                    adjustTimelineZoom(-0.25);
                }
            });
        }

        // Direct Video Canvas Drag & Mouse-Wheel Zoom
        function initCanvasDirectDrag() {
            // Clique no reprodutor de vídeo para alternar Play/Pause (estilo Clipchamp/YouTube)
            const pFrame = document.getElementById('playerFrame');
            if (pFrame) {
                pFrame.addEventListener('click', (e) => {
                    // Evitar clique se interagiu com legendas ou controles flutuantes
                    if (e.target.closest('#subtitleDraggableWrapper') || e.target.closest('#playerViewportControls') || e.target.closest('button')) return;
                    togglePlayPause();
                });
            }

            const frame = document.getElementById('playerFrame');
            let isDragging = false;
            let startX = 0, startY = 0;
            let initialPosX = 0, initialPosY = 0;

            function onPointerDown(e) {
                if (!currentVideoPath) return;
                isDragging = true;
                const pt = e.touches ? e.touches[0] : e;
                startX = pt.clientX;
                startY = pt.clientY;
                initialPosX = videoPosX;
                initialPosY = videoPosY;
                document.getElementById('canvasBoundingBox').style.opacity = '1';
                saveHistory();
            }

            function onPointerMove(e) {
                if (!isDragging) return;
                const pt = e.touches ? e.touches[0] : e;
                const dx = pt.clientX - startX;
                const dy = pt.clientY - startY;
                videoPosX = Math.round(initialPosX + dx);
                videoPosY = Math.round(initialPosY + dy);
                document.getElementById('sliderPosX').value = videoPosX;
                document.getElementById('sliderPosY').value = videoPosY;
                updateVideoTransform();
            }

            function onPointerUp() {
                if (isDragging) {
                    isDragging = false;
                    document.getElementById('canvasBoundingBox').style.opacity = '0';
                }
            }

            frame.addEventListener('mousedown', onPointerDown);
            window.addEventListener('mousemove', onPointerMove);
            window.addEventListener('mouseup', onPointerUp);

            frame.addEventListener('touchstart', onPointerDown, { passive: true });
            window.addEventListener('touchmove', onPointerMove, { passive: true });
            window.addEventListener('touchend', onPointerUp);

            frame.addEventListener('wheel', (e) => {
                e.preventDefault();
                const delta = e.deltaY * -0.0015;
                videoScale = Math.min(3.0, Math.max(0.5, videoScale + delta));
                document.getElementById('sliderScale').value = Math.round(videoScale * 100);
                updateVideoTransform();
            }, { passive: false });
        }

        // Video Transform Update
        function updateVideoTransform() {
            videoScale = parseInt(document.getElementById('sliderScale').value) / 100;
            videoPosX = parseInt(document.getElementById('sliderPosX').value);
            videoPosY = parseInt(document.getElementById('sliderPosY').value);

            document.getElementById('valScale').innerText = Math.round(videoScale * 100) + '%';
            document.getElementById('valPosX').innerText = videoPosX + 'px';
            document.getElementById('valPosY').innerText = videoPosY + 'px';
            document.getElementById('canvasZoomReadout').innerText = Math.round(videoScale * 100) + '%';

            const transformStr = `translate(${videoPosX}px, ${videoPosY}px) scale(${videoScale * videoFlipH}, ${videoScale}) rotate(${videoRotation}deg)`;
            document.getElementById('studioVideo').style.transform = transformStr;
            document.getElementById('mobileVideo').style.transform = transformStr;
        }

        function rotateVideo(deg) {
            saveHistory();
            videoRotation = (videoRotation + deg) % 360;
            updateVideoTransform();
            showToast(`Rotação: ${videoRotation}°`);
        }

        function flipVideoHorizontal() {
            saveHistory();
            videoFlipH = videoFlipH === 1 ? -1 : 1;
            updateVideoTransform();
            showToast(videoFlipH === -1 ? "Espelhado horizontalmente" : "Orientação normal");
        }

        function resetVideoTransform() {
            saveHistory();
            document.getElementById('sliderScale').value = 100;
            document.getElementById('sliderPosX').value = 0;
            document.getElementById('sliderPosY').value = 0;
            videoScale = 1.0;
            videoPosX = 0;
            videoPosY = 0;
            videoRotation = 0;
            videoFlipH = 1;
            updateVideoTransform();
            showToast("Enquadramento centralizado.");
        }

        function toggleFitCover() {
            fitCoverMode = fitCoverMode === 'cover' ? 'contain' : 'cover';
            document.getElementById('studioVideo').className = `w-full h-full object-${fitCoverMode} transition-transform`;
            document.getElementById('mobileVideo').className = `w-full h-full object-${fitCoverMode} transition-transform`;
            document.getElementById('btnFitCover').innerText = fitCoverMode === 'cover' ? 'Preencher' : 'Enquadrar';
            showToast(fitCoverMode === 'cover' ? "Modo Preenchimento Ativo" : "Modo Enquadramento Ativo");
        }

        // Proporções
        function setPlayerRatio(ratio) {
            saveHistory();
            currentRatio = ratio;
            const frame = document.getElementById('playerFrame');
            ['9_16', '16_9', '1_1', '4_5', '3_4', '235_1'].forEach(r => {
                const el = document.getElementById('ratio_' + r);
                if (el) el.classList.remove('active');
            });

            const ratioMap = {
                '9/16': { id: 'ratio_9_16', style: '9/16' },
                '16/9': { id: 'ratio_16_9', style: '16/9' },
                '1/1': { id: 'ratio_1_1', style: '1/1' },
                '4/5': { id: 'ratio_4_5', style: '4/5' },
                '4/3': { id: 'ratio_4_3', style: '4/3' },
                '2/3': { id: 'ratio_2_3', style: '2/3' },
                '3/4': { id: 'ratio_3_4', style: '3/4' },
                '2.35/1': { id: 'ratio_235_1', style: '2.35/1' }
            };

            const cfg = ratioMap[ratio] || ratioMap['9/16'];
            if (frame) {
                frame.style.aspectRatio = cfg.style;
                const parts = cfg.style.split('/').map(Number);
                if (parts.length === 2 && parts[1]) frame.style.setProperty('--player-ar', String(parts[0] / parts[1]));
            }
            const mobFrame = document.getElementById('mobilePlayerFrame');
            if (mobFrame) mobFrame.style.aspectRatio = cfg.style;
            const activeBtn = document.getElementById(cfg.id);
            if (activeBtn) activeBtn.classList.add('active');

            document.getElementById('exportRatioLabel').innerText = ratio;
            showToast(`Proporção ajustada para ${ratio}`);
        }

        // Instagram Filters
        function applyInstagramFilter(filterKey, label) {
            saveHistory();
            currentFilter = filterKey;
            document.getElementById('activeFilterLabel').innerText = label;
            document.getElementById('exportFilterLabel').innerText = label;

            ['none', 'clarendon', 'gingham', 'juno', 'lark', 'valencia', 'noir', 'vintage', 'teal_orange', 'hdr'].forEach(k => {
                const b = document.getElementById('filterBtn_' + k);
                if (b) {
                    if (k === filterKey) {
                        b.style.borderColor = 'var(--accent)';
                    } else {
                        b.style.borderColor = 'var(--border)';
                    }
                }
            });

            let cssFilter = 'none';
            if (filterKey === 'clarendon') cssFilter = 'contrast(1.2) brightness(1.05) saturate(1.25)';
            else if (filterKey === 'gingham') cssFilter = 'contrast(0.95) brightness(1.08) saturate(0.85) sepia(0.1)';
            else if (filterKey === 'juno') cssFilter = 'contrast(1.15) brightness(1.02) saturate(1.3) hue-rotate(-5deg)';
            else if (filterKey === 'lark') cssFilter = 'contrast(1.1) brightness(1.08) saturate(1.15)';
            else if (filterKey === 'valencia') cssFilter = 'contrast(1.05) brightness(1.04) sepia(0.2) saturate(1.1)';
            else if (filterKey === 'noir') cssFilter = 'grayscale(1) contrast(1.35) brightness(0.95)';
            else if (filterKey === 'vintage') cssFilter = 'sepia(0.35) contrast(1.1) saturate(1.2)';
            else if (filterKey === 'teal_orange') cssFilter = 'contrast(1.15) saturate(1.2) hue-rotate(-15deg)';
            else if (filterKey === 'hdr') cssFilter = 'contrast(1.25) brightness(1.05) saturate(1.35)';

            document.getElementById('studioVideo').style.filter = cssFilter;
            document.getElementById('mobileVideo').style.filter = cssFilter;
            showToast(`Filtro [${label}] aplicado!`);
        }

        // Timeline Zoom
        function setTimelineZoom(val) {
            timelineZoom = parseFloat(val);
            const sz = document.getElementById('sliderZoom'); if (sz) sz.value = val;
            document.getElementById('zoomLabel').innerText = timelineZoom.toFixed(1) + 'x';
            renderTimelineClips();
            updateTimelineRuler();
            updatePlayheadPosition();
        }

        function adjustTimelineZoom(delta) {
            const newVal = Math.min(3.0, Math.max(0.5, timelineZoom + delta));
            setTimelineZoom(newVal);
        }

        // Video Event Listeners
        function setupVideoEventListeners() {
            const vid = document.getElementById('studioVideo');
            const mobVid = document.getElementById('mobileVideo');

            if (mobVid) {
                mobVid.ontimeupdate = () => {
                    // Desktop: quem manda no relógio é o studioVideo. O
                    // espelho mobile não escreve timecode nem busca no
                    // studio — dois donos disputando era parte da falha.
                    if (currentMode !== 'mobile') return;
                    const cur = sourceToTimeline(clips, selectedClipIndex, mobVid.currentTime);
                    updateTimecodeDisplay(cur);
                    updateMobilePlayheadPosition(cur);
                    updateLiveSubtitles(cur);
                    if (vid && Math.abs(vid.currentTime - cur) > 0.3) {
                        vid.currentTime = cur;
                    }
                    handleClipPlayback(mobVid, cur, 'timeupdate');
                };
                mobVid.onended = () => {
                    if (currentMode === 'mobile') handleClipPlayback(mobVid, mobVid.currentTime, 'ended');
                };
                mobVid.onseeked = () => {
                    if (currentMode !== 'mobile') return;
                    updateTimecodeDisplay(mobVid.currentTime);
                    updateMobilePlayheadPosition(mobVid.currentTime);
                };
                mobVid.onplay = () => {
                    const btn = document.getElementById('btnPlayPause');
                    if (btn) btn.innerHTML = '<i class="fa-solid fa-pause text-xs"></i>';
                    const inshotBtn = document.getElementById('inshotPlayBtn');
                    if (inshotBtn) inshotBtn.innerHTML = '<i class="fa-solid fa-pause text-base"></i>';
                };
                mobVid.onpause = () => {
                    const btn = document.getElementById('btnPlayPause');
                    if (btn) btn.innerHTML = '<i class="fa-solid fa-play text-xs ml-0.5"></i>';
                    const inshotBtn = document.getElementById('inshotPlayBtn');
                    if (inshotBtn) inshotBtn.innerHTML = '<i class="fa-solid fa-play text-base ml-0.5"></i>';
                };
                mobVid.onloadedmetadata = () => {
                    if (mobVid.duration && !isNaN(mobVid.duration) && mobVid.duration > 0) {
                        currentVideoDuration = mobVid.duration;
                        const durLbl = document.getElementById('mobileTimeDur');
                        if (durLbl) durLbl.innerText = formatTime(mobVid.duration);
                        updateMobilePlayheadPosition(0);
                    }
                };
            }

            vid.ontimeupdate = () => {
                if (currentMode === 'mobile') return; // dono do relógio é o mobile
                const cur = sourceToTimeline(clips, selectedClipIndex, vid.currentTime);
                updateTimecodeDisplay(cur);
                updatePlayheadPosition();
                updateLiveSubtitles(cur);
                if (mobVid && mobVid.src && Math.abs(mobVid.currentTime - vid.currentTime) > 0.3) {
                    mobVid.currentTime = vid.currentTime;
                }
                handleClipPlayback(vid, cur, 'timeupdate');
            };

            // Fim do arquivo sem timeupdate final: sem isto a agulha
            // ficava parada no fim e não voltava (print do Coach).
            vid.onended = () => {
                if (currentMode !== 'mobile') handleClipPlayback(vid, vid.currentTime, 'ended');
            };
            vid.onseeked = () => {
                updateTimecodeDisplay(vid.currentTime);
                updatePlayheadPosition();
            };

            vid.onloadedmetadata = () => {
                if (vid.duration && !isNaN(vid.duration) && vid.duration > 0) {
                    currentVideoDuration = vid.duration;
                    const durLbl = document.getElementById('totalDurLabel');
                if (durLbl) durLbl.innerText = formatTime(vid.duration);
                const tcLbl = document.getElementById('timelineTimecode');
                if (tcLbl) tcLbl.innerText = `00:00:00 / ${formatTime(vid.duration)}`;
                    const mD = Math.floor(vid.duration / 60);
                    const sD = Math.floor(vid.duration % 60);
                    const msD = Math.floor((vid.duration % 1) * 10);
                    const durText = `${mD}:${String(sD).padStart(2, '0')}.${msD}`;
                    const durEl = document.getElementById('mobileTimeDur');
                    if (durEl) durEl.innerText = durText;
                    
                    if (clips.length === 0 || (clips.length === 1 && (clips[0].end === 15 || clips[0].end === 10))) {
                        clips = [{
                            id: 'clip_main_' + Date.now(),
                            start: 0,
                            end: vid.duration,
                            label: document.getElementById('currentVideoTitle').innerText || 'Vídeo Principal'
                        }];
                        selectedClipIndex = 0;
                    }
                    renderTimelineClips();
                    updateTimelineRuler();
                    updatePlayheadPosition();
                }
                document.getElementById('emptyHero').style.display = 'none';
            };

            vid.onplay = () => {
                document.getElementById('btnPlayPause').innerHTML = '<i class="fa-solid fa-pause text-xs"></i>';
                document.getElementById('mobilePlayOverlay').style.display = 'none';
            };

            vid.onpause = () => {
                document.getElementById('btnPlayPause').innerHTML = '<i class="fa-solid fa-play text-xs ml-0.5"></i>';
                document.getElementById('mobilePlayOverlay').style.display = 'flex';
            };
        }

        // Dynamic Track Zero Alignment (Pixel-Perfect zero at the start of track rects)
        function getTrackStartOffset() {
            const trackArea = document.getElementById('timelineTracksArea');
            const target = document.getElementById('trackVideo') || document.getElementById('trackSubs') || document.getElementById('trackImage');
            if (trackArea && target) {
                const areaRect = trackArea.getBoundingClientRect();
                const targetRect = target.getBoundingClientRect();
                const offset = (targetRect.left - areaRect.left) + trackArea.scrollLeft;
                if (offset > 0) return Math.round(offset);
            }
            return 168; // Fallback: px-3 (12px) + rótulo da trilha (148px) + space-x-2 (8px)
        }

        // Timeline Layout Offset Constant
        const TRACK_START_OFFSET = 168;

        // Timeline Clipboard System (Cortar [Ctrl+X], Copiar [Ctrl+C], Colar [Ctrl+V])
        let timelineClipboard = null;

        function cutSelectedClip() {
            if (clips.length === 0) return showToast("Nenhum clipe para cortar!", true);
            saveHistory();
            const target = clips[selectedClipIndex];
            if (!target) return;
            timelineClipboard = { type: 'video', data: { ...target } };
            
            if (clips.length === 1) {
                const vid = document.getElementById('studioVideo');
                const curTime = vid ? vid.currentTime : 0;
                if (curTime > target.start && curTime < target.end) {
                    splitSelectedClip();
                    showToast("Clipe dividido e copiado para a área de transferência!");
                    return;
                }
                return showToast("Clipe copiado! (Mantenha ao menos 1 clipe na trilha)", false);
            }
            
            clips.splice(selectedClipIndex, 1);
            if (selectedClipIndex >= clips.length) selectedClipIndex = clips.length - 1;
            renderTimelineClips();
            showToast("Clipe recortado [Ctrl+X]!");
        }

        function copySelectedClip() {
            if (clips.length === 0) return showToast("Nenhum clipe para copiar!", true);
            const target = clips[selectedClipIndex];
            if (!target) return;
            timelineClipboard = { type: 'video', data: { ...target } };
            showToast("Clipe copiado [Ctrl+C]!");
        }

        function pasteClipAtPlayhead() {
            if (!timelineClipboard) return showToast("Área de transferência vazia! Copie ou recorte um clipe primeiro.", true);
            const vid = document.getElementById('studioVideo');
            const playheadTime = vid ? vid.currentTime : 0;
            saveHistory();

            if (timelineClipboard.type === 'video') {
                const source = timelineClipboard.data;
                const dur = Math.max(1, (source.end - source.start) || 3);
                const newClip = {
                    id: 'clip_paste_' + Date.now(),
                    sourceStart: clipSourceStart(source),
                    url: source.url,
                    start: playheadTime,
                    end: playheadTime + dur,
                    label: (source.label || 'Clipe') + ' (Cópia)'
                };
                clips.push(newClip);
                clips.sort((a, b) => a.start - b.start);
                selectedClipIndex = clips.findIndex(c => c.id === newClip.id);
                renderTimelineClips();
                showToast(`Clipe colado na agulha (${formatTime(playheadTime)})!`);
            }
        }

        // Subtitle Direct On-Screen Drag-to-Resize (Corner Handles)
        function startSubtitleResize(e, corner) {
            e.stopPropagation();
            e.preventDefault();
            const isMob = currentMode === 'mobile';
            const wrapper = isMob ? document.getElementById('mobileSubtitleDraggableWrapper') : document.getElementById('subtitleDraggableWrapper');
            if (!wrapper) return;
            
            wrapper.classList.add('is-resizing');
            const rect = wrapper.getBoundingClientRect();
            const centerX = rect.left + rect.width / 2;
            const centerY = rect.top + rect.height / 2;
            const initialDist = Math.hypot(e.clientX - centerX, e.clientY - centerY) || 1;
            const initialSize = subtitleFontSize || 20;

            function onPointerMove(me) {
                const curX = me.clientX || (me.touches && me.touches[0].clientX);
                const curY = me.clientY || (me.touches && me.touches[0].clientY);
                if (curX === undefined || curY === undefined) return;
                const dist = Math.hypot(curX - centerX, curY - centerY);
                const scale = dist / initialDist;
                let newSize = Math.round(initialSize * scale);
                newSize = Math.max(12, Math.min(72, newSize));
                setSubtitleFontSize(newSize);
                const slider = document.getElementById('sliderSubtitleSize');
                if (slider) slider.value = newSize;
                const mobSlider = document.getElementById('mobileSliderSubtitleSize');
                if (mobSlider) mobSlider.value = newSize;
            }

            function onPointerUp() {
                wrapper.classList.remove('is-resizing');
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('touchmove', onPointerMove);
                window.removeEventListener('touchend', onPointerUp);
            }

            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', onPointerUp);
            window.addEventListener('touchmove', onPointerMove, { passive: false });
            window.addEventListener('touchend', onPointerUp);
        }

        function setSubtitleFontFamily(fontFamily) {
            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');
            [deskBox, mobBox].forEach(b => {
                if (b) b.style.fontFamily = fontFamily;
            });
            showToast(`Fonte: ${fontFamily.split(',')[0].replace(/['"]/g, '')}`);
        }

        function setSubtitleColor(colorHex) {
            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');
            [deskBox, mobBox].forEach(b => {
                if (b) b.style.color = colorHex;
            });
            const picker = document.getElementById('pickerSubtitleColor');
            if (picker) picker.value = colorHex;
            showToast(`Cor da legenda: ${colorHex}`);
        }

        function setSubtitleLetterSpacing(spacing) {
            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');
            [deskBox, mobBox].forEach(b => {
                if (b) b.style.letterSpacing = spacing;
            });
            showToast(`Espaço letras: ${spacing}`);
        }

        function setSubtitleLineHeight(lh) {
            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');
            [deskBox, mobBox].forEach(b => {
                if (b) b.style.lineHeight = lh;
            });
            showToast(`Altura linha: ${lh}`);
        }

        function setSubtitleStroke(strokeType) {
            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');
            [deskBox, mobBox].forEach(b => {
                if (!b) return;
                if (strokeType === 'capcut_bold_stroke') {
                    b.style.textShadow = '-2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, 0 2px 8px rgba(0,0,0,0.9)';
                } else if (strokeType === 'clean_shadow') {
                    b.style.textShadow = '0 2px 6px rgba(0,0,0,0.9)';
                } else if (strokeType === 'neon_glow') {
                    b.style.textShadow = '0 0 10px currentColor, 0 0 20px currentColor';
                } else {
                    b.style.textShadow = 'none';
                }
            });
            showToast(`Contorno: ${strokeType}`);
        }

        function setSubtitleAnimation(animClass) {
            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');
            [deskBox, mobBox].forEach(b => {
                if (!b) return;
                b.classList.remove('anim-capcut-pop', 'anim-capcut-fade', 'anim-capcut-slide');
                if (animClass && animClass !== 'none') {
                    b.classList.add(animClass);
                }
            });
            showToast(`Animação: ${animClass}`);
        }

        // High-Visibility Playhead Drag & Seek with Auto-Scroll (Compensation)
        function updateMobilePlayheadPosition(curTime) {
            const needle = document.getElementById('mobilePlayheadNeedle');
            const strip = document.getElementById('mobileTimelineStrip');
            if (!needle || !strip) return;
            const total = currentVideoDuration || 1;
            const pct = Math.min(1, Math.max(0, curTime / total));
            const stripRect = strip.getBoundingClientRect();
            // Map percentage across strip width (16px padding on edges)
            const padding = 16;
            const width = Math.max(100, stripRect.width - (padding * 2));
            const leftPos = padding + (pct * width);
            needle.style.left = `${leftPos}px`;
        }

        function updatePlayheadPosition() {
            const vid = document.getElementById('studioVideo');
            const needle = document.getElementById('playheadContainer');
            const trackArea = document.getElementById('timelineTracksArea');
            const ruler = document.getElementById('timelineRuler');
            if (!vid || !needle || !trackArea) return;

            const total = currentVideoDuration || 1;
            const timelineTime = sourceToTimeline(clips, selectedClipIndex, vid.currentTime);
            const pct = Math.min(1, Math.max(0, timelineTime / total));
            const offset = getTrackStartOffset();
            const availableWidth = Math.max(300, (trackArea.clientWidth - offset - 40) * timelineZoom);
            const leftPos = offset + (pct * availableWidth);

            needle.style.left = `${leftPos}px`;
            const badge = document.getElementById('needleTimecode');
            if (badge) {
                const t = timelineTime;
                const m = Math.floor(t / 60);
                const s = (t % 60).toFixed(2);
                badge.innerText = `${String(m).padStart(2, '0')}:${s.padStart(5, '0')}`;
            }

            // Timeline Auto-Scroll Follow (Compensação automática da agulha para nunca se perder da tela)
            if (!vid.paused) {
                if (leftPos > (trackArea.scrollLeft + trackArea.clientWidth - 80)) {
                    trackArea.scrollLeft = leftPos - offset - 20;
                    if (ruler) ruler.scrollLeft = trackArea.scrollLeft;
                } else if (leftPos < trackArea.scrollLeft + offset) {
                    trackArea.scrollLeft = Math.max(0, leftPos - offset);
                    if (ruler) ruler.scrollLeft = trackArea.scrollLeft;
                }
            }
        }

        // Guarda de clipes: só age tocando (transição/fim) ou no ended.
        // Seek pausado do usuário nunca é desfeito.
        function handleClipPlayback(vidEl, cur, eventType) {
            if (!clips || clips.length === 0) return;
            const wasPlaying = !vidEl.paused || eventType === 'ended';
            const r = resolvePlayback(clips, selectedClipIndex, cur, !vidEl.paused, eventType);
            if (r.action === 'none') return;
            if (r.action === 'select') {
                const prev = clips[selectedClipIndex];
                const next = clips[r.clipIdx];
                selectedClipIndex = r.clipIdx;
                if (next && next.url && prev && next.url !== prev.url) {
                    // Clipe de outro arquivo: carrega e entra no início dele.
                    selectClip(r.clipIdx);
                    if (wasPlaying && eventType !== 'ended') {
                        vidEl.play().catch(() => {});
                    }
                } else {
                    renderTimelineClips();
                }
                return;
            }
            if (r.action === 'seek') {
                selectedClipIndex = r.clipIdx;
                vidEl.currentTime = r.time;
                renderTimelineClips();
                updatePlayheadPosition();
                return;
            }
            if (r.action === 'next') {
                selectClip(r.clipIdx);
                const owner = currentMode === 'mobile'
                    ? document.getElementById('mobileVideo')
                    : document.getElementById('studioVideo');
                if (owner && !(clips[r.clipIdx] && clips[r.clipIdx].isImage)) {
                    owner.play().catch(() => {});
                }
                updatePlayheadPosition();
                return;
            }
            if (r.action === 'reset') {
                // Fim de todos os clipes: para e volta ao início, com a
                // agulha e o timecode no lugar certo na hora.
                const desk = document.getElementById('studioVideo');
                const mob = document.getElementById('mobileVideo');
                if (desk) desk.pause();
                if (mob) mob.pause();
                selectClip(0);
                if (desk) desk.currentTime = r.time;
                if (mob && mob.src) mob.currentTime = r.time;
                updateTimecodeDisplay(r.time);
                updatePlayheadPosition();
                const btn = document.getElementById('btnPlayPause');
                if (btn) btn.innerHTML = '<i class="fa-solid fa-play text-xs ml-0.5"></i>';
                try { isMobilePlaying = false; } catch (e) {}
                const inshotBtn = document.getElementById('inshotPlayBtn');
                if (inshotBtn) inshotBtn.innerHTML = '<i class="fa-solid fa-play text-base ml-0.5"></i>';
            }
        }

        // Seek único: vídeo, agulha, timecode e seleção vão juntos.
        function seekToTimelineTime(t) {
            const total = currentVideoDuration || 0;
            const clamped = Math.max(0, total > 0 ? Math.min(total, t) : t);
            const conv = timelineToSource(clips, clamped);
            const idx = conv.clipIdx;
            if (idx !== -1 && idx !== selectedClipIndex) {
                selectedClipIndex = idx;
                renderTimelineClips();
            }
            const target = idx !== -1 ? clips[idx] : null;
            const desk = document.getElementById('studioVideo');
            const mob = document.getElementById('mobileVideo');
            [desk, mob].forEach(el => {
                if (!el) return;
                if (target && target.url && !target.isImage &&
                    el.src !== target.url && !el.src.endsWith(target.url)) {
                    el.src = target.url;
                    el.load();
                }
                if (el.src) el.currentTime = conv.sourceTime;
            });
            updateTimecodeDisplay(clamped);
            updatePlayheadPosition();
            if (currentMode === 'mobile') updateMobilePlayheadPosition(clamped);
            updateSelectedBadge();
            return clamped;
        }

        function seekByRulerClick(e) {
            const ruler = document.getElementById('timelineRuler');
            const trackArea = document.getElementById('timelineTracksArea');
            const rect = ruler.getBoundingClientRect();
            const offset = getTrackStartOffset();
            const clickX = e.clientX - rect.left + ruler.scrollLeft - offset;
            if (clickX < 0) return;

            const availableWidth = Math.max(300, (trackArea.clientWidth - offset - 40) * timelineZoom);
            const pct = Math.min(1, Math.max(0, clickX / availableWidth));
            const seekTime = pct * (currentVideoDuration || 1);

            seekToTimelineTime(seekTime);
        }

        function seekByTimelineClick(e) {
            const trackArea = document.getElementById('timelineTracksArea');
            const ruler = document.getElementById('timelineRuler');
            const rect = trackArea.getBoundingClientRect();
            const offset = getTrackStartOffset();
            const clickX = e.clientX - rect.left + trackArea.scrollLeft - offset;
            if (clickX < 0) return;

            const availableWidth = Math.max(300, (trackArea.clientWidth - offset - 40) * timelineZoom);
            const pct = Math.min(1, Math.max(0, clickX / availableWidth));
            const seekTime = pct * (currentVideoDuration || 1);

            seekToTimelineTime(seekTime);
        }

        function seekByMobileTimeline(e) {
            const strip = document.getElementById('mobileTimelineStrip');
            const rect = strip.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const pct = Math.min(1, Math.max(0, clickX / rect.width));
            const seekTime = pct * (currentVideoDuration || 1);
            seekToTimelineTime(seekTime);
        }

        function startNeedleDrag(e) {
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
                const seekTime = pct * (currentVideoDuration || 1);

                seekToTimelineTime(seekTime);
            }

            function onNeedleUp() {
                window.removeEventListener('mousemove', onNeedleMove);
                window.removeEventListener('mouseup', onNeedleUp);
                window.removeEventListener('touchmove', onNeedleMove);
                window.removeEventListener('touchend', onNeedleUp);
            }

            window.addEventListener('mousemove', onNeedleMove);
            window.addEventListener('mouseup', onNeedleUp);
            window.addEventListener('touchmove', onNeedleMove);
            window.addEventListener('touchend', onNeedleUp);
        }

        // Timeline Clip Render & Trim Handles
        
        // Renderizador da Trilha de Clipes Mobile (CapCut Style)
        function renderMobileTimeline() {
            const container = document.getElementById('mobileVideoTrackPill');
            if (!container) return;

            if (clips.length === 0) {
                container.innerHTML = `
                    <span class="flex items-center truncate"><i class="fa-solid fa-film mr-2 text-[#D4AF37]"></i><span id="mobileTrackLabel">Toque em + para adicionar vídeo</span></span>
                    <i class="fa-solid fa-plus text-xs bg-white/20 rounded-full w-5 h-5 flex items-center justify-center shrink-0" onclick="event.stopPropagation(); openMobileMediaSheet()"></i>
                `;
                return;
            }

            let html = '';
            const totalDur = currentVideoDuration || 1;
            clips.forEach((c, idx) => {
                const dur = c.end - c.start;
                const isSelected = (idx === selectedClipIndex);
                const pct = Math.max(15, (dur / totalDur) * 100);
                const icon = c.isImage ? 'fa-image text-pink-300' : 'fa-film text-[#D4AF37]';
                
                html += `
                    <div onclick="event.stopPropagation(); selectClip(${idx})" style="flex: ${pct}; min-width: 60px;" class="h-full ${isSelected ? 'bg-[#0F5C3F] border-2 border-white' : 'bg-[#0F5C3F] border border-[#C9A227]/30'} rounded-[3px] px-2 flex items-center justify-between overflow-hidden cursor-pointer active:scale-98 transition">
                        <span class="text-[10px] font-semibold text-white truncate flex items-center space-x-1">
                            <i class="fa-solid ${icon} text-[9px]"></i>
                            <span class="truncate">${c.label || 'Clipe'}</span>
                        </span>
                        <span class="text-[9px] font-mono text-[#E3C565] shrink-0 ml-1">${dur.toFixed(1)}s</span>
                    </div>
                `;
            });
            container.innerHTML = html;
        }

function renderTimelineClips() {
            const track = document.getElementById('trackVideo');
            const trackArea = document.getElementById('timelineTracksArea');
            track.innerHTML = '';

            if (clips.length === 0) {
                track.innerHTML = '<div class="text-xs text-[var(--text-muted)] px-3 font-medium">Nenhum clipe ativo</div>';
                return;
            }

            const offset = getTrackStartOffset();
            const availableWidth = Math.max(300, (trackArea.clientWidth - offset - 40) * timelineZoom);
            const total = currentVideoDuration || 1;
            track.style.minWidth = `${availableWidth}px`;

            renderMobileTimeline();
            clips.forEach((c, idx) => {
                const dur = c.end - c.start;
                const widthPx = Math.max(24, (dur / total) * availableWidth);
                const isSelected = (idx === selectedClipIndex);

                const clipEl = document.createElement('div');
                clipEl.className = `timeline-clip ${isSelected ? 'clip-selected' : ''}`;
                clipEl.style.width = `${widthPx}px`;

                let handlesHtml = '';
                if (isSelected) {
                    handlesHtml = `
                        <div class="trim-handle trim-handle-left" onmousedown="startTrim(event, ${idx}, 'left')" ontouchstart="startTrim(event, ${idx}, 'left')" title="Aparar início">◀</div>
                        <div class="trim-handle trim-handle-right" onmousedown="startTrim(event, ${idx}, 'right')" ontouchstart="startTrim(event, ${idx}, 'right')" title="Aparar fim">▶</div>
                    `;
                }

                let statusIcons = '';
                if (c.isMuted) statusIcons += '<i class="fa-solid fa-volume-xmark text-rose-400 mr-1" title="Mudo"></i>';
                if (c.isFreeze) statusIcons += '<i class="fa-solid fa-snowflake text-[#D4AF37] mr-1" title="Congelado"></i>';

                clipEl.innerHTML = `
                    ${handlesHtml}
                    <div class="truncate text-[10px] pl-2 pointer-events-none flex items-center space-x-1.5 font-medium">
                        <i class="fa-solid fa-film text-[#D4AF37]"></i>
                        <span>${statusIcons}${c.label} (${dur.toFixed(1)}s)</span>
                    </div>
                `;
                clipEl.onclick = (e) => {
                    e.stopPropagation();
                    selectClip(idx);
                };
                clipEl.oncontextmenu = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    selectClip(idx);
                    openClipContextMenu(e, idx);
                };
                track.appendChild(clipEl);
            });

            updateSelectedBadge();
            updatePlayheadPosition();
        }

        // Clip Trimming via Drag Handles
        function startTrim(e, clipIdx, side) {
            e.stopPropagation();
            e.preventDefault();
            saveHistory();

            const startX = e.clientX || (e.touches && e.touches[0].clientX);
            const initialStart = clips[clipIdx].start;
            const initialEnd = clips[clipIdx].end;
            const trackArea = document.getElementById('timelineTracksArea');
            const offset = getTrackStartOffset();
            const availableWidth = Math.max(300, (trackArea.clientWidth - offset - 40) * timelineZoom);
            const total = currentVideoDuration || 1;

            function onMove(me) {
                const curX = me.clientX || (me.touches && me.touches[0].clientX);
                const deltaX = curX - startX;
                const timeDelta = (deltaX / Math.max(100, availableWidth)) * Math.max(1, total);
                let snapped = false;

                if (side === 'left') {
                    let newStart = Math.max(0, Math.min(initialEnd - 0.2, initialStart + timeDelta));
                    
                    // Snapping magnético contra outros clipes e agulha
                    const snapThresholdTime = 0.25;
                    clips.forEach((other, oIdx) => {
                        if (oIdx !== clipIdx) {
                            if (Math.abs(newStart - other.end) < snapThresholdTime) {
                                newStart = other.end; // Snap magnético
                                snapped = true;
                                const snapPx = offset + (other.end / total) * availableWidth;
                                showMagneticContactGuide(snapPx, `Encaixe Magnético (${other.end.toFixed(1)}s)`);
                            }
                        }
                    });

                    if (!snapped) hideMagneticContactGuide();
                    clips[clipIdx].sourceStart =
                        clipSourceStart(clips[clipIdx]) + (newStart - clips[clipIdx].start);
                    clips[clipIdx].start = newStart;
                    document.getElementById('studioVideo').currentTime =
                        clips[clipIdx].sourceStart;
                } else {
                    let newEnd = Math.max(initialStart + 0.2, Math.min(currentVideoDuration, initialEnd + timeDelta));
                    
                    // Snapping magnético contra início de clipes vizinhos
                    const snapThresholdTime = 0.25;
                    clips.forEach((other, oIdx) => {
                        if (oIdx !== clipIdx) {
                            if (Math.abs(newEnd - other.start) < snapThresholdTime) {
                                newEnd = other.start; // Snap magnético
                                snapped = true;
                                const snapPx = offset + (other.start / total) * availableWidth;
                                showMagneticContactGuide(snapPx, `Encaixe Magnético (${other.start.toFixed(1)}s)`);
                            }
                        }
                    });

                    if (!snapped) hideMagneticContactGuide();
                    clips[clipIdx].end = newEnd;
                    document.getElementById('studioVideo').currentTime =
                        clipSourceStart(clips[clipIdx]) + (newEnd - clips[clipIdx].start);
                }
                renderTimelineClips();
            }

            function onUp() {
                hideMagneticContactGuide();
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
                window.removeEventListener('touchmove', onMove);
                window.removeEventListener('touchend', onUp);
                showToast(`Borda aparada (${clips[clipIdx].start.toFixed(1)}s a ${clips[clipIdx].end.toFixed(1)}s)`);
            }

            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
            window.addEventListener('touchmove', onMove);
            window.addEventListener('touchend', onUp);
        }

        // Quick Trim Start to Playhead (Q)
        function trimClipStartToPlayhead() {
            if (clips.length === 0) return showToast("Nenhum clipe selecionado", true);
            saveHistory();
            const curTime = document.getElementById('studioVideo').currentTime;
            const target = clips[selectedClipIndex];
            if (curTime > target.start && curTime < target.end) {
                target.start = curTime;
                renderTimelineClips();
                showToast(`Início aparado até ${curTime.toFixed(1)}s!`);
            } else {
                showToast("Posicione a agulha dentro do clipe para aparar!", true);
            }
        }

        // Quick Trim End to Playhead (W)
        function trimClipEndToPlayhead() {
            if (clips.length === 0) return showToast("Nenhum clipe selecionado", true);
            saveHistory();
            const curTime = document.getElementById('studioVideo').currentTime;
            const target = clips[selectedClipIndex];
            if (curTime > target.start && curTime < target.end) {
                target.end = curTime;
                renderTimelineClips();
                showToast(`Fim aparado até ${curTime.toFixed(1)}s!`);
            } else {
                showToast("Posicione a agulha dentro do clipe para aparar!", true);
            }
        }

        function selectClip(index) {
            selectedClipIndex = index;
            renderTimelineClips();
            const c = clips[index];
            if (c) {
                const vid = document.getElementById('studioVideo');
                const img = document.getElementById('studioImage');
                const mobVid = document.getElementById('mobileVideo');
                const mobImg = document.getElementById('mobileImage');
                const mobEmpty = document.getElementById('mobileEmptyState');
                if (mobEmpty) mobEmpty.classList.add('hidden');
                const heroDesk = document.getElementById('emptyHero');
                if (heroDesk) heroDesk.style.display = 'none';
                const wrapDesk = document.getElementById('subtitleDraggableWrapper');
                if (wrapDesk) wrapDesk.classList.remove('no-video');

                if (c.isImage && c.url) {
                    if (img) { img.src = c.url; img.classList.remove('hidden'); }
                    if (vid) { vid.classList.add('hidden'); vid.pause(); }
                    if (mobImg) { mobImg.src = c.url; mobImg.classList.remove('hidden'); }
                    if (mobVid) { mobVid.classList.add('hidden'); mobVid.pause(); }
                } else if (c.url) {
                    if (img) img.classList.add('hidden');
                    if (mobImg) mobImg.classList.add('hidden');
                    if (vid) {
                        vid.classList.remove('hidden');
                        if (vid.src !== c.url && !vid.src.endsWith(c.url)) {
                            vid.src = c.url;
                            vid.load();
                        }
                        vid.currentTime = clipSourceStart(c);
                    }
                    if (mobVid) {
                        mobVid.classList.remove('hidden');
                        if (mobVid.src !== c.url && !mobVid.src.endsWith(c.url)) {
                            mobVid.src = c.url;
                            mobVid.load();
                        }
                        mobVid.currentTime = clipSourceStart(c);
                    }
                } else {
                    if (img) img.classList.add('hidden');
                    if (mobImg) mobImg.classList.add('hidden');
                    if (vid) vid.classList.remove('hidden');
                    if (mobVid) mobVid.classList.remove('hidden');
                }
                updateTimecodeDisplay(c.start);
                updatePlayheadPosition();
            }
            updateSelectedBadge();
        }

        function updateSelectedBadge() {
            const badge = document.getElementById('selectedClipBadge');
            if (clips[selectedClipIndex]) {
                const c = clips[selectedClipIndex];
                badge.innerText = `Clipe ${selectedClipIndex + 1}/${clips.length} [${c.start.toFixed(1)}s - ${c.end.toFixed(1)}s]`;
                badge.className = 'text-[10px] text-[var(--accent)] font-mono font-medium';
            } else {
                badge.innerText = 'Nenhum clipe';
                badge.className = 'text-[10px] text-[var(--text-muted)] font-mono';
            }
        }

        // Cortar / Dividir Clip no Cursor (S)
        function splitSelectedClip() {
            if (clips.length === 0) return showToast("Nenhum clipe para dividir!", true);

            saveHistory();
            const vid = document.getElementById('studioVideo');
            const curTime = sourceToTimeline(clips, selectedClipIndex, vid.currentTime);
            const c = clips[selectedClipIndex];

            if (!c || curTime <= c.start || curTime >= c.end) {
                const matchIdx = clips.findIndex(clip => curTime > clip.start && curTime < clip.end);
                if (matchIdx !== -1) {
                    selectedClipIndex = matchIdx;
                } else {
                    return showToast("Posicione a agulha dentro de um clipe para cortar!", true);
                }
            }

            const target = clips[selectedClipIndex];
            const baseLabel = (target.label || 'Vídeo').replace(/ \(Parte \d+\)$/, '');
            const firstHalf = {
                ...target,
                sourceStart: clipSourceStart(target),
                id: 'clip_' + Date.now() + '_a',
                start: target.start,
                end: curTime,
                label: `${baseLabel} (Parte 1)`
            };
            const secondHalf = {
                ...target,
                sourceStart: clipSourceStart(target) + (curTime - target.start),
                id: 'clip_' + Date.now() + '_b',
                start: curTime,
                end: target.end,
                label: `${baseLabel} (Parte 2)`
            };

            clips.splice(selectedClipIndex, 1, firstHalf, secondHalf);
            selectedClipIndex = selectedClipIndex + 1;
            renderTimelineClips();
            showToast(`Clipe dividido em ${curTime.toFixed(2)}s!`);
        }

        function clearVideoProject() {
            clips = [];
            selectedClipIndex = 0;
            currentVideoPath = '';
            currentVideoUrl = '';
            const mobVid = document.getElementById('mobileVideo');
            const deskVid = document.getElementById('studioVideo');
            if (mobVid) { mobVid.pause(); mobVid.src = ''; }
            if (deskVid) { deskVid.pause(); deskVid.src = ''; }
            
            const mobEmpty = document.getElementById('mobileEmptyState');
            if (mobEmpty) mobEmpty.classList.remove('hidden');
            const deskEmpty = document.getElementById('emptyHero');
            if (deskEmpty) deskEmpty.style.display = '';
            const subWrap = document.getElementById('subtitleDraggableWrapper');
            if (subWrap) subWrap.classList.add('no-video');
            const mobTrackLabel = document.getElementById('mobileTrackLabel');
            if (mobTrackLabel) mobTrackLabel.innerText = 'Carregue um vídeo';
            const curTimeEl = document.getElementById('mobileTimeCur');
            if (curTimeEl) curTimeEl.innerText = '0:00.0';
            const durTimeEl = document.getElementById('mobileTimeDur');
            if (durTimeEl) durTimeEl.innerText = '0:00.0';
        }

        function deleteSelectedClip() {
            if (clips.length === 0) return showToast("Nenhum clipe para excluir!", true);
            if (clips.length === 1) {
                if (confirm("Deseja remover o vídeo atual da timeline?")) {
                    clearVideoProject();
                    showToast("Vídeo removido da timeline!");
                }
                return;
            }

            saveHistory();
            const removed = clips.splice(selectedClipIndex, 1)[0];
            if (selectedClipIndex >= clips.length) selectedClipIndex = clips.length - 1;
            
            // Sincroniza o player com o clipe restante mais próximo
            selectClip(selectedClipIndex);
            renderTimelineClips();
            showToast(`Clipe [${removed.label || 'selecionado'}] apagado com sucesso!`);
        }

        // Live Subtitle Overlay & Interactive CapCut Box
        function updateLiveSubtitles(time) {
            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');
            const deskWrap = document.getElementById('subtitleDraggableWrapper');
            const mobWrap = document.getElementById('mobileSubtitleDraggableWrapper');

            if (isMutedSubs) {
                if (deskBox) deskBox.innerText = '';
                if (mobBox) mobBox.innerText = '';
                return;
            }

            // CapCut Subtitle Segments check
            if (captionSegments && captionSegments.length > 0) {
                const activeSeg = captionSegments.find(s => time >= s.start && time <= s.end);
                if (activeSeg) {
                    const txt = (activeSeg.text || '').toUpperCase();
                    if (deskBox) deskBox.innerText = txt;
                    if (mobBox) mobBox.innerText = txt;
                    if (deskWrap) deskWrap.style.opacity = '1';
                    if (mobWrap) mobWrap.style.opacity = '1';
                    highlightActiveCaptionCard(activeSeg.id);
                    return;
                }
            } else if (liveSubwords && liveSubwords.length > 0) {
                captionSegments = buildCaptionSegmentsFromWords(liveSubwords);
                renderCaptionSegmentsList();
                const activeSeg = captionSegments.find(s => time >= s.start && time <= s.end);
                if (activeSeg) {
                    const txt = (activeSeg.text || '').toUpperCase();
                    if (deskBox) deskBox.innerText = txt;
                    if (mobBox) mobBox.innerText = txt;
                    if (deskWrap) deskWrap.style.opacity = '1';
                    if (mobWrap) mobWrap.style.opacity = '1';
                    highlightActiveCaptionCard(activeSeg.id);
                    return;
                }
            }

            const vid = document.getElementById('studioVideo');
            if (vid && !vid.paused) {
                if (deskBox) deskBox.innerText = '';
                if (mobBox) mobBox.innerText = '';
            }
        }

        // Multi-Track Mute Controls
        function toggleTrackMute(track) {
            if (track === 'video_audio') {
                isMutedVideoAudio = !isMutedVideoAudio;
                document.getElementById('studioVideo').muted = isMutedVideoAudio;
                document.getElementById('mobileVideo').muted = isMutedVideoAudio;
                document.getElementById('mute_video_audio').innerHTML = isMutedVideoAudio ? '<i class="fa-solid fa-volume-xmark text-rose-400"></i>' : '<i class="fa-solid fa-volume-high"></i>';
                showToast(isMutedVideoAudio ? "Áudio do vídeo silenciado" : "Áudio do vídeo reativado");
            } else if (track === 'video_display') {
                isMutedVideoDisplay = !isMutedVideoDisplay;
                document.getElementById('studioVideo').style.opacity = isMutedVideoDisplay ? '0' : '1';
                document.getElementById('mobileVideo').style.opacity = isMutedVideoDisplay ? '0' : '1';
                document.getElementById('mute_video_display').innerHTML = isMutedVideoDisplay ? '<i class="fa-solid fa-eye-slash text-rose-400"></i>' : '<i class="fa-solid fa-eye"></i>';
                showToast(isMutedVideoDisplay ? "Vídeo ocultado" : "Vídeo visível");
            } else if (track === 'audio') {
                isMutedAudio = !isMutedAudio;
                showToast(isMutedAudio ? "Trilha de áudio extraída silenciada" : "Trilha de áudio extraída reativada");
            } else if (track === 'subs') {
                isMutedSubs = !isMutedSubs;
                document.getElementById('subtitleOverlay').style.display = isMutedSubs ? 'none' : 'block';
                document.getElementById('mobileSubtitleOverlay').style.display = isMutedSubs ? 'none' : 'block';
                document.getElementById('mute_subs').innerHTML = isMutedSubs ? '<i class="fa-solid fa-eye-slash text-rose-400"></i>' : '<i class="fa-solid fa-eye"></i>';
            }
        }

        // AutoCut IA
        async function triggerAutoCut() {
            if (!currentVideoPath) return showToast("Carregue um vídeo primeiro!", true);
            const btn = document.getElementById('btnActionAutoCut');
            btn.disabled = true;
            btn.innerHTML = 'Cortando Respiros...';
            setJobStatus('Cortando silêncios com FFmpeg…');

            try {
                const res = await fetch('/api/cut-silence', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({
                        video_path: currentVideoPath,
                        noise_db: parseInt(document.getElementById('sliderNoiseDb').value),
                        min_silence_sec: parseFloat(document.getElementById('sliderSilenceSec').value)
                    })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast(`AutoCut Concluído! ${data.cuts_applied} pausas eliminadas.`);
                    loadVideoFile(data.output_path, data.download_url, "AutoCut_" + data.output_filename);
                } else {
                    showToast(data.message || "Erro no corte de silêncio", true);
                }
            } catch (err) {
                showToast("Erro de comunicação com o servidor", true);
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-bolt text-xs"></i> Executar AutoCut Inteligente';
                clearJobStatus();
            }
        }

        // Legendas Whisper
        async function triggerAutoCaptions() {
            if (!currentVideoPath) return showToast("Carregue um vídeo primeiro na timeline!", true);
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
            setJobStatus('Transcrevendo áudio com Whisper…');

            showToast("Transcrevendo áudio com Whisper Neural INT8 local...");

            try {
                const presetEl = document.getElementById('selCaptionPreset');
                const presetVal = presetEl ? presetEl.value : 'capcut_karaoke';
                
                const res = await fetch('/api/auto-captions', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({
                        video_path: currentVideoPath,
                        style_preset: presetVal,
                        language: 'pt'
                    })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    generatedAss = data.ass_path || '';
                    generatedSrt = data.srt_path || '';
                    liveSubwords = data.words || [];
                    captionSegments = buildCaptionSegmentsFromWords(liveSubwords);
                    renderCaptionSegmentsList();
                    
                    const subTrack = document.getElementById('trackSubs');
                    if (subTrack) {
                        subTrack.innerHTML = `
                            <div class="flex items-center space-x-2 text-emerald-300 font-medium truncate">
                                <i class="fa-solid fa-circle-check text-emerald-400"></i>
                                <span>${data.total_words} palavras sincronizadas (${(data.language || 'PT').toUpperCase()})</span>
                            </div>
                        `;
                    }
                    showToast(`✓ Legendas geradas com sucesso (${data.total_words} palavras)!`);
                    // Se o vídeo estiver pausado, exibe uma prévia da primeira legenda
                    if (liveSubwords.length > 0) {
                        const sBox = document.getElementById('subtitleBox');
                        if (sBox) sBox.innerText = liveSubwords[0].word.toUpperCase();
                    }
                } else {
                    showToast(data.message || "Falha na transcrição", true);
                }
            } catch (err) {
                console.error("Erro na transcrição:", err);
                showToast("Erro de comunicação ao gerar legendas", true);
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
            }
        }


