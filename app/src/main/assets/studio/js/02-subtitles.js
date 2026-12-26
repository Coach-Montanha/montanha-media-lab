        // --- CAPCUT INDIVIDUAL SUBTITLE EDITOR ENGINE ---
        function buildCaptionSegmentsFromWords(words) {
            if (!words || words.length === 0) return [];
            const segments = [];
            let currentWords = [];
            
            for (let i = 0; i < words.length; i++) {
                const w = words[i];
                currentWords.push(w);
                
                const isLast = (i === words.length - 1);
                const nextW = !isLast ? words[i + 1] : null;
                const pause = nextW ? (nextW.start - w.end) : 0;
                const endsWithPunct = /[.?!,]$/.test(w.word.trim());
                const count = currentWords.length;
                
                if (isLast || pause > 0.45 || (count >= 3 && endsWithPunct) || count >= 5) {
                    const segStart = currentWords[0].start;
                    const segEnd = currentWords[currentWords.length - 1].end;
                    const segText = currentWords.map(item => item.word).join(' ').trim();
                    segments.push({
                        id: 'seg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
                        start: Math.round(segStart * 100) / 100,
                        end: Math.round(Math.max(segEnd, segStart + 0.6) * 100) / 100,
                        text: segText
                    });
                    currentWords = [];
                }
            }
            return segments;
        }

        function renderCaptionSegmentsList() {
            const list = document.getElementById('captionSegmentsList');
            const insList = document.getElementById('insCaptionSegmentsList');
            const badge = document.getElementById('captionSegmentsCount');
            const insBadge = document.getElementById('insCaptionSegmentsCount');
            
            if (badge) badge.innerText = captionSegments.length;
            if (insBadge) insBadge.innerText = captionSegments.length;
            
            if (!captionSegments || captionSegments.length === 0) {
                const emptyHtml = `
                    <div class="text-[var(--text-muted)] text-[11px] p-3 text-center italic bg-[var(--bg-base)] rounded-[var(--radius-sm)] border border-[var(--border)]">
                        Nenhuma legenda gerada ainda. Clique em "Gerar Legendas Sincronizadas" acima.
                    </div>
                `;
                if (list) list.innerHTML = emptyHtml;
                if (insList) insList.innerHTML = emptyHtml;
                return;
            }
            
            let html = '';
            captionSegments.forEach((seg) => {
                const startStr = formatTimeWithMs(seg.start);
                const endStr = formatTimeWithMs(seg.end);
                html += `
                    <div id="captionCard_${seg.id}" class="caption-segment-card bg-[var(--bg-base)] hover:bg-[var(--bg-hover)] border border-[var(--border)] hover:border-[#C9A227]/50 p-2 rounded-[var(--radius-sm)] space-y-1.5 transition">
                        <div class="flex items-center justify-between text-[10px] font-mono">
                            <button type="button" onclick="seekToCaption('${seg.id}')" class="px-1.5 py-0.5 rounded bg-[#0F5C3F]/10 hover:bg-[#0F5C3F]/20 text-[#C9A227] flex items-center space-x-1 font-semibold transition" title="Ir para este ponto do vídeo">
                                <i class="fa-solid fa-play text-[8px]"></i>
                                <span>${startStr} - ${endStr}</span>
                            </button>
                            <div class="flex items-center space-x-1">
                                <button type="button" onclick="deleteCaptionSegment('${seg.id}')" class="w-5 h-5 rounded hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-400 flex items-center justify-center transition" title="Excluir este trecho">
                                    <i class="fa-regular fa-trash-can text-[10px]"></i>
                                </button>
                            </div>
                        </div>
                        <div class="flex items-center space-x-1.5">
                            <input type="text" value="${escapeCaptionHtml(seg.text)}" oninput="updateCaptionText('${seg.id}', this.value)" onfocus="seekToCaption('${seg.id}')" class="w-full bg-[var(--bg-elevated)] border border-[var(--border)] focus:border-[#C9A227] rounded px-2 py-1 text-xs text-[var(--text-primary)] font-medium focus:ring-1 focus:ring-[#C9A227]/40" placeholder="Texto da legenda...">
                        </div>
                    </div>
                `;
            });
            
            if (list) list.innerHTML = html;
            if (insList) insList.innerHTML = html;
        }

        function formatTimeWithMs(secs) {
            if (isNaN(secs) || secs < 0) secs = 0;
            const m = Math.floor(secs / 60);
            const s = Math.floor(secs % 60);
            const ms = Math.floor((secs - Math.floor(secs)) * 10);
            return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${ms}`;
        }

        function escapeCaptionHtml(str) {
            if (!str) return '';
            return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
        }

        function seekToCaption(segId) {
            const seg = captionSegments.find(s => s.id === segId);
            if (!seg) return;
            const vid = document.getElementById('studioVideo');
            if (vid) {
                if (typeof seekToTimelineTime === 'function') seekToTimelineTime(seg.start);
                else vid.currentTime = seg.start;
                if (typeof updatePlayheadPosition === 'function') updatePlayheadPosition();
                updateActiveSubtitles(seg.start);
            }
        }

        function updateCaptionText(segId, newText) {
            const seg = captionSegments.find(s => s.id === segId);
            if (seg) {
                seg.text = newText;
                const vid = document.getElementById('studioVideo');
                const curr = vid ? vid.currentTime : 0;
                if (curr >= seg.start && curr <= seg.end) {
                    const deskBox = document.getElementById('subtitleBox');
                    const mobBox = document.getElementById('mobileSubtitleBox');
                    if (deskBox) deskBox.innerText = newText.toUpperCase();
                    if (mobBox) mobBox.innerText = newText.toUpperCase();
                }
            }
        }

        function deleteCaptionSegment(segId) {
            captionSegments = captionSegments.filter(s => s.id !== segId);
            renderCaptionSegmentsList();
            const vid = document.getElementById('studioVideo');
            updateActiveSubtitles(vid ? vid.currentTime : 0);
            showToast("Trecho de legenda removido");
        }

        function addCaptionSegmentAtPlayhead() {
            const vid = document.getElementById('studioVideo');
            const t = vid ? vid.currentTime : 0;
            const newSeg = {
                id: 'seg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
                start: Math.round(t * 100) / 100,
                end: Math.round((t + 2.0) * 100) / 100,
                text: "NOVA LEGENDA"
            };
            captionSegments.push(newSeg);
            captionSegments.sort((a, b) => a.start - b.start);
            renderCaptionSegmentsList();
            seekToCaption(newSeg.id);
            showToast("Novo trecho de legenda adicionado");
        }

        function highlightActiveCaptionCard(segId) {
            if (lastActiveCardId === segId) return;
            lastActiveCardId = segId;
            document.querySelectorAll('.caption-segment-card').forEach(c => {
                c.classList.remove('border-[#C9A227]', 'bg-[#0F5C3F]/10', 'ring-1', 'ring-[#C9A227]/40');
            });
            const card = document.getElementById(`captionCard_${segId}`);
            if (card) {
                card.classList.add('border-[#C9A227]', 'bg-[#0F5C3F]/10', 'ring-1', 'ring-[#C9A227]/40');
                const container = card.closest('#captionSegmentsList, #insCaptionSegmentsList');
                if (container) {
                    const cardTop = card.offsetTop - container.offsetTop;
                    if (cardTop < container.scrollTop || cardTop > container.scrollTop + container.clientHeight - 80) {
                        container.scrollTo({ top: Math.max(0, cardTop - 40), behavior: 'smooth' });
                    }
                }
            }
        }

        async function saveEditedCaptionSegments() {
            if (!captionSegments || captionSegments.length === 0) {
                return showToast("Nenhuma legenda para salvar", true);
            }
            const btn = document.getElementById('btnSaveCaptions');
            if (btn) btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-[9px]"></i><span>Salvando...</span>';
            try {
                const res = await fetch('/api/save-caption-segments', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({
                        segments: captionSegments,
                        video_path: currentVideoPath
                    })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    if (data.ass_path) generatedAss = data.ass_path;
                    if (data.srt_path) generatedSrt = data.srt_path;
                    showToast("✓ Legendas sincronizadas salvas com sucesso!");
                } else {
                    showToast(data.message || "Erro ao salvar legendas", true);
                }
            } catch (e) {
                showToast("Erro de rede ao salvar legendas", true);
            } finally {
                if (btn) btn.innerHTML = '<i class="fa-solid fa-floppy-disk text-[9px]"></i><span>Salvar</span>';
            }
        }

        // Extrair Áudio
        async function extractAudioFromCurrentVideo() {
            if (!currentVideoPath) return showToast("Carregue um vídeo primeiro!", true);
            showToast("Extraindo trilha sonora MP3...");
            try {
                const res = await fetch('/api/extract-audio', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ video_path: currentVideoPath })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    extractedAudioPath = data.output_path;
                    document.getElementById('trackAudio').innerHTML = `
                        <div class="h-6 bg-emerald-500/20 border border-emerald-400/40 rounded-[var(--radius-sm)] flex items-center px-2 text-[10px] text-emerald-300 w-full truncate">
                            <i class="fa-solid fa-music mr-1.5 text-emerald-400"></i> Áudio Extraído MP3 (${data.output_filename})
                        </div>
                    `;
                    showToast("Áudio MP3 extraído com sucesso!");
                } else {
                    showToast(data.message || "Falha ao extrair áudio", true);
                }
            } catch (err) {
                showToast("Erro ao extrair áudio", true);
            }
        }

        // Beat Detect
        async function triggerBeatDetect() {
            if (!currentVideoPath) return showToast("Carregue um vídeo primeiro!", true);
            showToast("Analisando picos de graves e batidas...");
            try {
                const res = await fetch('/api/beat-detect', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ video_path: currentVideoPath })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast(`${data.beats.length} batidas musicais mapeadas!`);
                } else {
                    showToast("Erro na detecção de batidas", true);
                }
            } catch (err) {
                showToast("Erro na detecção de batidas", true);
            }
        }

        // Capturar Frame Freeze
        async function captureCurrentFrame() {
            if (!currentVideoPath) return showToast("Carregue um vídeo primeiro!", true);
            const curTime = document.getElementById('studioVideo').currentTime;
            try {
                const res = await fetch('/api/capture-frame', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ video_path: currentVideoPath, timestamp_sec: curTime })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    window.open(data.download_url, '_blank');
                    showToast("Quadro capturado e baixado!");
                }
            } catch (err) {
                showToast("Erro ao capturar quadro", true);
            }
        }

// Single file upload handled by batch handleFileSelect below

        // Pull Latest Video from Xiaomi Redmi 12 (ADB)
        async function pullLatestRedmiVideo() {
            // O botão nem o selo existiam no DOM (o fetch nunca chegava a
            // acontecer: getElementById null quebrava a função). Guardas
            // nulas + id adicionado ao botão "Puxar Último Vídeo".
            const btn = document.getElementById('btnPullCamera');
            if (btn) {
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Puxando...';
                btn.disabled = true;
            }

            try {
                const res = await fetch('/api/adb-pull-redmi', { method: 'POST', headers: {'Content-Type': 'application/json'} });
                const data = await res.json();
                if (data.status === 'success') {
                    const badge = document.getElementById('deviceBadge');
                    if (badge) { badge.classList.remove('hidden'); badge.classList.add('flex'); }
                    const sPath = data.server_path || data.path;
                    const dUrl = data.download_url || data.url;
                    const dur = (data.info && data.info.duration) ? data.info.duration : 0;
                    loadVideoFile(sPath, dUrl, data.filename, dur);
                    showToast(`Vídeo puxado da câmera do Redmi 12!`);
                } else {
                    showToast(data.message || "Redmi 12 não conectado via ADB", true);
                }
            } catch (err) {
                showToast("Falha ao buscar do celular", true);
            } finally {
                if (btn) {
                    btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-down text-[#C9A227]"></i> Puxar da Câmera';
                    btn.disabled = false;
                }
            }
        }

        // Load Video and Populate Timeline
        function loadVideoFile(serverPath, downloadUrl, displayName, duration = 0) {
            const sPath = serverPath || '';
            const dUrl = downloadUrl || '';
            if (!dUrl) return showToast("URL do vídeo inválida", true);

            currentVideoPath = sPath;
            currentVideoUrl = dUrl;

            const vid = document.getElementById('studioVideo');
            const mobVid = document.getElementById('mobileVideo');

            vid.src = dUrl;
            mobVid.src = dUrl;
            vid.load();
            mobVid.load();

            document.getElementById('currentVideoTitle').innerText = displayName;
            document.getElementById('emptyHero').style.display = 'none';
            const subWrapDesk = document.getElementById('subtitleDraggableWrapper');
            if (subWrapDesk) subWrapDesk.classList.remove('no-video');

            const mobEmpty = document.getElementById('mobileEmptyState');
            if (mobEmpty) mobEmpty.classList.add('hidden');
            const trackLbl = document.getElementById('mobileTrackLabel');
            if (trackLbl) trackLbl.innerText = displayName;
            const durLbl = document.getElementById('mobileTimeDur');
            if (durLbl) durLbl.innerText = formatTime(duration > 0 ? duration : 15);
            closeMobileMediaSheet();

            // Immediately set active timeline clip
            const clipDur = duration > 0 ? duration : 15;
            currentVideoDuration = clipDur;
            clips = [{
                id: 'clip_' + Date.now(),
                start: 0,
                end: clipDur,
                label: displayName
            }];
            selectedClipIndex = 0;
            renderTimelineClips();
            updateTimelineRuler();
            updatePlayheadPosition();
            saveHistory();
            refreshMediaLibrary();
        }

        // Global Media Library & Resizer State
        window.mediaLibraryCache = [];
        let dynamicTrackCount = 0;
        const dynamicTracks = [];

        // Panel Resizers & Width/Height Presets
        function setSidebarWidthPreset(widthPx) {
            const drawer = document.getElementById('clipchampDrawer');
            const leftPanel = document.getElementById('leftSidebarPanel');
            if (drawer) {
                drawer.style.width = `${widthPx}px`;
                showToast(`Largura da gaveta: ${widthPx}px`);
            } else if (leftPanel) {
                leftPanel.style.width = `${widthPx}px`;
                showToast(`Largura do painel: ${widthPx}px`);
            }
        }

        function setTimelineHeightPreset(heightPx) {
            const bottomTimeline = document.getElementById('bottomTimeline');
            if (bottomTimeline) {
                bottomTimeline.style.height = `${heightPx}px`;
                showToast(`Altura da timeline: ${heightPx}px`);
                updateTimelineRuler();
                updatePlayheadPosition();
            }
        }

        
        // Controle de Volume sem IndexSizeError
        function setStudioVolume(val) {
            const num = parseFloat(val);
            const v = Math.min(1.0, Math.max(0.0, num / 100));
            const vid = document.getElementById('studioVideo');
            if (vid) vid.volume = v;
            const mobVid = document.getElementById('mobileVideo');
            if (mobVid) mobVid.volume = v;
            const lbl = document.getElementById('valVolume');
            if (lbl) lbl.innerText = `${Math.round(v * 100)}%`;
        }

        // Adicionar Clipe ao Fim da Timeline (Sem apagar clipes existentes)
        function addMediaToTimelineByIndex(idx) {
            const item = window.mediaLibraryCache && window.mediaLibraryCache[idx];
            if (!item) return;

            const dur = (item.duration && item.duration > 0) ? item.duration : (item.type === 'image' ? 5 : 10);
            const lastEnd = clips.length > 0 ? clips[clips.length - 1].end : 0;
            
            saveHistory();
            const newClip = {
                id: 'clip_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                sourceStart: 0,
                start: lastEnd,
                end: lastEnd + dur,
                label: item.name,
                url: item.download_url,
                path: item.server_path,
                isImage: item.type === 'image'
            };
            clips.push(newClip);
            currentVideoDuration = Math.max(currentVideoDuration || 0, lastEnd + dur);

            // Se for o primeiro clipe, carrega no player
            if (clips.length === 1) {
                currentVideoPath = item.server_path;
                currentVideoUrl = item.download_url;
                const vid = document.getElementById('studioVideo');
                if (vid && item.type === 'video') {
                    vid.src = item.download_url;
                    vid.load();
                }
                const heroDesk = document.getElementById('emptyHero');
                if (heroDesk) heroDesk.style.display = 'none';
                const wrapDesk = document.getElementById('subtitleDraggableWrapper');
                if (wrapDesk) wrapDesk.classList.remove('no-video');
                selectedClipIndex = 0;
            }

            renderTimelineClips();
            updateTimelineRuler();
            updatePlayheadPosition();
            showToast(`Clipe [${item.name}] adicionado à timeline!`);
        }

        // Limpar Áudios de Locução TTS de Teste
        async function cleanupTtsAudioCache() {
            if (!confirm("Deseja apagar os áudios de teste gerados pela narração TTS?")) return;
            try {
                const res = await fetch('/api/cleanup-tts-cache', { method: 'POST' });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast(data.message || "Cache de áudios limpo!");
                    refreshMediaLibrary();
                } else {
                    showToast(data.message || "Erro ao limpar áudios", true);
                }
            } catch (e) {
                showToast("Erro ao conectar com servidor para limpar TTS", true);
            }
        }

function setupPanelResizers() {
            const resizerLeft = document.getElementById('resizerLeft');
            const leftPanel = document.getElementById('clipchampDrawer') || document.getElementById('leftSidebarPanel');
            const resizerRight = document.getElementById('resizerRight');
            const rightPanel = document.getElementById('rightInspectorPanel');
            const resizerTimeline = document.getElementById('resizerTimeline');
            const bottomTimeline = document.getElementById('bottomTimeline');

            if (resizerLeft && leftPanel) {
                let isResizing = false;
                resizerLeft.addEventListener('mousedown', (e) => {
                    isResizing = true;
                    document.body.style.cursor = 'col-resize';
                    document.body.style.userSelect = 'none';
                    resizerLeft.classList.add('resizing');
                });

                window.addEventListener('mousemove', (e) => {
                    if (!isResizing) return;
                    const dockW = (document.getElementById('clipchampVerticalDock') || {}).offsetWidth || 56;
                    const newWidth = Math.max(260, Math.min(680, e.clientX - dockW));
                    leftPanel.style.width = `${newWidth}px`;
                });

                window.addEventListener('mouseup', () => {
                    if (isResizing) {
                        isResizing = false;
                        document.body.style.cursor = '';
                        document.body.style.userSelect = '';
                        resizerLeft.classList.remove('resizing');
                    }
                });
            }

            if (resizerRight && rightPanel) {
                let isResizing = false;
                resizerRight.addEventListener('mousedown', (e) => {
                    isResizing = true;
                    document.body.style.cursor = 'col-resize';
                    document.body.style.userSelect = 'none';
                    resizerRight.classList.add('resizing');
                });

                window.addEventListener('mousemove', (e) => {
                    if (!isResizing) return;
                    const newWidth = Math.max(220, Math.min(500, window.innerWidth - e.clientX));
                    rightPanel.style.width = `${newWidth}px`;
                });

                window.addEventListener('mouseup', () => {
                    if (isResizing) {
                        isResizing = false;
                        document.body.style.cursor = '';
                        document.body.style.userSelect = '';
                        resizerRight.classList.remove('resizing');
                    }
                });
            }

            // Horizontal Top Area vs Timeline Resizer
            if (resizerTimeline && bottomTimeline) {
                let isResizingH = false;
                resizerTimeline.addEventListener('mousedown', (e) => {
                    isResizingH = true;
                    document.body.style.cursor = 'row-resize';
                    document.body.style.userSelect = 'none';
                });

                window.addEventListener('mousemove', (e) => {
                    if (!isResizingH) return;
                    const newHeight = Math.max(140, Math.min(600, window.innerHeight - e.clientY));
                    bottomTimeline.style.height = `${newHeight}px`;
                });

                window.addEventListener('mouseup', () => {
                    if (isResizingH) {
                        isResizingH = false;
                        document.body.style.cursor = '';
                        document.body.style.userSelect = '';
                        updateTimelineRuler();
                        updatePlayheadPosition();
                    }
                });
            }
        }

        // Dynamic Multi-Track Management
        function toggleAddTrackMenu() {
            const m = document.getElementById('addTrackMenu');
            if (m) m.classList.toggle('hidden');
        }

        function addCustomTrack(type) {
            toggleAddTrackMenu();
            dynamicTrackCount++;
            const trackId = `dyn_track_${type}_${dynamicTrackCount}`;
            const container = document.getElementById('dynamicTracksContainer');
            if (!container) return;

            let icon = 'fa-film text-[#C9A227]';
            let label = `Vídeo ${dynamicTrackCount + 1}`;
            let trackClass = 'track-video-bg';
            let heightClass = 'h-10';
            let placeholder = 'Solte ou arraste um vídeo nesta trilha';

            if (type === 'audio') {
                icon = 'fa-music text-emerald-400';
                label = `Áudio ${dynamicTrackCount + 1}`;
                trackClass = 'track-audio-bg';
                heightClass = 'h-8';
                placeholder = 'Solte ou arraste um áudio nesta trilha';
            } else if (type === 'image') {
                icon = 'fa-image text-pink-400';
                label = `Imagem ${dynamicTrackCount + 1}`;
                trackClass = 'bg-[var(--bg-elevated)] border-[var(--border)]';
                heightClass = 'h-8';
                placeholder = 'Solte ou arraste uma foto/imagem nesta trilha';
            }

            const trackRow = document.createElement('div');
            trackRow.id = `row_${trackId}`;
            trackRow.className = 'flex items-center space-x-2';
            trackRow.innerHTML = `
                <div class="w-36 text-[10px] font-semibold text-[var(--text-secondary)] uppercase tracking-wider flex items-center justify-between px-2 shrink-0 whitespace-nowrap bg-[var(--bg-elevated)]/60 rounded-[var(--radius-sm)] border border-[var(--border)]">
                    <span class="flex items-center space-x-1.5 truncate"><i class="fa-solid ${icon}"></i><span>${label}</span></span>
                    <div class="flex items-center space-x-0.5">
                        <button onclick="removeDynamicTrack('${trackId}')" class="btn-icon w-5 h-5 text-rose-400 hover:text-rose-300 text-[10px]" title="Excluir Trilha"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                </div>
                <div id="${trackId}" ondragover="handleDragOverTrack(event, this)" ondragleave="handleDragLeaveTrack(event, this)" ondrop="handleMediaDropOnTrack(event, '${type}', '${trackId}')" class="flex-1 ${heightClass} rounded-[var(--radius-sm)] border ${trackClass} relative flex items-center px-2.5 text-[10px] text-[var(--text-muted)] font-mono overflow-hidden">
                    ${placeholder}
                </div>
            `;
            container.appendChild(trackRow);
            dynamicTracks.push({ id: trackId, type: type, label: label });
            showToast(`Trilha [${label}] adicionada!`);
        }

        function removeDynamicTrack(trackId) {
            const row = document.getElementById(`row_${trackId}`);
            if (row) row.remove();
            const idx = dynamicTracks.findIndex(t => t.id === trackId);
            if (idx !== -1) dynamicTracks.splice(idx, 1);
            showToast(`Trilha removida com sucesso.`);
        }

        // Dynamic Ruler with Synchronized Horizontal Scroll
        function updateTimelineRuler() {
            const rulerEl = document.getElementById('rulerLabels');
            const trackArea = document.getElementById('timelineTracksArea');
            if (!rulerEl || !trackArea) return;

            const dur = Math.max(1, currentVideoDuration || 10);
            const offset = getTrackStartOffset();
            const availableWidth = Math.max(300, (trackArea.clientWidth - offset - 40) * timelineZoom);

            rulerEl.style.width = `${availableWidth}px`;
            rulerEl.style.left = `${offset}px`;

            const numMarkers = Math.max(4, Math.floor(availableWidth / 90));
            const rawStep = dur / numMarkers;

            let step = 1;
            if (rawStep <= 0.2) step = 0.1;
            else if (rawStep <= 0.5) step = 0.25;
            else if (rawStep <= 1) step = 0.5;
            else if (rawStep <= 2) step = 1;
            else if (rawStep <= 5) step = 2;
            else if (rawStep <= 10) step = 5;
            else if (rawStep <= 20) step = 10;
            else if (rawStep <= 60) step = 15;
            else if (rawStep <= 120) step = 30;
            else step = 60;

            let html = '';
            const totalSteps = Math.ceil(dur / step);
            for (let i = 0; i <= totalSteps; i++) {
                const timeVal = i * step;
                if (timeVal > dur + step * 0.4) break;
                const leftPct = (timeVal / dur) * 100;

                let label = '';
                if (step < 1) {
                    const m = Math.floor(timeVal / 60);
                    const s = (timeVal % 60).toFixed(1);
                    label = `${String(m).padStart(2, '0')}:${s.padStart(4, '0')}`;
                } else {
                    const m = Math.floor(timeVal / 60);
                    const s = Math.floor(timeVal % 60);
                    label = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
                }

                html += `
                    <div class="absolute flex flex-col items-center pointer-events-none" style="left: ${leftPct}%; transform: translateX(-50%);">
                        <span class="text-[9px] text-[var(--text-secondary)] font-mono font-medium">${label}</span>
                        <div class="h-2 w-px bg-[var(--border-accent)] mt-0.5 opacity-60"></div>
                    </div>
                `;
            }
            rulerEl.innerHTML = html;
        }

        // Multi-Select Media Library & Batch Deletion
        let selectedMediaIndices = new Set();

        function toggleSelectAllMedia(checked) {
            selectedMediaIndices.clear();
            if (checked && Array.isArray(window.mediaLibraryCache)) {
                window.mediaLibraryCache.forEach((_, idx) => selectedMediaIndices.add(idx));
            }
            updateSelectedMediaUI();
            renderMediaGrid(window.mediaLibraryCache);
        }

        function onMediaItemChecked(e, idx) {
            e.stopPropagation();
            if (e.target.checked) {
                selectedMediaIndices.add(idx);
            } else {
                selectedMediaIndices.delete(idx);
            }
            updateSelectedMediaUI();
        }

        function updateSelectedMediaUI() {
            const count = selectedMediaIndices.size;
            const badge = document.getElementById('selectedMediaCountBadge');
            const btnDel = document.getElementById('btnDeleteSelectedMedia');
            const txtCount = document.getElementById('deleteSelectedCountText');
            const chkAll = document.getElementById('chkSelectAllMedia');

            if (count > 0) {
                if (badge) { badge.innerText = `${count} sel.`; badge.classList.remove('hidden'); }
                if (btnDel) { btnDel.classList.remove('hidden'); }
                if (txtCount) { txtCount.innerText = count; }
            } else {
                if (badge) badge.classList.add('hidden');
                if (btnDel) btnDel.classList.add('hidden');
            }

            if (chkAll) {
                chkAll.checked = (count > 0 && count === (window.mediaLibraryCache ? window.mediaLibraryCache.length : 0));
            }
        }

        async function deleteSelectedMediaBatch() {
            if (selectedMediaIndices.size === 0) return;
            const count = selectedMediaIndices.size;
            if (!confirm(`Deseja excluir permanentemente os ${count} arquivo(s) selecionado(s)?`)) return;

            const paths = [];
            selectedMediaIndices.forEach(idx => {
                const item = window.mediaLibraryCache[idx];
                if (item && item.server_path) paths.push(item.server_path);
            });

            try {
                const res = await fetch('/api/delete-media', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ server_paths: paths, paths: paths })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast(`${data.deleted_count || count} arquivo(s) excluído(s)!`);
                    selectedMediaIndices.clear();
                    updateSelectedMediaUI();
                    refreshMediaLibrary();
                } else {
                    showToast(data.message || 'Erro ao excluir arquivos', true);
                }
            } catch (err) {
                showToast('Erro de conexão ao excluir arquivos', true);
            }
        }

        // Media Library API & Render
        async function refreshMediaLibrary() {
            const icon = document.getElementById('btnRefreshMediaIcon');
            if (icon) icon.classList.add('fa-spin');
            try {
                const res = await fetch('/api/list-media');
                const data = await res.json();
                if (data.status === 'success' && Array.isArray(data.media)) {
                    renderMediaGrid(data.media);
                    updateSelectedMediaUI();
                    // Se não tiver nenhum vídeo ativo, carrega o mais recente automaticamente
                    if (clips.length === 0 && data.media.length > 0) {
                        const firstVid = data.media.find(m => m.type === 'video') || data.media[0];
                        if (firstVid && firstVid.download_url) {
                            loadVideoFile(firstVid.server_path, firstVid.download_url, firstVid.name, firstVid.duration);
                        }
                    }
                    showToast("Lista de mídias atualizada!");
                }
            } catch (err) {
                console.error("Erro ao carregar lista de mídias:", err);
                showToast("Erro ao atualizar lista de mídias", true);
            } finally {
                if (icon) icon.classList.remove('fa-spin');
            }
        }

        function renderMediaGrid(items) {
            window.mediaLibraryCache = items || [];
            const list = document.getElementById('mediaList');
            if (!list) return;

            if (!items || items.length === 0) {
                list.innerHTML = `
                    <div class="text-[var(--text-muted)] text-[11px] p-4 text-center italic bg-[var(--bg-elevated)] rounded-[var(--radius-md)] border border-[var(--border)]">
                        Nenhum arquivo na pasta de mídia.
                    </div>
                `;
                renderMobileMediaList([]);
                return;
            }

            let html = '';
            items.forEach((item, idx) => {
                const isVideo = item.type === 'video';
                const isAudio = item.type === 'audio';
                const icon = isVideo ? 'fa-film text-[#C9A227]' : (isAudio ? 'fa-music text-amber-400' : 'fa-image text-emerald-400');
                const durStr = item.duration > 0 ? formatTime(item.duration) : '';
                const isChecked = selectedMediaIndices.has(idx);

                html += `
                    <div draggable="true" ondragstart="handleMediaDragStart(event, ${idx})" class="bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border ${isChecked ? 'border-[var(--accent)] bg-[var(--bg-hover)]' : 'border-[var(--border)]'} hover:border-[var(--border-accent)] p-2 rounded-[var(--radius-md)] flex items-center space-x-2 cursor-grab active:cursor-grabbing transition group">
                        <input type="checkbox" onchange="onMediaItemChecked(event, ${idx})" ${isChecked ? 'checked' : ''} class="w-3.5 h-3.5 rounded bg-[var(--bg-panel)] border-[var(--border)] text-[var(--accent)] cursor-pointer shrink-0" title="Selecionar para exclusão em lote">
                        <div class="w-8 h-8 rounded-[var(--radius-sm)] bg-[var(--bg-panel)] flex items-center justify-center shrink-0">
                            <i class="fa-solid ${icon} text-xs"></i>
                        </div>
                        <div class="truncate flex-1 cursor-pointer" onclick="handleMediaItemClickByIndex(${idx})" title="Clique para abrir ou use o botão + para adicionar à trilha">
                            <div class="font-medium text-[var(--text-primary)] text-xs truncate group-hover:text-[var(--accent)] transition">${item.name}</div>
                            <div class="text-[10px] text-[var(--text-muted)] flex items-center space-x-1.5 font-mono">
                                <span>${(item.size_bytes / (1024*1024)).toFixed(1)} MB</span>
                                ${durStr ? `<span>• ${durStr}</span>` : ''}
                            </div>
                        </div>
                        <button type="button" onclick="event.stopPropagation(); addMediaToTimelineByIndex(${idx})" class="w-6 h-6 rounded bg-[#0F5C3F]/10 hover:bg-[#0F5C3F]/25 border border-[#C9A227]/30 text-[#C9A227] flex items-center justify-center text-xs shrink-0 transition" title="Adicionar este clipe ao fim da timeline">
                            <i class="fa-solid fa-plus"></i>
                        </button>
                        <button onclick="handleMediaItemClickByIndex(${idx})" title="Carregar no Editor" class="btn-icon w-6 h-6 text-xs text-[var(--text-muted)] hover:text-[var(--accent)] shrink-0">
                            <i class="fa-solid fa-arrow-right-to-bracket"></i>
                        </button>
                        <button onclick="deleteMediaFile(event, ${idx})" title="Excluir arquivo permanentemente" class="btn-icon w-6 h-6 text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 rounded shrink-0 transition">
                            <i class="fa-regular fa-trash-can text-xs"></i>
                        </button>
                    </div>
                `;
            });
            list.innerHTML = html;
            renderMobileMediaList(items);
        }

        function handleMediaDragStart(e, idx) {
            const item = window.mediaLibraryCache && window.mediaLibraryCache[idx];
            if (!item) return;
            const str = JSON.stringify(item);
            e.dataTransfer.setData('application/json', str);
            e.dataTransfer.setData('text/plain', str);
            e.dataTransfer.effectAllowed = 'copyMove';
        }

        async function deleteMediaFile(e, idx) {
            if (e) e.stopPropagation();
            const item = window.mediaLibraryCache && window.mediaLibraryCache[idx];
            if (!item) return;

            if (!confirm(`Deseja excluir permanentemente o arquivo [${item.name}]?`)) return;

            try {
                const res = await fetch('/api/delete-media', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ server_path: item.server_path, path: item.server_path })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast(`Arquivo [${item.name}] excluído!`);
                    refreshMediaLibrary();
                } else {
                    showToast(data.message || 'Erro ao excluir arquivo', true);
                }
            } catch (err) {
                showToast('Erro de conexão ao excluir arquivo', true);
            }
        }

        function handleMediaItemClickByIndex(idx) {
            const item = window.mediaLibraryCache && window.mediaLibraryCache[idx];
            if (!item) return;
            if (item.type === 'video') {
                loadVideoFile(item.server_path, item.download_url, item.name, item.duration);
                showToast(`Vídeo [${item.name}] carregado para edição!`);
            } else if (item.type === 'audio') {
                extractedAudioPath = item.server_path;
                document.getElementById('trackAudio').innerHTML = `
                    <div class="h-6 bg-emerald-500/20 border border-emerald-400/40 rounded-[var(--radius-sm)] flex items-center px-2 text-[10px] text-emerald-300 w-full truncate">
                        <i class="fa-solid fa-music mr-1.5 text-emerald-400"></i> ${item.name}
                    </div>
                `;
                showToast(`Áudio [${item.name}] vinculado à trilha!`);
            } else if (item.type === 'image') {
                const trackImg = document.getElementById('trackImage');
                if (trackImg) {
                    trackImg.innerHTML = `
                        <div class="h-6 bg-pink-500/20 border border-pink-400/40 rounded-[var(--radius-sm)] flex items-center px-2 text-[10px] text-pink-300 w-full truncate">
                            <i class="fa-solid fa-image mr-1.5 text-pink-400"></i> ${item.name} (Sobreposição 5.0s)
                        </div>
                    `;
                }
                showToast(`Imagem [${item.name}] vinculada à trilha de imagem!`);
            }
        }

        // Track Drag & Drop Handlers
        function handleDragOverTrack(e, el) {
            e.preventDefault();
            e.stopPropagation();
            el.style.outline = '2px dashed var(--accent)';
        }

        function handleDragLeaveTrack(e, el) {
            e.preventDefault();
            e.stopPropagation();
            el.style.outline = '';
        }

        function handleMediaDropOnTrack(e, targetType, trackId) {
            e.preventDefault();
            e.stopPropagation();
            const targetEl = document.getElementById(trackId);
            if (targetEl) targetEl.style.outline = '';

            // 1. Files dropped from OS explorer
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                const file = e.dataTransfer.files[0];
                uploadAndImplementFile(file, targetType, trackId);
                return;
            }

            // 2. Dragged from recent imports
            const rawData = e.dataTransfer.getData('application/json') || e.dataTransfer.getData('text/plain');
            if (rawData) {
                try {
                    const item = JSON.parse(rawData);
                    implementMediaOnTrack(item, targetType, trackId);
                } catch (err) {
                    console.error("Erro no drop:", err);
                }
            }
        }

        async function uploadAndImplementFile(file, targetType, trackId) {
            showToast(`Enviando ${file.name}...`);
            const formData = new FormData();
            formData.append('file', file);
            try {
                const res = await fetch('/api/upload', { method: 'POST', body: formData });
                const data = await res.json();
                if (data.status === 'success') {
                    const sPath = data.server_path || data.path;
                    const dUrl = data.download_url || data.url;
                    const dur = (data.info && data.info.duration) ? data.info.duration : 0;
                    
                    const item = {
                        name: file.name,
                        server_path: sPath,
                        download_url: dUrl,
                        duration: dur,
                        type: file.type.startsWith('image/') ? 'image' : (file.type.startsWith('audio/') ? 'audio' : 'video')
                    };
                    implementMediaOnTrack(item, targetType, trackId);
                    refreshMediaLibrary();
                } else {
                    showToast(data.message || "Erro no envio do arquivo", true);
                }
            } catch (err) {
                showToast("Erro no envio do arquivo", true);
            }
        }

        function implementMediaOnTrack(item, targetType, trackId) {
            const el = document.getElementById(trackId);
            if (!el) return;

            if (item.type === 'video' || targetType === 'video') {
                loadVideoFile(item.server_path, item.download_url, item.name, item.duration);
                showToast(`Vídeo [${item.name}] implementado para edição!`);
            } else if (item.type === 'audio' || targetType === 'audio') {
                extractedAudioPath = item.server_path;
                el.innerHTML = `
                    <div class="h-6 bg-emerald-500/20 border border-emerald-400/40 rounded-[var(--radius-sm)] flex items-center px-2 text-[10px] text-emerald-300 w-full truncate">
                        <i class="fa-solid fa-music mr-1.5 text-emerald-400"></i> ${item.name}
                    </div>
                `;
                showToast(`Áudio [${item.name}] implementado na trilha!`);
            } else if (item.type === 'image' || targetType === 'image') {
                el.innerHTML = `
                    <div class="h-6 bg-pink-500/20 border border-pink-400/40 rounded-[var(--radius-sm)] flex items-center px-2 text-[10px] text-pink-300 w-full truncate">
                        <i class="fa-solid fa-image mr-1.5 text-pink-400"></i> ${item.name} (Sobreposição 5.0s)
                    </div>
                `;
                showToast(`Imagem [${item.name}] implementada na trilha de imagem!`);
            }
        }

        // Global Drag and Drop onto Viewport, Timeline, and Dropzone
        function setupGlobalDragAndDrop() {
            window.addEventListener('dragover', (e) => {
                e.preventDefault();
            });

            const targets = [
                document.getElementById('playerFrame'),
                document.getElementById('trackVideo'),
                document.getElementById('trackImage'),
                document.getElementById('trackBroll'),
                document.getElementById('trackAudio'),
                document.getElementById('bottomTimeline'),
                document.getElementById('dropzoneContainer'),
                document.getElementById('mobileCanvasContainer')
            ];

            targets.forEach(el => {
                if (!el) return;
                el.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    el.style.outline = '2px dashed var(--accent)';
                });
                el.addEventListener('dragleave', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    el.style.outline = '';
                });
                el.addEventListener('drop', async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    el.style.outline = '';

                    // 1. Arquivos vindos do Explorer / Computador
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                        const file = e.dataTransfer.files[0];
                        uploadAndImplementFile(file, 'video', 'trackVideo');
                        return;
                    }

                    // 2. Itens arrastados da lista "Importados Recentemente"
                    const rawData = e.dataTransfer.getData('application/json') || e.dataTransfer.getData('text/plain');
                    if (rawData) {
                        try {
                            const item = JSON.parse(rawData);
                            implementMediaOnTrack(item, item.type, 'trackVideo');
                        } catch (err) {
                            console.error("Erro no drop:", err);
                        }
                    }
                });
            });
        }

        // Export Final Video
        function openExportModal() {
            if (!currentVideoPath) return showToast("Importe um vídeo antes de exportar!", true);
            document.getElementById('exportModal').classList.remove('hidden');
        }

        function closeExportModal() {
            document.getElementById('exportModal').classList.add('hidden');
        }

        async function startExportFinal() {
            const btn = document.getElementById('btnConfirmExport');
            btn.disabled = true;
            btn.innerHTML = 'Renderizando com FFmpeg...';
            setJobStatus('Renderizando vídeo final com FFmpeg…');
            showToast("Iniciando renderização de vídeo...");

            try {
                const res = await fetch('/api/export-final', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({
                        video_path: currentVideoPath,
                        clips: clips,
                        ass_path: generatedAss,
                        filter_name: currentFilter !== 'none' ? currentFilter : '',
                        aspect_ratio: currentRatio,
                        mute_video_audio: isMutedVideoAudio,
                        extra_audio_path: isMutedAudio ? '' : extractedAudioPath
                    })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    closeExportModal();
                    showToast("✓ Vídeo renderizado! Baixando arquivo MP4...");
                    if (typeof downloadAudioFileDirectly === 'function') {
                        downloadAudioFileDirectly(data.download_url, data.filename || 'montanha_video_final.mp4');
                    } else {
                        window.location.href = data.download_url;
                    }
                } else {
                    showToast(data.message || "Erro na renderização", true);
                }
            } catch (err) {
                showToast("Erro durante a renderização do vídeo", true);
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-check text-xs mr-1"></i> Renderizar & Baixar MP4';
                clearJobStatus();
            }
        }

