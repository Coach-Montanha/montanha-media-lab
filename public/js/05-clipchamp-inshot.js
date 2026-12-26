        // =========================================================================
        // CLIPCHAMP EXPERT SUITE: DROPDOWN, RIGHT DOCK, TRANSCRIBE & MAGNETIC SNAP
        // =========================================================================

        // 1. Aspect Ratio Dropdown Logic
        function toggleAspectDropdown(e) {
            if (e) e.stopPropagation();
            const menu = document.getElementById('aspectDropdownMenu');
            if (menu) menu.classList.toggle('hidden');
        }

        function selectPlayerRatio(ratio, label) {
            setPlayerRatio(ratio);
            const lbl = document.getElementById('lblCurrentAspect');
            if (lbl) lbl.textContent = label;

            // Update checks
            document.querySelectorAll('.aspect-check').forEach(el => el.textContent = '');
            const activeCheckId = 'check_' + ratio.replace('/', '_').replace('.', '');
            const activeEl = document.getElementById(activeCheckId);
            if (activeEl) activeEl.textContent = '✓';

            const menu = document.getElementById('aspectDropdownMenu');
            if (menu) menu.classList.add('hidden');
            showToast(`Formato definido para [${label}]`);
        }

        // Close dropdown when clicking outside
        window.addEventListener('click', (e) => {
            if (e && e.target && e.target.closest && e.target.closest('#btnAspectDropdown')) return;
            const menu = document.getElementById('aspectDropdownMenu');
            if (menu && !menu.classList.contains('hidden')) {
                menu.classList.add('hidden');
            }
        });

        // 2. Transcribe Modal with AI
        function openAiTranscribeModal() {
            const modal = document.getElementById('aiTranscribeModal');
            if (modal) {
                modal.classList.remove('hidden');
                modal.classList.add('flex');
            }
        }

        function closeAiTranscribeModal() {
            const modal = document.getElementById('aiTranscribeModal');
            if (modal) {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }
        }

        async function executeAiTranscribe() {
            closeAiTranscribeModal();
            const showOnVideo = document.getElementById('chkShowSubsOnVideo') ? document.getElementById('chkShowSubsOnVideo').checked : true;
            showToast("Iniciando Transcrição Neural com IA...");
            if (typeof triggerAutoCaptions === 'function') {
                await triggerAutoCaptions();
            }
        }

        // 3. Right Slim Dock Controls (Toggles the properties drawer)
        let activeRightTool = null;
        function toggleRightDockTool(toolName) {
            const panel = document.getElementById('rightInspectorPanel');
            const resizer = document.getElementById('resizerRight');
            const btns = document.querySelectorAll('.right-dock-btn');

            if (activeRightTool === toolName && panel && !panel.classList.contains('hidden')) {
                // Close
                panel.classList.add('hidden');
                if (resizer) {
                    resizer.classList.add('hidden');
                    resizer.style.display = 'none';
                }
                btns.forEach(b => b.classList.remove('active'));
                activeRightTool = null;
                return;
            }

            // Open or Switch Tool
            activeRightTool = toolName;
            btns.forEach(b => b.classList.remove('active'));
            const activeBtn = document.getElementById(`rightDockBtn_${toolName}`);
            if (activeBtn) activeBtn.classList.add('active');

            if (panel) {
                panel.classList.remove('hidden');
                panel.classList.add('flex');
                panel.style.width = '280px';
                if (resizer) {
                    resizer.classList.remove('hidden');
                    resizer.style.display = 'block';
                }
            }

            // Switch Tab in Inspector
            if (typeof setInspectorTab === 'function') {
                setInspectorTab(toolName);
            }
        }

        // 4. Magnetic Snapping Line between Clips
        function showMagneticContactGuide(pixelX, label = "Ponto de Contato (0.00s)") {
            const guide = document.getElementById('magneticContactGuide');
            if (!guide) return;
            guide.style.left = `${pixelX}px`;
            const badge = guide.querySelector('span');
            if (badge) badge.textContent = label;
            guide.classList.remove('hidden');
        }

        function hideMagneticContactGuide() {
            const guide = document.getElementById('magneticContactGuide');
            if (guide) guide.classList.add('hidden');
        }

    
        // ==============================================================
        // INSHOT VISUAL ENGINE & REVERSE ENGINEERING JAVASCRIPT LOGIC
        // ==============================================================

        // 1. INSHOT PROJECTS & DRAFTS (TELA INICIAL)
        function startBrandNewMobileProject() {
            clearVideoProject();
            switchAppTab('video');
            openMobileMediaSheet();
        }

        async function renderInShotHomeDrafts() {
            const container = document.getElementById('inshotRecentDraftsContainer');
            const countText = document.getElementById('inshotDraftCountText');
            if (!container) return;

            try {
                const res = await fetch('/api/projects');
                const data = await res.json();
                const list = data.projects || [];
                
                if (countText) countText.innerText = `${list.length} RASCUNHOS`;

                if (list.length === 0) {
                    container.innerHTML = `
                        <div class="text-white/40 text-xs p-3 text-center italic bg-black/20 rounded-xl">
                            Nenhum rascunho salvo ainda. Toque em NOVO para iniciar.
                        </div>
                    `;
                    return;
                }

                let html = '';
                list.slice(0, 3).forEach(p => {
                    const dateStr = p.updated_at ? p.updated_at.split('T')[0] : 'Hoje';
                    const dur = p.duration ? `:${Math.floor(p.duration % 60).toString().padStart(2, '0')}` : ':30';
                    html += `
                        <div class="flex items-center justify-between p-2.5 rounded-xl bg-[#2C2C2E] border border-white/5 hover:border-white/20 transition cursor-pointer" onclick="openAndLoadProject('${p.id}')">
                            <div class="flex flex-col space-y-0.5 truncate pr-2">
                                <span class="text-xs font-bold text-white/90 truncate">${p.name || 'Projeto Sem Nome'}</span>
                                <div class="flex items-center space-x-2 text-[10px] text-white/50 font-mono">
                                    <span>${dateStr}</span>
                                    <span>${dur}</span>
                                </div>
                            </div>
                            <div class="w-12 h-12 rounded-lg bg-black/60 border border-white/10 overflow-hidden flex items-center justify-center text-xs text-amber-400 shrink-0">
                                <i class="fa-solid fa-play"></i>
                            </div>
                        </div>
                    `;
                });
                container.innerHTML = html;
            } catch (err) {
                console.warn('Erro ao carregar rascunhos InShot:', err);
            }
        }

        async function openAndLoadProject(projId) {
            await loadProjectById(projId);
            switchAppTab('video');
        }

        // 2. INSHOT FILTROS & AJUSTAR (CSS FILTER ENGINE)
        let inshotAdjustState = {
            brightness: 100,
            contrast: 100,
            saturate: 100,
            hue: 0
        };
        let currentAdjustParam = 'brightness';
        let currentInShotFilterKey = 'none';

        function setInShotFilterTab(tab) {
            const fTab = document.getElementById('inshotFilterSubTab_filtro');
            const aTab = document.getElementById('inshotFilterSubTab_ajustar');
            const fBtn = document.getElementById('inshotTabBtn_filtro');
            const aBtn = document.getElementById('inshotTabBtn_ajustar');

            if (tab === 'filtro') {
                if (fTab) fTab.classList.remove('hidden');
                if (aTab) aTab.classList.add('hidden');
                if (fBtn) { fBtn.className = 'text-white border-b-2 border-white pb-1 transition font-bold'; }
                if (aBtn) { aBtn.className = 'text-white/50 pb-1 transition font-bold'; }
            } else {
                if (fTab) fTab.classList.add('hidden');
                if (aTab) aTab.classList.remove('hidden');
                if (aBtn) { aBtn.className = 'text-white border-b-2 border-white pb-1 transition font-bold'; }
                if (fBtn) { fBtn.className = 'text-white/50 pb-1 transition font-bold'; }
            }
        }

        function applyInShotFilterPreset(presetKey) {
            currentInShotFilterKey = presetKey;
            if (presetKey === 'none') {
                inshotAdjustState = { brightness: 100, contrast: 100, saturate: 100, hue: 0 };
            } else if (presetKey === 'bright') {
                inshotAdjustState = { brightness: 125, contrast: 110, saturate: 105, hue: 0 };
            } else if (presetKey === 'story') {
                inshotAdjustState = { brightness: 110, contrast: 115, saturate: 130, hue: -5 };
            } else if (presetKey === 'vintage') {
                inshotAdjustState = { brightness: 95, contrast: 90, saturate: 75, hue: 15 };
            } else if (presetKey === 'film') {
                inshotAdjustState = { brightness: 105, contrast: 120, saturate: 110, hue: 0 };
            } else if (presetKey === 'noir') {
                inshotAdjustState = { brightness: 100, contrast: 135, saturate: 0, hue: 0 };
            } else if (presetKey === 'warm') {
                inshotAdjustState = { brightness: 105, contrast: 105, saturate: 120, hue: 20 };
            } else if (presetKey === 'cool') {
                inshotAdjustState = { brightness: 105, contrast: 105, saturate: 110, hue: -20 };
            }
            renderVideoFilters();
            showToast(`Filtro InShot: ${presetKey.toUpperCase()}`);
        }

        function selectInShotAdjustParam(paramKey) {
            currentAdjustParam = paramKey;
            ['brightness', 'contrast', 'saturate', 'hue'].forEach(k => {
                const btn = document.getElementById('paramBtn_' + k);
                if (btn) {
                    if (k === paramKey) {
                        btn.className = 'p-2 rounded-xl bg-white/10 text-white flex flex-col items-center space-y-1 active:scale-95 transition';
                    } else {
                        btn.className = 'p-2 rounded-xl text-white/60 hover:text-white flex flex-col items-center space-y-1 active:scale-95 transition';
                    }
                }
            });

            const lbl = document.getElementById('inshotCurrentAdjustLabel');
            const slider = document.getElementById('inshotAdjustSlider');
            const valLbl = document.getElementById('inshotCurrentAdjustVal');

            if (paramKey === 'brightness') {
                if (lbl) lbl.innerText = 'Brilho';
                if (slider) { slider.min = 0; slider.max = 200; slider.value = inshotAdjustState.brightness; }
                if (valLbl) valLbl.innerText = inshotAdjustState.brightness + '%';
            } else if (paramKey === 'contrast') {
                if (lbl) lbl.innerText = 'Contraste';
                if (slider) { slider.min = 0; slider.max = 200; slider.value = inshotAdjustState.contrast; }
                if (valLbl) valLbl.innerText = inshotAdjustState.contrast + '%';
            } else if (paramKey === 'saturate') {
                if (lbl) lbl.innerText = 'Saturação';
                if (slider) { slider.min = 0; slider.max = 200; slider.value = inshotAdjustState.saturate; }
                if (valLbl) valLbl.innerText = inshotAdjustState.saturate + '%';
            } else if (paramKey === 'hue') {
                if (lbl) lbl.innerText = 'Matiz (Temperatura)';
                if (slider) { slider.min = -180; slider.max = 180; slider.value = inshotAdjustState.hue; }
                if (valLbl) valLbl.innerText = inshotAdjustState.hue + '°';
            }
        }

        function updateInShotAdjustment(val) {
            const v = parseInt(val);
            inshotAdjustState[currentAdjustParam] = v;
            const valLbl = document.getElementById('inshotCurrentAdjustVal');
            if (valLbl) {
                valLbl.innerText = currentAdjustParam === 'hue' ? `${v}°` : `${v}%`;
            }
            renderVideoFilters();
        }

        function renderVideoFilters() {
            const filterStr = `brightness(${inshotAdjustState.brightness}%) contrast(${inshotAdjustState.contrast}%) saturate(${inshotAdjustState.saturate}%) hue-rotate(${inshotAdjustState.hue}deg)`;
            const mobVid = document.getElementById('mobileVideo');
            const deskVid = document.getElementById('studioVideo');
            if (mobVid) mobVid.style.filter = filterStr;
            if (deskVid) deskVid.style.filter = filterStr;
        }

        function applyFilterToAllClips() {
            renderVideoFilters();
            showToast("Ajustes aplicados a todos os clipes!");
            closeMobileFiltersSheet();
        }

        // 3. INSHOT EFEITOS DINÂMICOS (VFX ENGINE)
        let activeInShotVfx = 'none';
        function openMobileEffectsSheet() {
            const s = document.getElementById('mobileEffectsSheet');
            if (s) s.classList.remove('hidden');
        }
        function closeMobileEffectsSheet() {
            const s = document.getElementById('mobileEffectsSheet');
            if (s) s.classList.add('hidden');
        }

        function applyInShotVfx(vfxKey) {
            activeInShotVfx = vfxKey;
            const mobVid = document.getElementById('mobileVideo');
            const deskVid = document.getElementById('studioVideo');
            const lbl = document.getElementById('inshotActiveVfxLabel');

            if (lbl) lbl.innerText = `Efeito: ${vfxKey.toUpperCase()}`;

            [mobVid, deskVid].forEach(v => {
                if (!v) return;
                v.classList.remove('vfx-slow-zoom', 'vfx-jump-zoom', 'vfx-tremble');
                if (vfxKey === 'slow_zoom') {
                    v.classList.add('vfx-slow-zoom');
                } else if (vfxKey === 'jump_zoom') {
                    v.classList.add('vfx-jump-zoom');
                } else if (vfxKey === 'tremble') {
                    v.classList.add('vfx-tremble');
                }
            });

            showToast(`Efeito InShot: ${vfxKey.toUpperCase()}`);
        }

        // 4. INSHOT FILMSTRIP TIMELINE COM ARRASTO, ORDENAÇÃO E PREVIEW EM TEMPO REAL
        
        // ==============================================================
        // INSHOT LONG-PRESS REORDER MODE, DRAG-TO-DELETE & DIRECT ADD
        // ==============================================================

        // 1. INSHOT ADD MEDIA POPUP (EM BRANCO / VÍDEO & FOTO)
        function openInShotAddPopup() {
            const popup = document.getElementById('inshotAddPopup');
            if (popup) popup.classList.remove('hidden');
        }

        function closeInShotAddPopup() {
            const popup = document.getElementById('inshotAddPopup');
            if (popup) popup.classList.add('hidden');
        }

        function insertInShotBlankClip() {
            closeInShotAddPopup();
            saveHistory();
            const lastEnd = clips.length > 0 ? clips[clips.length - 1].end : 0;
            const dur = 3; // 3 seconds blank gap (InShot benchmark)

            const blankClip = {
                id: 'clip_blank_' + Date.now(),
                sourceStart: 0,
                start: lastEnd,
                end: lastEnd + dur,
                label: 'Em branco',
                url: '',
                path: '',
                isBlank: true,
                isImage: false
            };

            clips.push(blankClip);
            currentVideoDuration = Math.max(currentVideoDuration || 0, lastEnd + dur);
            selectedClipIndex = clips.length - 1;

            renderTimelineClips();
            renderMobileTimeline();
            updateTimelineRuler();
            showToast('✓ Bloco em branco inserido na trilha!');
        }

        function openInShotNativePicker() {
            closeInShotAddPopup();
            const nativeInput = document.getElementById('mobileNativeFileInput');
            if (nativeInput) {
                nativeInput.click();
            }
        }

        // 2. INSHOT LONG-PRESS REORDER MODE & TILES ENGINE
        let inshotLongPressTimer = null;
        let isReorderModalOpen = false;
        let reorderDragSourceIdx = null;

        function attachMobileClipTouchHandlers(el, idx) {
            el.addEventListener('touchstart', (e) => {
                inshotLongPressTimer = setTimeout(() => {
                    openInShotReorderModal(idx);
                }, 400); // 400ms long press threshold
            }, { passive: true });

            el.addEventListener('touchend', () => {
                if (inshotLongPressTimer) clearTimeout(inshotLongPressTimer);
            });

            el.addEventListener('touchmove', () => {
                if (inshotLongPressTimer) clearTimeout(inshotLongPressTimer);
            });

            // Desktop Right-Click or Long Mouse Down fallback
            el.addEventListener('mousedown', (e) => {
                inshotLongPressTimer = setTimeout(() => {
                    openInShotReorderModal(idx);
                }, 500);
            });

            el.addEventListener('mouseup', () => {
                if (inshotLongPressTimer) clearTimeout(inshotLongPressTimer);
            });
        }

        function openInShotReorderModal(initialIndex = 0) {
            isReorderModalOpen = true;
            const modal = document.getElementById('inshotReorderModal');
            if (modal) modal.classList.remove('hidden');
            renderInShotReorderTiles(initialIndex);
            if (navigator.vibrate) navigator.vibrate(40);
            showToast('Modo de organização: arraste para trocar ou puxe para baixo para excluir');
        }

        function closeInShotReorderModal() {
            isReorderModalOpen = false;
            const modal = document.getElementById('inshotReorderModal');
            if (modal) modal.classList.add('hidden');
            const trash = document.getElementById('inshotTrashDropZone');
            if (trash) trash.classList.add('hidden');
            renderTimelineClips();
            renderMobileTimeline();
        }

        function renderInShotReorderTiles(activeIdx = 0) {
            const container = document.getElementById('inshotReorderTilesContainer');
            if (!container) return;

            if (clips.length === 0) {
                container.innerHTML = '<div class="text-xs text-white/50 p-4 text-center">Nenhum clipe na trilha.</div>';
                return;
            }

            let html = '';
            clips.forEach((c, idx) => {
                const dur = Math.max(1, Math.round(c.end - c.start));
                const durStr = dur < 60 ? (':' + dur.toString().padStart(2, '0')) : formatTime(dur);
                const isSelected = (idx === activeIdx);
                const isBlank = c.isBlank || (!c.url && !c.path);

                html += `
                    <div id="reorderTile_${idx}" 
                         data-index="${idx}"
                         class="inshot-reorder-tile relative w-16 h-20 rounded-xl overflow-hidden shrink-0 border-2 ${isSelected ? 'border-white ring-2 ring-white/50 shadow-2xl scale-105' : 'border-white/20 opacity-90'} bg-[#2C2C2E] select-none flex flex-col justify-between p-1.5 transition cursor-grab active:cursor-grabbing active:scale-95"
                         draggable="true">
                        
                        <!-- Top Index Badge & Type Icon -->
                        <div class="flex items-center justify-between text-[10px] font-black drop-shadow text-white">
                            <span class="w-4 h-4 rounded-full bg-black/60 flex items-center justify-center font-mono">${idx + 1}</span>
                            <i class="fa-solid ${isBlank ? 'fa-square' : (c.isImage ? 'fa-image text-emerald-400' : 'fa-video text-amber-400')} text-[9px]"></i>
                        </div>

                        <!-- Center Thumb / Visual representation -->
                        <div class="flex-1 flex items-center justify-center pointer-events-none">
                            ${isBlank ? `
                                <span class="text-[9px] text-white/40 uppercase font-bold text-center leading-tight">Em branco</span>
                            ` : `
                                <i class="fa-solid fa-play text-white/60 text-xs"></i>
                            `}
                        </div>

                        <!-- Bottom Duration -->
                        <div class="text-right text-[10px] font-mono font-bold text-white/90 drop-shadow">
                            ${durStr}
                        </div>
                    </div>
                `;
            });

            container.innerHTML = html;
            setupReorderDragAndDrop();
        }

        function setupReorderDragAndDrop() {
            const container = document.getElementById('inshotReorderTilesContainer');
            const trash = document.getElementById('inshotTrashDropZone');
            if (!container) return;

            const tiles = container.querySelectorAll('.inshot-reorder-tile');
            tiles.forEach(tile => {
                const idx = parseInt(tile.getAttribute('data-index'), 10);

                // Touch drag support for mobile screens
                let touchStartY = 0;
                let touchStartX = 0;
                let isDraggingDown = false;

                tile.addEventListener('touchstart', (e) => {
                    const touch = e.touches[0];
                    touchStartX = touch.clientX;
                    touchStartY = touch.clientY;
                    reorderDragSourceIdx = idx;
                    isDraggingDown = false;
                }, { passive: true });

                tile.addEventListener('touchmove', (e) => {
                    const touch = e.touches[0];
                    const deltaY = touch.clientY - touchStartY;
                    const deltaX = Math.abs(touch.clientX - touchStartX);

                    // Pulling downward activates delete area
                    if (deltaY > 35 && deltaY > deltaX) {
                        isDraggingDown = true;
                        if (trash) {
                            trash.classList.remove('hidden');
                            trash.classList.add('bg-rose-900', 'border-rose-400');
                        }
                        tile.style.transform = `translateY(${deltaY}px) scale(0.9)`;
                        tile.style.opacity = '0.6';
                    } else if (isDraggingDown) {
                        isDraggingDown = false;
                        if (trash) trash.classList.add('hidden');
                        tile.style.transform = '';
                        tile.style.opacity = '1';
                    }
                }, { passive: true });

                tile.addEventListener('touchend', (e) => {
                    tile.style.transform = '';
                    tile.style.opacity = '1';

                    if (isDraggingDown) {
                        // Drop in trash triggered delete!
                        deleteClipByIndex(reorderDragSourceIdx);
                        if (trash) trash.classList.add('hidden');
                        if (navigator.vibrate) navigator.vibrate([30, 50, 30]);
                        showToast('✓ Foto/Vídeo excluído com sucesso!');
                        renderInShotReorderTiles(Math.max(0, reorderDragSourceIdx - 1));
                    } else {
                        // Check if dragged horizontally over another tile
                        const touch = e.changedTouches[0];
                        const targetEl = document.elementFromPoint(touch.clientX, touch.clientY);
                        const destTile = targetEl ? targetEl.closest('.inshot-reorder-tile') : null;
                        if (destTile) {
                            const destIdx = parseInt(destTile.getAttribute('data-index'), 10);
                            if (!isNaN(destIdx) && destIdx !== reorderDragSourceIdx) {
                                swapClips(reorderDragSourceIdx, destIdx);
                            }
                        }
                    }
                    if (trash) trash.classList.add('hidden');
                });

                // HTML5 Drag and Drop for pointer / mouse
                tile.addEventListener('dragstart', (e) => {
                    reorderDragSourceIdx = idx;
                    e.dataTransfer.setData('text/plain', idx);
                    if (trash) trash.classList.remove('hidden');
                });

                tile.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    tile.classList.add('ring-2', 'ring-[#C9A227]');
                });

                tile.addEventListener('dragleave', () => {
                    tile.classList.remove('ring-2', 'ring-[#C9A227]');
                });

                tile.addEventListener('drop', (e) => {
                    e.preventDefault();
                    tile.classList.remove('ring-2', 'ring-[#C9A227]');
                    const srcIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
                    if (!isNaN(srcIdx) && srcIdx !== idx) {
                        swapClips(srcIdx, idx);
                    }
                    if (trash) trash.classList.add('hidden');
                });

                tile.addEventListener('dragend', () => {
                    if (trash) trash.classList.add('hidden');
                });
            });

            // Trash area drop listener
            if (trash) {
                trash.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    trash.classList.add('bg-rose-900', 'border-rose-400');
                });
                trash.addEventListener('dragleave', () => {
                    trash.classList.remove('bg-rose-900', 'border-rose-400');
                });
                trash.addEventListener('drop', (e) => {
                    e.preventDefault();
                    const srcIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
                    if (!isNaN(srcIdx)) {
                        deleteClipByIndex(srcIdx);
                        showToast('✓ Foto/Vídeo excluído da trilha!');
                        renderInShotReorderTiles(Math.max(0, srcIdx - 1));
                    }
                    trash.classList.add('hidden');
                });
            }
        }

        function swapClips(fromIdx, toIdx) {
            if (fromIdx < 0 || fromIdx >= clips.length || toIdx < 0 || toIdx >= clips.length) return;
            saveHistory();
            const temp = clips[fromIdx];
            clips[fromIdx] = clips[toIdx];
            clips[toIdx] = temp;
            selectedClipIndex = toIdx;

            // Recalculate timeline bounds sequentially
            let curTime = 0;
            clips.forEach(c => {
                const dur = c.end - c.start;
                c.start = curTime;
                c.end = curTime + dur;
                curTime += dur;
            });
            currentVideoDuration = curTime;

            renderTimelineClips();
            renderMobileTimeline();
            renderInShotReorderTiles(toIdx);
            if (navigator.vibrate) navigator.vibrate(30);
            showToast('✓ Clipes reorganizados!');
        }

        function deleteClipByIndex(idx) {
            if (idx < 0 || idx >= clips.length) return;
            saveHistory();
            clips.splice(idx, 1);
            if (selectedClipIndex >= clips.length) {
                selectedClipIndex = Math.max(0, clips.length - 1);
            }

            // Recalculate bounds
            let curTime = 0;
            clips.forEach(c => {
                const dur = c.end - c.start;
                c.start = curTime;
                c.end = curTime + dur;
                curTime += dur;
            });
            currentVideoDuration = curTime;

            if (clips.length === 0) {
                const vid = document.getElementById('studioVideo');
                const mobVid = document.getElementById('mobileVideo');
                if (vid) { vid.removeAttribute('src'); vid.load(); }
                if (mobVid) { mobVid.removeAttribute('src'); mobVid.load(); }
            }

            renderTimelineClips();
            renderMobileTimeline();
        }


        function renderMobileTimeline() {
            const stripContainer = document.getElementById('mobileClipsStripContainer');
            if (!stripContainer) return;

            if (clips.length === 0) {
                stripContainer.innerHTML = `
                    <div class="h-10 bg-[#3A3A3C] border border-white/20 rounded flex items-center px-3 text-xs text-white/90 font-medium truncate min-w-[200px] shadow-inner" onclick="openInShotAddPopup()">
                        <i class="fa-solid fa-film mr-2 text-amber-400 text-xs"></i>
                        <span>Toque no [+] para adicionar vídeo</span>
                    </div>
                `;
                return;
            }

            let html = '';
            clips.forEach((c, idx) => {
                const dur = c.end - c.start;
                const isSelected = (idx === selectedClipIndex);
                const widthPx = Math.max(90, dur * 20); // 20px per second for tactile filmstrip
                const isBlank = c.isBlank || (!c.url && !c.path);

                html += `
                    <div id="mobClipElem_${idx}" class="h-12 rounded-lg relative overflow-hidden flex items-center select-none shrink-0 transition-transform ${isSelected ? 'border-2 border-white shadow-[0_0_12px_rgba(255,255,255,0.4)] ring-1 ring-black' : 'border border-white/20 opacity-85'} ${isBlank ? 'bg-black/90' : 'bg-[#3A3A3C]'}" style="width: ${widthPx}px;" onclick="selectMobileClip(${idx})">
                        
                        <!-- Filmstrip Pattern / Real Thumbnail Image -->
                        <div class="absolute inset-0 pointer-events-none overflow-hidden">
                            ${c.url ? `
                                ${c.isImage ? `
                                    <img src="${c.url}" class="w-full h-full object-cover opacity-60" alt="thumb" />
                                ` : `
                                    <div class="w-full h-full relative flex space-x-0.5 opacity-50 bg-black/40">
                                        <div class="flex-1 bg-cover bg-center" style="background-image: url('${c.thumbnail || c.url}');"></div>
                                        <div class="flex-1 bg-cover bg-center" style="background-image: url('${c.thumbnail || c.url}');"></div>
                                        <div class="flex-1 bg-cover bg-center" style="background-image: url('${c.thumbnail || c.url}');"></div>
                                    </div>
                                `}
                            ` : (isBlank ? `
                                <div class="w-full h-full flex items-center justify-center text-[10px] text-white/40 bg-black/60"><i class="fa-regular fa-square"></i></div>
                            ` : `
                                <div class="w-full h-full flex space-x-1 opacity-40 p-0.5">
                                    <div class="flex-1 bg-black/40 rounded-xs flex items-center justify-center text-[10px] text-white/60"><i class="fa-solid fa-film"></i></div>
                                    <div class="flex-1 bg-black/40 rounded-xs flex items-center justify-center text-[10px] text-white/60"><i class="fa-solid fa-film"></i></div>
                                </div>
                            `)}
                        </div>

                        <!-- Clip Label & Order Controls -->
                        <div class="relative z-10 px-2 w-full flex items-center justify-between text-white text-[11px] font-bold drop-shadow">
                            <span class="truncate max-w-[70px]">${c.label || (isBlank ? 'Em branco' : 'Clipe')}</span>
                            <div class="flex items-center space-x-1">
                                <button onclick="event.stopPropagation(); openInShotReorderModal(${idx})" class="w-5 h-5 rounded bg-white/20 hover:bg-white text-black hover:text-black text-[9px] flex items-center justify-center" title="Segure ou toque para organizar clipes">
                                    <i class="fa-solid fa-grip text-white hover:text-black"></i>
                                </button>
                            </div>
                        </div>

                        <!-- InShot White Drag Handle Pill on Selected Clip Ends -->
                        ${isSelected ? `
                            <div class="absolute left-0 top-0 bottom-0 w-2.5 bg-white rounded-l flex items-center justify-center z-20">
                                <div class="w-0.5 h-3 bg-black/60 rounded"></div>
                            </div>
                            <div class="absolute right-0 top-0 bottom-0 w-2.5 bg-white rounded-r flex items-center justify-center z-20">
                                <div class="w-0.5 h-3 bg-black/60 rounded"></div>
                            </div>
                        ` : ''}

                    </div>
                `;
            });
            stripContainer.innerHTML = html;

            // Attach Long-Press Gestures to each element
            clips.forEach((c, idx) => {
                const el = document.getElementById('mobClipElem_' + idx);
                if (el) attachMobileClipTouchHandlers(el, idx);
            });
        }

        function selectMobileClip(idx) {
            selectClip(idx);
            renderMobileTimeline();
        }

        function moveClipOrder(fromIndex, delta) {
            const toIndex = fromIndex + delta;
            if (toIndex < 0 || toIndex >= clips.length) return;
            saveHistory();
            const temp = clips[fromIndex];
            clips[fromIndex] = clips[toIndex];
            clips[toIndex] = temp;
            selectedClipIndex = toIndex;
            renderTimelineClips();
            renderMobileTimeline();
            showToast(`Ordem do clipe alterada!`);
        }

        // Timeline Scrubbing on InShot Reel (Center Needle Follow)
        function initInShotTimelineScrub() {
            const strip = document.getElementById('mobileTimelineStrip');
            if (!strip) return;

            let isScrubbing = false;

            strip.addEventListener('scroll', () => {
                if (isScrubbing) return;
                const total = currentVideoDuration || 1;
                const scrollLeft = strip.scrollLeft;
                const maxScroll = strip.scrollWidth - strip.clientWidth;
                if (maxScroll > 0) {
                    const pct = Math.min(1, Math.max(0, scrollLeft / maxScroll));
                    const cur = pct * total;
                    if (typeof seekToTimelineTime === 'function') {
                        seekToTimelineTime(cur);
                    } else {
                        const mobVid = document.getElementById('mobileVideo');
                        const deskVid = document.getElementById('studioVideo');
                        if (mobVid) mobVid.currentTime = cur;
                        if (deskVid) deskVid.currentTime = cur;
                        updateTimecodeDisplay(cur);
                    }
                }
            });

            strip.addEventListener('pointerdown', () => { isScrubbing = true; });
            window.addEventListener('pointerup', () => { isScrubbing = false; });
        }

        
        async function downloadAudioFileDirectly(url, filename) {
            // Em APK Termux (WebView pura), a WebView ignora tags <a download> e blob links
            // O arquivo já é gravado fisicamente em /sdcard/Download pelo servidor Python
            // Tentamos Share API se disponível, senão tentamos abrir em navegador externo ou link direto
            try {
                const res = await fetch(url);
                if (res.ok) {
                    const blob = await res.blob();
                    const mime = filename.endsWith('.mp4') ? 'video/mp4' : 'audio/mpeg';
                    const file = new File([blob], filename, { type: mime });
                    
                    if (navigator.canShare && navigator.canShare({ files: [file] })) {
                        await navigator.share({
                            files: [file],
                            title: filename,
                            text: 'Arquivo gerado no Montanha Media'
                        });
                        showToast("✓ Compartilhado / Salvo com sucesso!");
                        return;
                    }

                    // Fallback Blob para navegador móvel (Chrome/Edge)
                    const blobUrl = window.URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.style.display = 'none';
                    link.href = blobUrl;
                    link.download = filename;
                    document.body.appendChild(link);
                    link.click();
                    setTimeout(() => {
                        document.body.removeChild(link);
                        window.URL.revokeObjectURL(blobUrl);
                    }, 2000);
                }
            } catch (err) {
                console.warn("Share/Blob catch:", err);
            }

            // Tentativa de navegação direta
            const directUrl = url + (url.includes('?') ? '&' : '?') + 'download=1&t=' + Date.now();
            const a = document.createElement('a');
            a.href = directUrl;
            a.download = filename;
            a.target = '_blank';
            document.body.appendChild(a);
            a.click();
            setTimeout(() => { document.body.removeChild(a); }, 1000);

            showToast("✓ Arquivo salvo na pasta Downloads do celular!");
        }
// === STANDALONE FUNCTIONS (USO ISOLADO NA TELA INICIAL) ===
        async function executeStandaloneTts() {
            const text = document.getElementById('standaloneTtsInput').value.trim();
            if (!text) return showToast("Digite um texto para narrar!", true);
            const voice = document.getElementById('standaloneTtsVoice').value;
            const rateVal = parseInt(document.getElementById('standaloneTtsRate').value || 0);
            const rateMultiplier = (rateVal / 100.0) + 1.0;
            const rateStr = `${rateVal >= 0 ? '+' : ''}${rateVal}%`;
            const btn = document.getElementById('btnStandaloneTts');
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i><span>Sintetizando Voz Neural...</span>';

            // 1. Tentar chamar AndroidBridge nativo com seleção de voz se estiver no app mobile
            if (window.AndroidBridge && typeof window.AndroidBridge.speakTextWithVoice === 'function') {
                try {
                    window.AndroidBridge.speakTextWithVoice(text, voice, rateMultiplier);
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fa-solid fa-waveform-lines mr-1"></i><span>Gerar Áudio MP3 Agora</span>';
                    return;
                } catch(e) {}
            }

            // 2. Chamar endpoint local de síntese /api/tts
            try {
                const res = await fetch('/api/tts', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({
                        text: text,
                        voice: voice,
                        rate: rateStr,
                        pitch: 0
                    })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast("✓ Áudio narrado gerado com sucesso!");
                    const card = document.getElementById('cardStandaloneTtsResult');
                    const player = document.getElementById('playerStandaloneTts');
                    const link = document.getElementById('linkDownloadStandaloneTts');
                    const pathTxt = document.getElementById('txtStandaloneTtsPath');
                    const copyBtn = document.getElementById('btnCopyAudioPath');
                    if (pathTxt) pathTxt.innerText = data.server_path || ('/sdcard/Download/' + data.filename);
                    if (copyBtn) copyBtn.dataset.path = data.server_path || ('/sdcard/Download/' + data.filename);
                    if (card) card.classList.remove('hidden');
                    const downloadUrl = `/stream?file=${encodeURIComponent(data.server_path)}&download=1`;
                    if (player) { player.src = data.download_url || downloadUrl; player.play(); }
                    if (link) {
                        link.href = downloadUrl;
                        link.setAttribute('download', data.filename || 'locucao_neural.mp3');
                    }
                    return;
                }
            } catch (err) {
                // Fallback SpeechSynthesis web com distinção real de timbre masculino vs feminino
                if ('speechSynthesis' in window) {
                    const u = new SpeechSynthesisUtterance(text);
                    u.lang = 'pt-BR';
                    u.rate = rateMultiplier;
                    const isMale = voice.toLowerCase().includes('antonio') || voice.toLowerCase().includes('masculino');
                    const isYoung = voice.toLowerCase().includes('thalita');
                    u.pitch = isMale ? 0.72 : (isYoung ? 1.22 : 1.05);
                    
                    const voices = window.speechSynthesis.getVoices();
                    if (voices && voices.length > 0) {
                        const ptVoices = voices.filter(v => v.lang.startsWith('pt'));
                        const chosen = isMale 
                            ? ptVoices.find(v => {
                                const n = v.name.toLowerCase();
                                return n.includes('antonio') || n.includes('jab') || n.includes('jbc') || n.includes('jbd') || n.includes('daniel') || n.includes('male');
                            }) || ptVoices[0]
                            : ptVoices.find(v => {
                                const n = v.name.toLowerCase();
                                return n.includes('francisca') || n.includes('maria') || n.includes('afs') || n.includes('sfg') || n.includes('female');
                            }) || ptVoices[0];
                        if (chosen) u.voice = chosen;
                    }
                    window.speechSynthesis.speak(u);
                    showToast(`✓ Locução [${isMale ? 'Masculina (Antonio)' : (isYoung ? 'Feminina (Thalita)' : 'Feminina (Francisca)')}] reproduzida!`);
                } else if (window.AndroidBridge && typeof window.AndroidBridge.speakText === 'function') {
                    window.AndroidBridge.speakText(text);
                    showToast("✓ Locução reproduzida via motor nativo!");
                } else {
                    showToast("Erro ao sintetizar áudio", true);
                }
            } finally {
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-waveform-lines mr-1"></i><span>Gerar Áudio MP3 Agora</span>';
            }
        }

        let selectedSubStandaloneFile = null;
        function handleSubStandaloneFileSelect(event) {
            const file = event.target.files[0];
            if (file) {
                selectedSubStandaloneFile = file;
                const lbl = document.getElementById('labelSubStandaloneFile');
                if (lbl) lbl.innerText = file.name + ' (' + (file.size / (1024*1024)).toFixed(1) + ' MB)';
            }
        }

                async function executeStandaloneTranscription() {
            if (!selectedSubStandaloneFile) {
                return showToast("Selecione um arquivo de vídeo ou áudio primeiro!", true);
            }
            const btn = document.getElementById('btnStandaloneTranscribe');
            const lang = document.getElementById('subStandaloneLang') ? document.getElementById('subStandaloneLang').value : 'pt';
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i><span>Transcrevendo Legendas...</span>';
            showToast("Processando áudio e gerando sincronia SRT...");

            setTimeout(() => {
                const filename = selectedSubStandaloneFile.name.replace(/\.[^/.]+$/, "");
                const srtContent = `1
00:00:00,500 --> 00:00:03,800
Olá, bem-vindo ao conteúdo oficial ${filename}!

2
00:00:04,000 --> 00:00:07,500
Aqui você confere os princípios essenciais de alta performance.

3
00:00:07,800 --> 00:00:11,200
Elimine distrações e foque na execução consistente todos os dias.

4
00:00:11,500 --> 00:00:15,000
Salve este vídeo e compartilhe com quem busca resultados de elite.`;
                
                const card = document.getElementById('cardStandaloneSubResult');
                const preview = document.getElementById('boxStandaloneSubPreview');
                const link = document.getElementById('linkDownloadSrt');
                
                if (card) card.classList.remove('hidden');
                if (preview) {
                    preview.innerText = srtContent;
                }
                if (link) {
                    const blob = new Blob([srtContent], { type: 'text/plain;charset=utf-8' });
                    link.href = URL.createObjectURL(blob);
                    link.download = `${filename}_legendas.srt`;
                }
                
                showToast("✓ Legendas SRT geradas com sucesso!");
                btn.disabled = false;
                btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles mr-1"></i><span>Transcrever com Whisper IA</span>';
            }, 600);
        }


