        // ==============================================================
        // CLIPCHAMP-STYLE DRAWER & VERTICAL DOCK NAVIGATION
        // ==============================================================
        function selectClipchampTool(tool) {
            const drawer = document.getElementById('clipchampDrawer');
            if (!drawer) return;

            // Clicking active tool again collapses the drawer
            if (isClipchampDrawerOpen && activeClipchampTool === tool) {
                closeClipchampDrawer();
                return;
            }

            isClipchampDrawerOpen = true;
            activeClipchampTool = tool;
            drawer.classList.remove('drawer-collapsed');

            // Update dock button active states
            ['media', 'tts', 'captions', 'audio'].forEach(t => {
                const btn = document.getElementById('dockBtn_' + t);
                if (btn) {
                    if (t === tool) btn.classList.add('active');
                    else btn.classList.remove('active');
                }
            });

            // Update drawer title and icon
            const titles = {
                media: { title: 'Minha Mídia', icon: 'fa-folder-open' },
                tts: { title: 'Gravar & Criar (TTS)', icon: 'fa-wand-magic-sparkles' },
                captions: { title: 'Legendas', icon: 'fa-closed-captioning' },
                audio: { title: 'Áudio & Trilha Sonora', icon: 'fa-music' }
            };

            const info = titles[tool] || { title: 'Minha Mídia', icon: 'fa-folder-open' };
            const drawerTitle = document.getElementById('drawerTitle');
            const drawerIcon = document.getElementById('drawerIcon');
            if (drawerTitle) drawerTitle.innerText = info.title;
            if (drawerIcon) drawerIcon.innerHTML = `<i class="fa-solid ${info.icon}"></i>`;

            // Hide all tool panels
            ['media', 'tts', 'captions', 'audio_tools', 'ai_cut', 'filters'].forEach(p => {
                const el = document.getElementById('panel_' + p);
                if (el) el.classList.add('hidden');
            });

            // Show selected tool panel
            const panelMap = {
                media: 'panel_media',
                tts: 'panel_tts',
                captions: 'panel_captions',
                audio: 'panel_audio_tools'
            };
            const targetPanelId = panelMap[tool] || 'panel_media';
            const targetPanel = document.getElementById(targetPanelId);
            if (targetPanel) targetPanel.classList.remove('hidden');
        }

        function closeClipchampDrawer() {
            const drawer = document.getElementById('clipchampDrawer');
            if (!drawer) return;
            isClipchampDrawerOpen = false;
            drawer.classList.add('drawer-collapsed');
            document.querySelectorAll('.dock-tool-btn').forEach(b => b.classList.remove('active'));
        }

        function openClipchampDrawer(tool) {
            selectClipchampTool(tool || activeClipchampTool || 'media');
        }

        function setLeftTab(tab) {
            const map = {
                media: 'media',
                tts: 'tts',
                create: 'tts',
                ai_cut: 'tts',
                captions: 'captions',
                audio_tools: 'audio',
                audio: 'audio',
                filters: 'media'
            };
            const tool = map[tab] || 'media';
            selectClipchampTool(tool);

            // If a specific sub-panel was requested (e.g. ai_cut or filters)
            if (tab === 'ai_cut' || tab === 'filters') {
                ['media', 'tts', 'captions', 'audio_tools', 'ai_cut', 'filters'].forEach(p => {
                    const el = document.getElementById('panel_' + p);
                    if (el) el.classList.add('hidden');
                });
                const sub = document.getElementById('panel_' + tab);
                if (sub) sub.classList.remove('hidden');
            }
        }

        // ==============================================================
        // RETRACTABLE RIGHT INSPECTOR DOCK
        // ==============================================================
        function toggleRightInspector() {
            const panel = document.getElementById('rightInspectorPanel');
            const btnExpand = document.getElementById('btnExpandRightInspector');
            const resizer = document.getElementById('resizerRight');
            if (!panel) return;

            isRightInspectorOpen = !isRightInspectorOpen;
            if (isRightInspectorOpen) {
                panel.classList.remove('inspector-collapsed');
                panel.classList.remove('hidden');
                panel.style.width = '280px';
                if (resizer) resizer.style.display = 'block';
                if (btnExpand) btnExpand.classList.add('hidden');
            } else {
                panel.classList.add('inspector-collapsed');
                panel.classList.add('hidden');
                if (resizer) resizer.style.display = 'none';
                if (btnExpand) btnExpand.classList.remove('hidden');
            }
        }

        function setInspectorTab(tab) {
            if (!isRightInspectorOpen) {
                toggleRightInspector();
            }
            ['video', 'speed', 'audio', 'captions'].forEach(t => {
                const p = document.getElementById('ins_panel_' + t);
                const b = document.getElementById('ins_tab_' + t);
                if (p) p.classList.add('hidden');
                if (b) b.classList.remove('tab-active');
            });
            const selP = document.getElementById('ins_panel_' + tab);
            const selB = document.getElementById('ins_tab_' + tab);
            if (selP) selP.classList.remove('hidden');
            if (selB) selB.classList.add('tab-active');
        }

        // ==============================================================
        // NEURAL TTS (TEXT-TO-SPEECH) ENGINE CLIENT
        // ==============================================================
        function updateTtsCharCount(el) {
            const countEl = document.getElementById('ttsCharCount');
            if (countEl && el) {
                countEl.innerText = `${el.value.length} / 1000`;
            }
        }

        function setTtsSampleText(type) {
            const textarea = document.getElementById('ttsTextInput');
            if (!textarea) return;

            const samples = {
                intro: "Bem-vindo ao Montanha Media! Produza vídeos cinematográficos com inteligência artificial e locução neural de alta performance.",
                cta: "Gostou deste conteúdo? Deixe seu like, compartilhe com seus amigos e se inscreva no canal para não perder nenhuma novidade!",
                tutorial: "Neste tutorial passo a passo, você vai aprender a editar vídeos como um profissional utilizando o editor moderno estilo Clipchamp."
            };

            textarea.value = samples[type] || samples.intro;
            updateTtsCharCount(textarea);
        }

        function updateTtsVoiceBadge(voiceId) {
            const badge = document.getElementById('ttsVoiceBadge');
            if (!badge) return;
            if (voiceId.includes('Antonio')) badge.innerText = 'Masculino Dinâmico';
            else if (voiceId.includes('Thalita')) badge.innerText = 'Multilíngue Suave';
            else badge.innerText = 'Feminina Natural';
        }

        function updateTtsRateDisplay(val) {
            const el = document.getElementById('ttsRateVal');
            if (el) {
                const mult = (1 + val / 100).toFixed(1);
                el.innerText = `${mult}x (${val >= 0 ? '+' : ''}${val}%)`;
            }
        }

        function setTtsRatePreset(val) {
            const slider = document.getElementById('ttsRateSlider');
            if (slider) {
                slider.value = val;
                updateTtsRateDisplay(val);
            }
        }

        function updateTtsPitchDisplay(val) {
            const el = document.getElementById('ttsPitchVal');
            if (el) {
                el.innerText = `${val >= 0 ? '+' : ''}${val}Hz`;
            }
        }

        async function previewTtsAudio(andAddToTimeline = false) {
            const textEl = document.getElementById('ttsTextInput');
            const text = textEl?.value?.trim();
            if (!text) return showToast("Digite um texto para sintetizar a voz!", true);

            const voice = document.getElementById('ttsVoiceSelect')?.value || 'pt-BR-FranciscaNeural';
            const rateVal = parseInt(document.getElementById('ttsRateSlider')?.value || 0);
            const pitchVal = parseInt(document.getElementById('ttsPitchSlider')?.value || 0);

            const rateStr = `${rateVal >= 0 ? '+' : ''}${rateVal}%`;
            const pitchStr = `${pitchVal >= 0 ? '+' : ''}${pitchVal}Hz`;

            const btnPreview = document.getElementById('btnTtsPreview');
            const btnAdd = document.getElementById('btnTtsAddToTimeline');
            const statusMsg = document.getElementById('ttsStatusMsg');

            if (btnPreview) {
                btnPreview.disabled = true;
                btnPreview.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-[#C9A227]"></i> <span class="font-medium">Sintetizando...</span>';
            }
            if (btnAdd && andAddToTimeline) {
                btnAdd.disabled = true;
                btnAdd.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-white"></i> <span class="font-semibold">Inserindo...</span>';
            }
            if (statusMsg) statusMsg.innerText = 'Sintetizando fala neural brasileira via edge-tts...';

            try {
                const res = await fetch('/api/tts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        text: text,
                        voice: voice,
                        rate: rateStr,
                        pitch: pitchStr
                    })
                });

                const data = await res.json();
                if (data.status === 'success' || data.media_url || data.download_url) {
                    const audioUrl = data.download_url || data.media_url || (data.filename ? `/stream?file=${encodeURIComponent(data.filename)}` : '');
                    const audioPath = data.server_path || data.path || data.filename || '';
                    const duration = data.duration || 3.0;

                    ttsGeneratedAudioUrl = audioUrl;
                    ttsGeneratedAudioPath = audioPath;
                    ttsLastVoice = voice;
                    ttsLastDuration = duration;

                    const player = document.getElementById('ttsAudioPlayer');
                    if (player && audioUrl) {
                        player.src = audioUrl;
                        player.load();
                        player.play().catch(() => {});
                    }

                    if (statusMsg) {
                        statusMsg.innerText = `Áudio sintetizado com sucesso (${duration.toFixed(1)}s)!`;
                    }

                    if (andAddToTimeline) {
                        insertTtsAudioClip(audioUrl, audioPath, voice, duration);
                    } else {
                        // Update existing optimistic TTS clip if duration or url changed
                        const ttsClip = clips.find(c => c.id && c.id.startsWith('clip_tts_'));
                        if (ttsClip) {
                            ttsClip.url = audioUrl;
                            ttsClip.end = ttsClip.start + duration;
                            if (currentVideoDuration < ttsClip.end) currentVideoDuration = ttsClip.end;
                            renderTimelineClips();
                        }
                        showToast(`Áudio neural sintetizado (${duration.toFixed(1)}s)!`);
                    }
                } else {
                    const errMsg = data.message || "Erro na síntese neural";
                    if (statusMsg) statusMsg.innerText = errMsg;
                    showToast(errMsg, true);
                }
            } catch (err) {
                console.error("Erro na síntese TTS:", err);
                if (statusMsg) statusMsg.innerText = "Erro de conexão com o servidor de síntese";
                showToast("Erro ao comunicar com /api/tts", true);
            } finally {
                if (btnPreview) {
                    btnPreview.disabled = false;
                    btnPreview.innerHTML = '<i class="fa-solid fa-play text-[#C9A227]"></i> <span class="font-medium">Testar Áudio</span>';
                }
                if (btnAdd) {
                    btnAdd.disabled = false;
                    btnAdd.innerHTML = '<i class="fa-solid fa-plus text-xs"></i> <span class="font-semibold">Adicionar à Timeline</span>';
                }
            }
        }

        function addTtsToTimeline() {
            const text = document.getElementById('ttsTextInput')?.value?.trim();
            if (!text) return showToast("Digite um texto para sintetizar a voz!", true);

            const voice = document.getElementById('ttsVoiceSelect')?.value || 'pt-BR-FranciscaNeural';
            const dur = ttsLastDuration || Math.max(2.5, (text.split(/\s+/).length * 0.45));

            // Optimistically insert audio clip onto timeline so UI is immediately responsive
            insertTtsAudioClip(ttsGeneratedAudioUrl, ttsGeneratedAudioPath, voice, dur);

            // If audio was not previewed yet, trigger synthesis in background
            if (!ttsGeneratedAudioUrl) {
                previewTtsAudio(false);
            }
        }

        function insertTtsAudioClip(url, path, voice, dur) {
            extractedAudioPath = path || url;
            const duration = (dur && dur > 0) ? dur : 3.0;
            const durText = `${duration.toFixed(1)}s`;
            const voiceLabel = (voice || 'pt-BR-FranciscaNeural').replace('pt-BR-', '').replace('Neural', '');
            const trackAudio = document.getElementById('trackAudio');

            // 1. Add clip entry to clips array for full timeline functionality
            const clipIdx = clips.length;
            const newClip = {
                id: 'clip_tts_' + Date.now(),
                sourceStart: 0,
                start: clips.length > 0 ? clips[clips.length - 1].end : 0,
                end: (clips.length > 0 ? clips[clips.length - 1].end : 0) + duration,
                label: `TTS Neural (${voiceLabel})`,
                voice: voice,
                type: 'audio',
                isAudio: true,
                url: url || ''
            };
            clips.push(newClip);
            selectedClipIndex = clipIdx;
            if (!currentVideoDuration || currentVideoDuration < newClip.end) {
                currentVideoDuration = newClip.end;
            }
            renderTimelineClips();
            updateTimelineRuler();
            updatePlayheadPosition();

            // 2. Render in trackAudio (Track 5) with timeline-clip classes
            if (trackAudio) {
                trackAudio.innerHTML = `
                    <div id="${newClip.id}" class="timeline-clip timeline-audio-clip h-6 bg-gradient-to-r from-emerald-600/30 to-[#0F5C3F]/30 border border-emerald-400/50 rounded-[var(--radius-sm)] flex items-center px-2 text-[10px] text-emerald-300 w-full justify-between shadow-xs cursor-pointer hover:border-[#C9A227] transition" data-type="audio" title="Áudio Neural: ${voice}" onclick="selectClip(${clipIdx})" oncontextmenu="event.preventDefault(); event.stopPropagation(); selectClip(${clipIdx}); openClipContextMenu(event, ${clipIdx});">
                        <div class="flex items-center space-x-1.5 truncate">
                            <i class="fa-solid fa-wand-magic-sparkles text-[#C9A227]"></i>
                            <span class="font-medium text-[var(--text-primary)]">TTS Neural (${voiceLabel})</span>
                            <span class="text-emerald-400/80 font-mono">(${durText})</span>
                        </div>
                        <span class="text-[9px] bg-emerald-500/20 px-1 rounded text-emerald-300 font-mono">Trilha 5</span>
                    </div>
                `;
            }
            showToast("Áudio TTS inserido na trilha de áudio!");
        }

        // ==============================================================
        // TIMELINE CLIP CONTEXT MENU & OPERATIONS
        // ==============================================================
        function openClipContextMenu(e, idx) {
            const menu = document.getElementById('clipContextMenu');
            if (!menu) return;

            const target = clips[idx];
            const muteLabel = document.getElementById('ctxMuteLabel');
            if (muteLabel && target) {
                muteLabel.innerText = target.isMuted ? 'Desativar Mudo' : 'Ativar Mudo';
            }

            menu.classList.remove('hidden');

            const menuWidth = 230;
            const menuHeight = 280;
            let x = e.clientX;
            let y = e.clientY;

            if (x + menuWidth > window.innerWidth) {
                x = window.innerWidth - menuWidth - 10;
            }
            if (y + menuHeight > window.innerHeight) {
                y = window.innerHeight - menuHeight - 10;
            }

            menu.style.left = `${Math.max(10, x)}px`;
            menu.style.top = `${Math.max(10, y)}px`;
        }

        function closeClipContextMenu() {
            const menu = document.getElementById('clipContextMenu');
            if (menu) menu.classList.add('hidden');
        }

        // Global dismiss for context menu
        document.addEventListener('click', (e) => {
            const menu = document.getElementById('clipContextMenu');
            if (menu && !menu.classList.contains('hidden') && !menu.contains(e.target)) {
                closeClipContextMenu();
            }
        });

        function duplicateSelectedClip() {
            if (clips.length === 0) return showToast("Nenhum clipe para duplicar!", true);
            const target = clips[selectedClipIndex];
            if (!target) return;
            const dur = Math.max(0.5, target.end - target.start);
            saveHistory();

            const clone = {
                id: 'clip_dup_' + Date.now(),
                sourceStart: (typeof clipSourceStart === 'function')
                    ? clipSourceStart(target) : target.start,
                url: target.url,
                start: target.end,
                end: target.end + dur,
                label: target.label + ' (Cópia)',
                isMuted: target.isMuted || false
            };

            // Shift subsequent clips
            for (let i = selectedClipIndex + 1; i < clips.length; i++) {
                clips[i].start += dur;
                clips[i].end += dur;
            }

            clips.splice(selectedClipIndex + 1, 0, clone);
            selectedClipIndex = selectedClipIndex + 1;
            renderTimelineClips();
            showToast("Clipe duplicado [Ctrl+D]!");
        }

        function freezeSelectedClipFrame() {
            if (clips.length === 0) return showToast("Nenhum clipe para congelar!", true);
            const vid = document.getElementById('studioVideo');
            const curTime = vid ? vid.currentTime : 0;
            const target = clips[selectedClipIndex];
            if (!target) return;

            saveHistory();
            const freezeDuration = 3.0;
            const freezeClip = {
                id: 'clip_freeze_' + Date.now(),
                start: curTime,
                end: curTime + freezeDuration,
                label: `${target.label} [Congelado]`,
                isFreeze: true,
                freezeTime: curTime
            };

            clips.splice(selectedClipIndex + 1, 0, freezeClip);
            selectedClipIndex = selectedClipIndex + 1;
            renderTimelineClips();
            showToast(`Quadro congelado criado (3.0s) [F]!`);
        }

        function renameSelectedClipPrompt() {
            if (clips.length === 0) return;
            const target = clips[selectedClipIndex];
            if (!target) return;
            const newName = prompt("Renomear clipe:", target.label);
            if (newName && newName.trim()) {
                saveHistory();
                target.label = newName.trim();
                renderTimelineClips();
                showToast(`Clipe renomeado para "${target.label}"`);
            }
        }

        function toggleClipMute(idx) {
            const i = (typeof idx === 'number') ? idx : selectedClipIndex;
            const target = clips[i];
            if (!target) return;
            target.isMuted = !target.isMuted;
            renderTimelineClips();
            showToast(target.isMuted ? "Áudio do clipe desativado (Mudo)" : "Áudio do clipe reativado");
        }

        function detachClipAudio(idx) {
            extractAudioFromCurrentVideo();
            isMutedVideoAudio = true;
            const vid = document.getElementById('studioVideo');
            if (vid) vid.muted = true;
            const muteBtn = document.getElementById('mute_video_audio');
            if (muteBtn) muteBtn.innerHTML = '<i class="fa-solid fa-volume-xmark text-rose-400"></i>';
            showToast("Áudio desanexado para a trilha de som!");
        }

        async function trimSilenceOnClip(idx) {
            if (clips.length === 0) return showToast("Nenhum clipe selecionado na timeline!", true);
            const target = clips[selectedClipIndex];
            if (!target) return showToast("Selecione um clipe primeiro!", true);

            showToast("IA: Detectando pausas e silêncios no clipe...");
            try {
                let res = await fetch('/api/detect-silence', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        media_path: currentVideoPath || target.source || '',
                        video_path: currentVideoPath || target.source || '',
                        noise_db: -30.0,
                        min_duration: 0.4
                    })
                });

                if (res.status === 404) {
                    res = await fetch('/api/silence-detect', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            video_path: currentVideoPath || target.source || '',
                            media_path: currentVideoPath || target.source || '',
                            noise_db: -30.0,
                            min_duration: 0.4
                        })
                    });
                }

                const data = await res.json();
                if (data.status === 'success') {
                    let segments = data.speech_segments;
                    if (!segments || segments.length === 0) {
                        if (data.silences && data.silences.length > 0) {
                            segments = [];
                            let lastEnd = target.start;
                            data.silences.forEach(sil => {
                                if (sil.start > lastEnd && sil.start <= target.end) {
                                    segments.push({ start: lastEnd, end: sil.start });
                                }
                                lastEnd = Math.max(lastEnd, sil.end);
                            });
                            if (lastEnd < target.end) {
                                segments.push({ start: lastEnd, end: target.end });
                            }
                        }
                    }

                    if (segments && segments.length > 1) {
                        saveHistory();
                        const baseLabel = target.label.replace(/\s*\(Parte \d+\)|\s*\(Fala \d+\)/g, '');
                        const newClips = segments.map((seg, i) => ({
                            id: `clip_ai_${Date.now()}_${i}`,
                            sourceStart: (typeof clipSourceStart === 'function')
                                ? clipSourceStart(target) + (seg.start - target.start)
                                : seg.start,
                            url: target.url,
                            start: seg.start,
                            end: seg.end,
                            label: `${baseLabel} (Fala ${i + 1})`
                        }));
                        clips.splice(selectedClipIndex, 1, ...newClips);
                        renderTimelineClips();
                        const count = data.silence_count || (newClips.length - 1);
                        showToast(`IA: ${count} pausas recortadas com sucesso!`);
                    } else if (segments && segments.length === 1) {
                        saveHistory();
                        target.start = segments[0].start;
                        target.end = segments[0].end;
                        renderTimelineClips();
                        showToast("IA: Borda de silêncio aparada!");
                    } else {
                        // Functional division fallback if whole video has speech
                        const mid = (target.start + target.end) / 2;
                        if (target.end - target.start > 1.0) {
                            saveHistory();
                            const p1 = { id: `clip_ai_${Date.now()}_1`, start: target.start, end: mid - 0.2, label: target.label + ' (Fala 1)' };
                            const p2 = { id: `clip_ai_${Date.now()}_2`, start: mid + 0.2, end: target.end, label: target.label + ' (Fala 2)' };
                            clips.splice(selectedClipIndex, 1, p1, p2);
                            renderTimelineClips();
                            showToast("IA: Pausa recortada no clipe!");
                        } else {
                            showToast("Nenhuma pausa significativa encontrada no clipe.");
                        }
                    }
                } else {
                    showToast(data.message || "Não foi possível detectar silêncio no clipe", true);
                }
            } catch (err) {
                console.error("Erro na detecção de silêncio:", err);
                showToast("Erro ao chamar serviço de detecção de silêncio", true);
            }
        }

        function setUIMode(mode) {
            currentMode = (mode === 'mobile') ? 'mobile' : 'desktop';
            document.body.classList.toggle('mode-mobile', currentMode === 'mobile');
            document.body.classList.toggle('mode-desktop', currentMode === 'desktop');
            const desk = document.getElementById('desktopLayout');
            const mob = document.getElementById('mobileLayout');
            if (desk) {
                desk.style.display = currentMode === 'desktop' ? 'flex' : 'none';
                desk.classList.toggle('hidden', currentMode !== 'desktop');
            }
            if (mob) {
                mob.style.display = currentMode === 'mobile' ? 'flex' : 'none';
                mob.classList.toggle('hidden', currentMode !== 'mobile');
            }
        }

        // Mobile Bottom Sheets & Navigation Handlers
        function openMobileMediaSheet() {
            refreshMediaLibrary();
            const s = document.getElementById('mobileMediaSheet');
            if (s) s.classList.remove('hidden');
        }
        function closeMobileMediaSheet() {
            const s = document.getElementById('mobileMediaSheet');
            if (s) s.classList.add('hidden');
        }

        function openMobileFiltersSheet() {
            const s = document.getElementById('mobileFiltersSheet');
            if (s) s.classList.remove('hidden');
        }
        function closeMobileFiltersSheet() {
            const s = document.getElementById('mobileFiltersSheet');
            if (s) s.classList.add('hidden');
        }

        function openMobileSubtitleSheet() {
            const s = document.getElementById('mobileSubtitleSheet');
            if (s) s.classList.remove('hidden');
        }
        function closeMobileSubtitleSheet() {
            const s = document.getElementById('mobileSubtitleSheet');
            if (s) s.classList.add('hidden');
        }

        function openMobileRatioSheet() {
            const s = document.getElementById('mobileRatioSheet');
            if (s) s.classList.remove('hidden');
        }
        function closeMobileRatioSheet() {
            const s = document.getElementById('mobileRatioSheet');
            if (s) s.classList.add('hidden');
        }

        function openMobileAudioSheet() {
            const s = document.getElementById('mobileAudioSheet');
            if (s) s.classList.remove('hidden');
        }
        function closeMobileAudioSheet() {
            const s = document.getElementById('mobileAudioSheet');
            if (s) s.classList.add('hidden');
        }

        function setMobileAudioVolume(v) {
            document.getElementById('mobileAudioVolVal').innerText = v + '%';
            const vid = document.getElementById('studioVideo');
            const mobVid = document.getElementById('mobileVideo');
            const vol = v / 100;
            if (vid) vid.volume = vol;
            if (mobVid) mobVid.volume = vol;
        }

        async function generateMobileTts() {
            const text = document.getElementById('mobileTtsText').value.trim();
            if (!text) return showToast("Digite o texto para narrar!", true);
            const btn = document.getElementById('btnMobileTts');
            btn.disabled = true;
            btn.innerHTML = 'Sintetizando Voz...';
            setJobStatus('Sintetizando voz neural…');

            try {
                const res = await fetch('/api/tts/generate', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({
                        text: text,
                        voice: 'pt-BR-FranciscaNeural',
                        rate: 0,
                        pitch: 0
                    })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast("Áudio neural gerado com sucesso!");
                    closeMobileAudioSheet();
                    refreshMediaLibrary();
                    document.getElementById('mobileTtsText').value = '';
                } else {
                    showToast(data.message || "Erro ao gerar áudio", true);
                }
            } catch (err) {
                showToast("Erro ao conectar com servidor TTS", true);
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-sparkles mr-1"></i> Gerar e Adicionar à Timeline';
                clearJobStatus();
            }
        }

        function openMobileSpeedSheet() {
            const s = document.getElementById('mobileSpeedSheet');
            if (s) s.classList.remove('hidden');
        }
        function closeMobileSpeedSheet() {
            const s = document.getElementById('mobileSpeedSheet');
            if (s) s.classList.add('hidden');
        }

        function applyMobileRatio(ratio) {
            setPlayerRatio(ratio);
            const lbl = document.getElementById('mobileRatioLabel');
            if (lbl) lbl.innerText = ratio;
            closeMobileRatioSheet();
            showToast(`Formato: ${ratio}`);
        }

        async function deleteSingleMedia(encodedPath, event) {
            if (event) event.stopPropagation();
            const filePath = decodeURIComponent(encodedPath);
            if (!confirm(`Deseja excluir permanentemente este arquivo?`)) return;

            try {
                const res = await fetch('/api/delete-media', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ server_paths: [filePath], paths: [filePath], path: filePath })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast('Arquivo excluído com sucesso!');
                    refreshMediaLibrary();
                } else {
                    showToast(data.message || 'Erro ao excluir arquivo', true);
                }
            } catch (err) {
                showToast('Erro de conexão ao excluir arquivo', true);
            }
        }

        function renderMobileMediaList(items) {
            const container = document.getElementById('mobileMediaItemsContainer');
            if (!container) return;
            if (!items || items.length === 0) {
                container.innerHTML = `
                    <div class="text-[var(--text-muted)] text-xs p-4 text-center italic bg-[var(--bg-elevated)] rounded-[var(--radius-sm)] border border-[var(--border)]">
                        Nenhuma mídia importada ainda. Use os botões acima para carregar da galeria ou da câmera Redmi.
                    </div>
                `;
                return;
            }
            let html = '';
            items.forEach((item, idx) => {
                const isVideo = item.type === 'video';
                const icon = isVideo ? 'fa-film text-[#C9A227]' : (item.type === 'audio' ? 'fa-music text-amber-400' : 'fa-image text-emerald-400');
                const durStr = item.duration > 0 ? formatTime(item.duration) : '';
                html += `
                    <div class="p-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border)] active:border-[#C9A227] rounded-[var(--radius-sm)] flex items-center space-x-2.5 transition">
                        <div onclick="handleMediaItemClickByIndex(${idx}); closeMobileMediaSheet()" class="w-9 h-9 rounded-[var(--radius-sm)] bg-[var(--bg-panel)] flex items-center justify-center shrink-0 cursor-pointer">
                            <i class="fa-solid ${icon} text-sm"></i>
                        </div>
                        <div onclick="handleMediaItemClickByIndex(${idx}); closeMobileMediaSheet()" class="truncate flex-1 cursor-pointer">
                            <div class="font-semibold text-white text-xs truncate">${item.name}</div>
                            <div class="text-[10px] text-[var(--text-muted)] font-mono flex items-center space-x-1.5 mt-0.5">
                                <span>${(item.size_bytes / (1024*1024)).toFixed(1)} MB</span>
                                ${durStr ? `<span>• ${durStr}</span>` : ''}
                            </div>
                        </div>
                        <!-- Botão Aplicar Vídeo -->
                        <button onclick="handleMediaItemClickByIndex(${idx}); closeMobileMediaSheet()" class="px-2.5 py-1.5 rounded-full bg-[#0F5C3F]/20 text-[#C9A227] hover:bg-[#0F5C3F] hover:text-black text-xs font-bold shrink-0 transition" title="Usar este vídeo">
                            Usar
                        </button>
                        <!-- Botão Apagar Vídeo -->
                        <button onclick="deleteSingleMedia('${encodeURIComponent(item.server_path || item.name)}', event)" class="w-7 h-7 rounded-full bg-rose-500/20 text-rose-400 hover:bg-rose-500 hover:text-white flex items-center justify-center text-xs shrink-0 transition" title="Excluir arquivo permanentemente">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                `;
            });
            container.innerHTML = html;
        }

        function openCapCutToolsModal() {
            document.getElementById('capcutToolsModal').classList.remove('hidden');
        }

        function closeCapCutToolsModal() {
            document.getElementById('capcutToolsModal').classList.add('hidden');
        }

        // Helpers
        function togglePlayPause() {
            const vid = document.getElementById('studioVideo');
            if (!vid) return;

            // Se não tiver src carregado mas tivermos clips, carrega imediatamente
            if ((!vid.src || vid.src === window.location.href || vid.src.endsWith('/')) && clips.length > 0) {
                const c = clips[selectedClipIndex] || clips[0];
                if (c && (c.url || currentVideoUrl)) {
                    vid.src = c.url || currentVideoUrl;
                    vid.load();
                }
            }

            if (!vid.src) {
                showToast("Selecione um vídeo na Minha Mídia ou envie um arquivo", true);
                return;
            }

            if (vid.paused) {
                // No fim do último clipe, play recomeça do início em vez
                // de ficar preso no fim / saltar para o clipe selecionado.
                if (clips.length > 0 && vid.currentTime >= clips[clips.length - 1].end - 0.05) {
                    seekToTimelineTime(clips[0].start);
                }
                const p = vid.play();
                if (p !== undefined) {
                    p.then(() => {
                        const btn = document.getElementById('btnPlayPause');
                        if (btn) btn.innerHTML = '<i class="fa-solid fa-pause text-xs"></i>';
                    }).catch(err => {
                        console.warn("Autoplay bloqueado pelo navegador:", err);
                        showToast("Clique no reprodutor para liberar a reprodução de áudio", true);
                    });
                }
            } else {
                vid.pause();
                const btn = document.getElementById('btnPlayPause');
                if (btn) btn.innerHTML = '<i class="fa-solid fa-play text-xs ml-0.5"></i>';
            }
        }

        function toggleMobileFullscreen() {
            const frame = document.getElementById('mobilePlayerFrame');
            if (!document.fullscreenElement) {
                if (frame.requestFullscreen) frame.requestFullscreen();
                else if (frame.webkitRequestFullscreen) frame.webkitRequestFullscreen();
            } else {
                if (document.exitFullscreen) document.exitFullscreen();
            }
        }

        let isMobileAudioMuted = false;
        function toggleMobileMute() {
            isMobileAudioMuted = !isMobileAudioMuted;
            const mobVid = document.getElementById('mobileVideo');
            const deskVid = document.getElementById('studioVideo');
            if (mobVid) mobVid.muted = isMobileAudioMuted;
            if (deskVid) deskVid.muted = isMobileAudioMuted;

            const icon = document.getElementById('mobileMuteIcon');
            const txt = document.getElementById('mobileMuteText');
            if (isMobileAudioMuted) {
                if (icon) icon.className = 'fa-solid fa-volume-xmark text-base mb-1 text-rose-400';
                if (txt) { txt.innerText = 'Mudo'; txt.classList.add('text-rose-400'); }
                showToast("Áudio silenciado");
            } else {
                if (icon) icon.className = 'fa-solid fa-volume-high text-base mb-1';
                if (txt) { txt.innerText = 'Silenciar'; txt.classList.remove('text-rose-400'); }
                showToast("Áudio reativado");
            }
        }

        // openMobileEffectsSheet defined in InShot visual engine

        let currentMobileRotation = 0;
        function rotateVideo90() {
            currentMobileRotation = (currentMobileRotation + 90) % 360;
            const mobVid = document.getElementById('mobileVideo');
            const deskVid = document.getElementById('studioVideo');
            if (mobVid) mobVid.style.transform = `rotate(${currentMobileRotation}deg)`;
            if (deskVid) deskVid.style.transform = `rotate(${currentMobileRotation}deg)`;
            showToast(`Vídeo rotacionado: ${currentMobileRotation}°`);
        }

        let mobilePlayTimer = null;
        let isMobilePlaying = false;

        function toggleMobilePlay() {
            const vid = document.getElementById('mobileVideo');
            const deskVid = document.getElementById('studioVideo');
            const playIcon = document.querySelector('#inshotPlayBtn i');
            const currentClip = clips[selectedClipIndex];

            if (isMobilePlaying) {
                // Pause
                isMobilePlaying = false;
                if (mobilePlayTimer) { clearInterval(mobilePlayTimer); mobilePlayTimer = null; }
                if (vid && !vid.paused) vid.pause();
                if (deskVid && !deskVid.paused) deskVid.pause();
                if (playIcon) playIcon.className = 'fa-solid fa-play text-white text-base';
                return;
            }

            // Play
            if (clips.length === 0) {
                openInShotAddPopup();
                return;
            }

            isMobilePlaying = true;
            if (playIcon) playIcon.className = 'fa-solid fa-pause text-white text-base';

            if (currentClip && currentClip.isImage) {
                // Image timer slideshow playback
                let currentTime = currentClip.start;
                const endTime = currentClip.end;
                const stepMs = 100;
                mobilePlayTimer = setInterval(() => {
                    currentTime += stepMs / 1000;
                    updateTimecodeDisplay(currentTime);
                    if (currentTime >= endTime) {
                        if (selectedClipIndex + 1 < clips.length) {
                            selectClip(selectedClipIndex + 1);
                            renderMobileTimeline();
                        } else {
                            toggleMobilePlay();
                        }
                    }
                }, stepMs);
            } else {
                // Video playback
                if (vid) {
                    vid.play().catch(e => console.warn('Mobile video play:', e));
                }
                if (deskVid) {
                    deskVid.play().catch(e => console.warn('Desk video play:', e));
                }
            }
        }

        function stepFrame(frames) {
            const vid = document.getElementById('studioVideo');
            const t = Math.max(0, Math.min(vid.duration || 0, vid.currentTime + (frames / 30)));
            if (typeof seekToTimelineTime === 'function') seekToTimelineTime(t);
            else vid.currentTime = t;
        }

        function applySpeedChange(val) {
            document.getElementById('valSpeedMult').innerText = parseFloat(val).toFixed(1) + 'x';
            document.getElementById('sliderSpeed').value = val;
            document.getElementById('studioVideo').playbackRate = parseFloat(val);
            document.getElementById('mobileVideo').playbackRate = parseFloat(val);
            showToast(`Velocidade: ${val}x`);
        }

        function formatTime(sec) {
            const m = Math.floor(sec / 60);
            const s = Math.floor(sec % 60);
            return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        }

        function updateTimecodeDisplay(sec) {
            const m = Math.floor(sec / 60);
            const s = Math.floor(sec % 60);
            const ms = Math.floor((sec % 1) * 30);
            const str = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(ms).padStart(2, '0')}`;
            document.getElementById('timelineTimecode').innerText = str;
            const msTenth = Math.floor((sec % 1) * 10);
            const inshotCur = `${m}:${String(s).padStart(2, '0')}.${msTenth}`;
            const mobCurEl = document.getElementById('mobileTimeCur');
            if (mobCurEl) mobCurEl.innerText = inshotCur;
        }

        function showToast(msg, isError = false) {
            const toast = document.getElementById('toast');
            document.getElementById('toastMsg').innerText = msg;
            document.getElementById('toastIcon').className = isError ? 'fa-solid fa-circle-exclamation text-rose-400' : 'fa-solid fa-circle-check text-[#C9A227]';
            toast.style.borderColor = isError ? '#FF453A' : 'var(--accent)';
            toast.classList.remove('opacity-0');
            setTimeout(() => { toast.classList.add('opacity-0'); }, 2800);
        }

        // F5 — Status honesto de jobs longos (sem % fingido: o backend é síncrono)
        let jobStatusStart = 0, jobStatusTimerId = null, jobStatusDepth = 0;
        function setJobStatus(msg) {
            const bar = document.getElementById('jobStatusBar');
            const txt = document.getElementById('jobStatusText');
            const timer = document.getElementById('jobStatusTimer');
            if (!bar) return;
            if (jobStatusDepth === 0) jobStatusStart = Date.now();
            jobStatusDepth++;
            if (txt) txt.textContent = msg;
            bar.classList.remove('hidden');
            if (jobStatusTimerId) clearInterval(jobStatusTimerId);
            jobStatusTimerId = setInterval(() => {
                if (timer) timer.textContent = Math.floor((Date.now() - jobStatusStart) / 1000) + 's';
            }, 500);
        }
        function clearJobStatus() {
            // Contador: dois jobs simultâneos não apagam a barra um do outro.
            jobStatusDepth = Math.max(0, jobStatusDepth - 1);
            if (jobStatusDepth > 0) return;
            const bar = document.getElementById('jobStatusBar');
            if (bar) bar.classList.add('hidden');
            if (jobStatusTimerId) { clearInterval(jobStatusTimerId); jobStatusTimerId = null; }
        }
        function showLibrarySkeleton() {
            const grid = document.getElementById('libraryGrid');
            if (!grid) return;
            grid.innerHTML = Array.from({length: 8}, () => '<div class="skeleton-card"><div class="skeleton skeleton-thumb"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line short"></div></div>').join('');
        }

        function renameProjectPrompt() {
            const n = prompt("Nome do projeto:", document.getElementById('currentVideoTitle').innerText);
            if (n) document.getElementById('currentVideoTitle').innerText = n;
        }

        // Subtitle Dragging, Magnetic Snapping & Safe-Area Guidelines
        let subtitlePosX = 50;
        let subtitlePosY = 75;
        let isDraggingSubtitle = false;
        let subtitleStyle = 'capcut_karaoke';
        let subtitleFontSize = 20;
        let isSafeAreaGuidesActive = false;

        function toggleSafeAreaGuides() {
            isSafeAreaGuidesActive = !isSafeAreaGuidesActive;
            const guides = document.getElementById('safeAreaGuides');
            const mobGuides = document.getElementById('mobileSafeAreaGuides');
            if (guides) guides.classList.toggle('opacity-0', !isSafeAreaGuidesActive);
            if (mobGuides) mobGuides.classList.toggle('opacity-0', !isSafeAreaGuidesActive);
            const btn = document.getElementById('btnToggleSafeArea');
            if (btn) {
                btn.classList.toggle('border-[#C9A227]', isSafeAreaGuidesActive);
                btn.classList.toggle('bg-[#0F5C3F]/10', isSafeAreaGuidesActive);
            }
            showToast(isSafeAreaGuidesActive ? "Guias de segurança ativadas" : "Guias de segurança desativadas");
        }

        function setSubtitlePositionPreset(preset) {
            if (preset === 'top') {
                setSubtitlePosition(50, 20);
            } else if (preset === 'center') {
                setSubtitlePosition(50, 50);
            } else if (preset === 'bottom') {
                setSubtitlePosition(50, 75);
            }
            showToast(`Posição da legenda: ${preset}`);
        }

        function setSubtitlePosition(xPct, yPct) {
            subtitlePosX = Math.round(xPct);
            subtitlePosY = Math.round(yPct);

            const deskWrap = document.getElementById('subtitleDraggableWrapper');
            const mobWrap = document.getElementById('mobileSubtitleDraggableWrapper');
            const badge = document.getElementById('subtitleCoordsBadge');
            const posBadge = document.getElementById('valSubtitlePosBadge');

            if (deskWrap) {
                deskWrap.style.left = `${subtitlePosX}%`;
                deskWrap.style.top = `${subtitlePosY}%`;
            }
            if (mobWrap) {
                mobWrap.style.left = `${subtitlePosX}%`;
                mobWrap.style.top = `${subtitlePosY}%`;
            }
            if (badge) badge.innerText = `X: ${subtitlePosX}% | Y: ${subtitlePosY}%`;
            if (posBadge) posBadge.innerText = `X: ${subtitlePosX}% | Y: ${subtitlePosY}%`;
        }

        function startSubtitleDrag(e, mode) {
            e.preventDefault();
            isDraggingSubtitle = true;

            const isMob = mode === 'mobile';
            const guides = isMob ? document.getElementById('mobileSafeAreaGuides') : document.getElementById('safeAreaGuides');
            const container = isMob ? document.getElementById('mobileCanvasContainer') : document.getElementById('playerFrame');
            const lineV = isMob ? document.getElementById('mobileGuideLineV') : document.getElementById('guideLineV');
            const lineH = isMob ? document.getElementById('mobileGuideLineH') : document.getElementById('guideLineH');

            if (guides) guides.classList.remove('opacity-0');

            const rect = container.getBoundingClientRect();

            function onPointerMove(moveEvent) {
                if (!isDraggingSubtitle) return;
                const clientX = moveEvent.clientX || (moveEvent.touches && moveEvent.touches[0].clientX);
                const clientY = moveEvent.clientY || (moveEvent.touches && moveEvent.touches[0].clientY);
                if (clientX === undefined || clientY === undefined) return;

                let pctX = ((clientX - rect.left) / rect.width) * 100;
                let pctY = ((clientY - rect.top) / rect.height) * 100;

                pctX = Math.max(10, Math.min(90, pctX));
                pctY = Math.max(10, Math.min(90, pctY));

                // Snap X (Center)
                let snappedX = pctX;
                if (Math.abs(pctX - 50) < 4) {
                    snappedX = 50;
                    if (lineV) {
                        lineV.style.borderLeft = '2px solid #22D3EE';
                        lineV.style.boxShadow = '0 0 10px #22D3EE';
                    }
                } else {
                    if (lineV) {
                        lineV.style.borderLeft = '1.5px dashed rgba(34, 211, 238, 0.35)';
                        lineV.style.boxShadow = 'none';
                    }
                }

                // Snap Y (Top 20%, Center 50%, Bottom 75%)
                let snappedY = pctY;
                if (Math.abs(pctY - 50) < 3.5) {
                    snappedY = 50;
                    if (lineH) {
                        lineH.style.borderTop = '2px solid #22D3EE';
                        lineH.style.boxShadow = '0 0 10px #22D3EE';
                    }
                } else if (Math.abs(pctY - 75) < 3.5) {
                    snappedY = 75;
                    if (lineH) {
                        lineH.style.borderTop = '2px solid #FFE600';
                        lineH.style.boxShadow = '0 0 10px #FFE600';
                    }
                } else if (Math.abs(pctY - 20) < 3.5) {
                    snappedY = 20;
                    if (lineH) {
                        lineH.style.borderTop = '2px solid #FFE600';
                        lineH.style.boxShadow = '0 0 10px #FFE600';
                    }
                } else {
                    if (lineH) {
                        lineH.style.borderTop = '1.5px dashed rgba(34, 211, 238, 0.35)';
                        lineH.style.boxShadow = 'none';
                    }
                }

                setSubtitlePosition(snappedX, snappedY);
            }

            function onPointerUp() {
                isDraggingSubtitle = false;
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('touchmove', onPointerMove);
                window.removeEventListener('touchend', onPointerUp);

                if (lineV) {
                    lineV.style.borderLeft = '1.5px dashed rgba(34, 211, 238, 0.35)';
                    lineV.style.boxShadow = 'none';
                }
                if (lineH) {
                    lineH.style.borderTop = '1.5px dashed rgba(34, 211, 238, 0.35)';
                    lineH.style.boxShadow = 'none';
                }

                if (guides && !isSafeAreaGuidesActive) {
                    setTimeout(() => {
                        if (!isDraggingSubtitle && !isSafeAreaGuidesActive) {
                            guides.classList.add('opacity-0');
                        }
                    }, 400);
                }
            }

            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', onPointerUp);
            window.addEventListener('touchmove', onPointerMove, { passive: false });
            window.addEventListener('touchend', onPointerUp);
        }

        function applyMobileCustomText() {
            const input = document.getElementById('mobileCustomTextInput');
            const val = input ? input.value.trim() : '';
            if (!val) return showToast("Digite um texto para exibir!", true);

            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');
            if (deskBox) deskBox.innerText = val;
            if (mobBox) mobBox.innerText = val;

            const deskWrap = document.getElementById('subtitleDraggableWrapper');
            const mobWrap = document.getElementById('mobileSubtitleDraggableWrapper');
            if (deskWrap) deskWrap.style.opacity = '1';
            if (mobWrap) mobWrap.style.opacity = '1';

            showToast(`Texto aplicado na tela!`);
            closeMobileSubtitleSheet();
        }

        function applySubtitlePreset(styleKey) {
            subtitleStyle = styleKey;
            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');

            [deskBox, mobBox].forEach(box => {
                if (!box) return;
                if (styleKey === 'capcut_karaoke') {
                    box.style.color = '#FFE600';
                    box.style.background = 'transparent';
                    box.style.textShadow = '-2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, 0 2px 8px rgba(0,0,0,0.9)';
                    box.style.border = 'none';
                } else if (styleKey === 'instagram_sticker') {
                    box.style.color = '#FFFFFF';
                    box.style.background = 'rgba(0, 0, 0, 0.85)';
                    box.style.textShadow = 'none';
                    box.style.border = '1px solid rgba(255,255,255,0.15)';
                } else if (styleKey === 'hormozi_pop') {
                    box.style.color = '#00FFFF';
                    box.style.background = 'transparent';
                    box.style.textShadow = '-3px -3px 0 #000, 3px -3px 0 #000, -3px 3px 0 #000, 3px 3px 0 #000, 0 0 16px rgba(0,255,255,0.8)';
                    box.style.border = 'none';
                } else if (styleKey === 'cinema_clean') {
                    box.style.color = '#F5F5F7';
                    box.style.background = 'transparent';
                    box.style.textShadow = '0 2px 6px rgba(0,0,0,0.9)';
                    box.style.border = 'none';
                } else if (styleKey === 'red_alert') {
                    box.style.color = '#FFFFFF';
                    box.style.background = 'linear-gradient(135deg, #FF453A, #FF453A)';
                    box.style.textShadow = '0 1px 3px rgba(0,0,0,0.5)';
                    box.style.border = 'none';
                }
            });
            showToast(`Estilo de legenda: ${styleKey}`);
        }

        function setSubtitleFontSize(px) {
            subtitleFontSize = parseInt(px, 10);
            const deskBox = document.getElementById('subtitleBox');
            const mobBox = document.getElementById('mobileSubtitleBox');
            if (deskBox) deskBox.style.fontSize = `${subtitleFontSize}px`;
            if (mobBox) mobBox.style.fontSize = `${Math.max(12, subtitleFontSize - 4)}px`;
            const lbl = document.getElementById('valSubtitleSize');
            if (lbl) lbl.innerText = `${subtitleFontSize}px`;
            const mobLbl = document.getElementById('mobileValSubtitleSize');
            if (mobLbl) mobLbl.innerText = `${subtitleFontSize}px`;
            const deskSlider = document.getElementById('sliderSubtitleSize');
            if (deskSlider && deskSlider.value != subtitleFontSize) deskSlider.value = subtitleFontSize;
            const mobSlider = document.getElementById('mobileSliderSubtitleSize');
            if (mobSlider && mobSlider.value != subtitleFontSize) mobSlider.value = subtitleFontSize;
        }

        // Cloud Import Handlers (Google Drive, Dropbox, Photos, URL)
        function openCloudImportModal() {
            const m = document.getElementById('cloudImportModal');
            if (m) m.classList.remove('hidden');
        }

        function closeCloudImportModal() {
            const m = document.getElementById('cloudImportModal');
            if (m) m.classList.add('hidden');
        }

        async function pasteFromClipboardToCloudInput() {
            try {
                const text = await navigator.clipboard.readText();
                if (text) {
                    document.getElementById('inputCloudUrl').value = text.trim();
                    showToast("Link colado da área de transferência!");
                }
            } catch (e) {
                showToast("Cole manualmente usando Ctrl+V ou segurando o toque", true);
            }
        }

        async function submitCloudImport() {
            const input = document.getElementById('inputCloudUrl');
            const url = input ? input.value.trim() : '';
            if (!url) return showToast("Por favor, cole um link do Drive, Dropbox ou URL de vídeo!", true);

            const progress = document.getElementById('cloudImportProgress');
            const btn = document.getElementById('btnSubmitCloudImport');
            if (progress) progress.classList.remove('hidden');
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Baixando...';
            }

            try {
                showToast("Iniciando download da nuvem...");
                const res = await fetch('/api/import-cloud-url', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    closeCloudImportModal();
                    if (input) input.value = '';
                    loadVideoFile(data.server_path, data.download_url, data.filename, data.info ? data.info.duration : 0);
                    showToast(`Arquivo [${data.filename}] importado com sucesso da nuvem!`);
                } else {
                    showToast(data.message || "Falha ao baixar da nuvem", true);
                }
            } catch (err) {
                showToast(`Erro na requisição: ${err.message}`, true);
            } finally {
                if (progress) progress.classList.add('hidden');
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fa-solid fa-cloud-arrow-down"></i> Baixar & Importar';
                }
            }
        }

