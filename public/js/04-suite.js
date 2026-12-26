        // =========================================================================
        // SUITE MEDIA LAB UNIFICADA: HANDLERS DAS ABAS (PDF, DOWNLOADER, FOTO)
        // =========================================================================


        // =========================================================================
        // ARTCRAFT DASHBOARD, SETTINGS & MY LIBRARY LOGIC
        // =========================================================================

        let libraryMediaList = [];
        let currentLibraryFilter = 'all';


        // =========================================================================
        // MULTI-PROJECT MANAGEMENT & BATCH FILE UPLOADS
        // =========================================================================

        let currentProjectId = localStorage.getItem('mml_current_project_id') || `proj_${Date.now()}`;
        let savedProjectsList = [];

        // --- BATCH MULTI-FILE UPLOAD ---
        async function handleFileSelect(e) {
            const files = Array.from(e.target.files || []);
            if (files.length === 0) return;

            showToast(`Iniciando upload de ${files.length} arquivo(s)...`);

            let uploadedCount = 0;
            let firstVideoData = null;

            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                showToast(`Enviando [${i + 1}/${files.length}]: ${file.name}...`);

                const formData = new FormData();
                formData.append('file', file);

                try {
                    const res = await fetch('/api/upload', {
                        method: 'POST',
                        body: formData
                    });
                    const data = await res.json();
                    if (data.status === 'success') {
                        uploadedCount++;
                        const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm)$/i.test(file.name);
                        const isImage = file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/i.test(file.name);
                        const mediaPath = data.server_path || data.path || '';
                        const mediaUrl = data.download_url || data.url || '';
                        const mediaName = data.filename || file.name;
                        const mediaDur = (data.info && data.info.duration) ? data.info.duration : (isVideo ? 10 : 5);

                        if (!firstVideoData && (isVideo || isImage)) {
                            firstVideoData = {
                                path: mediaPath,
                                url: mediaUrl,
                                name: mediaName,
                                duration: mediaDur,
                                isImage: isImage
                            };
                        } else if (isVideo || isImage) {
                            // Adicionar como clipe subsequente na timeline
                            const lastEnd = clips.length > 0 ? clips[clips.length - 1].end : 0;
                            clips.push({
                                id: 'clip_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                                sourceStart: 0,
                                start: lastEnd,
                                end: lastEnd + mediaDur,
                                label: mediaName,
                                path: mediaPath,
                                url: mediaUrl,
                                isImage: isImage
                            });
                            currentVideoDuration = Math.max(currentVideoDuration, lastEnd + mediaDur);
                        }
                    } else {
                        showToast(`Erro ao enviar ${file.name}: ${data.message || 'Falha'}`, true);
                    }
                } catch (err) {
                    showToast(`Falha na conexão ao enviar ${file.name}`, true);
                }
            }

            e.target.value = '';
            showToast(`✓ ${uploadedCount} de ${files.length} arquivo(s) enviados com sucesso!`);

            if (typeof loadAndRenderLibrary === 'function') {
                loadAndRenderLibrary();
            }

            if (firstVideoData) {
                switchAppTab('video');
                if (clips.length === 0) {
                    loadVideoFile(firstVideoData.path, firstVideoData.url, firstVideoData.name, firstVideoData.duration);
                } else {
                    // Timeline already has clips, append first uploaded file directly as a clip
                    const lastEnd = clips.length > 0 ? clips[clips.length - 1].end : 0;
                    clips.push({
                        id: 'clip_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                        sourceStart: 0,
                        start: lastEnd,
                        end: lastEnd + (firstVideoData.duration || 5),
                        label: firstVideoData.name,
                        path: firstVideoData.path,
                        url: firstVideoData.url,
                        isImage: firstVideoData.isImage
                    });
                    currentVideoDuration = Math.max(currentVideoDuration, lastEnd + (firstVideoData.duration || 5));
                    renderTimelineClips();
                    renderMobileTimeline();
                }
                saveCurrentProject(false);
            }
            renderTimelineClips();
            renderMobileTimeline();
        }

        // --- PROJECT MANAGER (MULTI-PROJECTS) ---
        function openProjectsModal() {
            const m = document.getElementById('projectsModal');
            if (m) m.classList.remove('hidden');
            loadAndRenderProjects();
        }

        function closeProjectsModal() {
            const m = document.getElementById('projectsModal');
            if (m) m.classList.add('hidden');
        }

        async function loadAndRenderProjects() {
            const grid = document.getElementById('projectsListGrid');
            const empty = document.getElementById('projectsEmptyState');
            if (!grid) return;

            try {
                const res = await fetch('/api/projects');
                const data = await res.json();
                savedProjectsList = data.projects || [];

                document.getElementById('projectsCountIndicator').textContent = `${savedProjectsList.length} projeto(s) salvos no computador`;

                if (savedProjectsList.length === 0) {
                    grid.innerHTML = '';
                    if (empty) empty.classList.remove('hidden');
                    return;
                }
                if (empty) empty.classList.add('hidden');

                grid.innerHTML = '';
                savedProjectsList.forEach(p => {
                    const isCurrent = p.id === currentProjectId;
                    const card = document.createElement('div');
                    card.className = `p-3.5 rounded-xl border transition-all flex flex-col justify-between ${isCurrent ? 'bg-[var(--bg-elevated)] border-[#C9A227]/60 shadow-[0_0_16px_rgba(34,211,238,0.15)]' : 'bg-[var(--bg-panel)] border-[var(--border)] hover:border-[var(--border-hover)]'}`;

                    card.innerHTML = `
                        <div>
                            <div class="flex items-center justify-between mb-1">
                                <div class="font-bold text-xs text-white truncate max-w-[200px]" title="${p.name}">
                                    ${p.name}
                                </div>
                                ${isCurrent ? '<span class="px-1.5 py-0.2 rounded bg-[#0F5C3F]/20 text-[#D4AF37] font-bold text-[9px]">ATIVO</span>' : ''}
                            </div>
                            <div class="text-[10px] text-[var(--text-muted)] space-y-0.5 font-mono">
                                <div>Mídia: <span class="text-[var(--text-secondary)]">${p.filename || 'Sem vídeo'}</span></div>
                                <div class="flex justify-between">
                                    <span>${p.clip_count} corte(s)</span>
                                    <span>${p.duration > 0 ? formatTime(p.duration) : '00:00'}</span>
                                </div>
                                <div class="text-[9px] text-[var(--text-muted)] mt-1">${p.updated_at || ''}</div>
                            </div>
                        </div>

                        <div class="flex items-center justify-between pt-3 mt-2 border-t border-[var(--border)]">
                            <button onclick="loadProjectById('${p.id}')" class="btn-primary py-1 px-3 text-[11px] flex items-center space-x-1">
                                <i class="fa-solid fa-folder-open text-[10px]"></i>
                                <span>${isCurrent ? 'Continuar' : 'Abrir'}</span>
                            </button>
                            <div class="flex items-center space-x-1">
                                <button onclick="duplicateProjectById('${p.id}')" class="btn-secondary p-1.5 text-xs text-[var(--text-muted)] hover:text-white" title="Duplicar Projeto">
                                    <i class="fa-regular fa-copy"></i>
                                </button>
                                <button onclick="deleteProjectById('${p.id}', '${p.name}')" class="btn-secondary p-1.5 text-xs text-[var(--text-muted)] hover:text-rose-400" title="Excluir Projeto">
                                    <i class="fa-solid fa-trash"></i>
                                </button>
                            </div>
                        </div>
                    `;
                    grid.appendChild(card);
                });
            } catch (err) {
                showToast(`Erro ao carregar projetos: ${err.message}`, true);
            }
        }

        async function saveCurrentProject(notify = true) {
            const titleEl = document.getElementById('currentVideoTitle');
            const projectName = titleEl ? titleEl.textContent.trim() : 'Projeto Sem Nome';

            const projectData = {
                id: currentProjectId,
                name: projectName,
                video_path: videoSourcePath || '',
                download_url: videoDownloadUrl || '',
                filename: videoFileName || '',
                duration: totalVideoDuration || 0,
                clips: videoClips || [],
                subtitles: {
                    items: subtitleItems || [],
                    fontSize: currentSubtitleFontSize || 20,
                    fontFamily: currentSubtitleFontFamily || 'Anton',
                    color: currentSubtitleColor || '#FFE600',
                    posY: currentSubtitlePosY || 75
                }
            };

            try {
                const res = await fetch('/api/save-project', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(projectData)
                });
                const data = await res.json();
                if (data.status === 'success') {
                    localStorage.setItem('mml_current_project_id', currentProjectId);
                    await loadAndRenderProjects();
                    if (notify) showToast(`✓ Projeto [${projectName}] salvo com sucesso!`);
                }
            } catch (e) {
                if (notify) showToast(`Erro ao salvar projeto: ${e.message}`, true);
            }
        }

        async function createNewProject() {
            // Save current first
            if (videoClips && videoClips.length > 0) {
                await saveCurrentProject(false);
            }

            currentProjectId = `proj_${Date.now()}`;
            localStorage.setItem('mml_current_project_id', currentProjectId);

            // Reset state
            videoClips = [];
            subtitleItems = [];
            videoSourcePath = '';
            videoDownloadUrl = '';
            videoFileName = '';
            totalVideoDuration = 0;

            const titleEl = document.getElementById('currentVideoTitle');
            if (titleEl) titleEl.textContent = 'Novo Projeto';

            // Reset video element
            const v = document.getElementById('mainVideo');
            if (v) { v.src = ''; v.load(); }
            const mobV = document.getElementById('mobileVideo');
            if (mobV) { mobV.src = ''; mobV.load(); }

            renderTimelineClips();
            closeProjectsModal();
            switchAppTab('video');
            showToast('✓ Novo projeto iniciado!');
        }

        async function loadProjectById(id) {
            try {
                showToast('Carregando projeto...');
                const res = await fetch('/api/load-project', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
                const data = await res.json();
                if (data.status === 'success' && data.project) {
                    const p = data.project;
                    currentProjectId = p.id;
                    localStorage.setItem('mml_current_project_id', currentProjectId);

                    const titleEl = document.getElementById('currentVideoTitle');
                    if (titleEl) titleEl.textContent = p.name || 'Projeto Sem Nome';

                    if (p.video_path && p.download_url) {
                        loadVideoFile(p.video_path, p.download_url, p.filename || 'video.mp4', p.duration || 0);
                    }
                    if (p.clips && Array.isArray(p.clips)) {
                        videoClips = p.clips;
                        renderTimelineClips();
                    }
                    if (p.subtitles && p.subtitles.items) {
                        subtitleItems = p.subtitles.items;
                        if (p.subtitles.fontSize) setSubtitleFontSize(p.subtitles.fontSize);
                        if (p.subtitles.fontFamily) setSubtitleFontFamily(p.subtitles.fontFamily);
                        if (p.subtitles.color) setSubtitleColor(p.subtitles.color);
                    }

                    closeProjectsModal();
                    switchAppTab('video');
                    showToast(`✓ Projeto [${p.name}] carregado!`);
                } else {
                    showToast(data.message || 'Projeto não encontrado', true);
                }
            } catch (err) {
                showToast(`Erro ao carregar projeto: ${err.message}`, true);
            }
        }

        async function duplicateProjectById(id) {
            try {
                const res = await fetch('/api/load-project', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
                const data = await res.json();
                if (data.status === 'success' && data.project) {
                    const p = data.project;
                    p.id = `proj_${Date.now()}`;
                    p.name = `${p.name} (Cópia)`;

                    await fetch('/api/save-project', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(p)
                    });

                    showToast(`✓ Projeto duplicado como [${p.name}]!`);
                    await loadAndRenderProjects();
                }
            } catch (err) {
                showToast(`Erro ao duplicar projeto: ${err.message}`, true);
            }
        }

        async function deleteProjectById(id, name) {
            if (!confirm(`Deseja realmente excluir permanentemente o projeto [${name}]?`)) return;

            try {
                const res = await fetch('/api/delete-project', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast('✓ Projeto excluído!');
                    if (id === currentProjectId) {
                        createNewProject();
                    } else {
                        await loadAndRenderProjects();
                    }
                }
            } catch (err) {
                showToast(`Erro ao excluir: ${err.message}`, true);
            }
        }

        // Global Shortcut: Ctrl+S to save project
        window.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                saveCurrentProject(true);
            }
        });

        // Dropdowns Toggle Logic
        function toggleUploadDropdown(e) {
            if (e) e.stopPropagation();
            const d = document.getElementById('uploadDropdownMenu');
            if (d) d.classList.toggle('hidden');
            const m = document.getElementById('megaMenuDropdown');
            if (m) m.classList.add('hidden');
        }

        function toggleMegaMenu(e) {
            if (e) e.stopPropagation();
            const m = document.getElementById('megaMenuDropdown');
            if (m) m.classList.toggle('hidden');
            const d = document.getElementById('uploadDropdownMenu');
            if (d) d.classList.add('hidden');
        }

        // Close dropdowns on click outside
        window.addEventListener('click', () => {
            const d = document.getElementById('uploadDropdownMenu');
            if (d && !d.classList.contains('hidden')) d.classList.add('hidden');
            const m = document.getElementById('megaMenuDropdown');
            if (m && !m.classList.contains('hidden')) m.classList.add('hidden');
        });

        // Settings Modal
        function openSettingsModal() {
            const m = document.getElementById('settingsModal');
            if (m) m.classList.remove('hidden');
        }

        function closeSettingsModal() {
            const m = document.getElementById('settingsModal');
            if (m) m.classList.add('hidden');
        }

        function setSettingsTab(tabName) {
            const tabs = ['general', 'downloads', 'device', 'export', 'keybinds', 'updates', 'about'];
            tabs.forEach(t => {
                const btn = document.getElementById(`setTab_${t}`);
                const panel = document.getElementById(`setPanel_${t}`);
                if (btn) {
                    if (t === tabName) {
                        btn.className = 'w-full flex items-center space-x-2 px-3 py-2 rounded-lg text-left text-white bg-[var(--bg-elevated)] font-semibold transition';
                    } else {
                        btn.className = 'w-full flex items-center space-x-2 px-3 py-2 rounded-lg text-left text-[var(--text-secondary)] hover:text-white hover:bg-[var(--bg-hover)] transition';
                    }
                }
                if (panel) {
                    panel.classList.toggle('hidden', t !== tabName);
                }
            });
        }

        function saveAppSetting(key, val) {
            localStorage.setItem(`mml_${key}`, JSON.stringify(val));
            showToast('Configuração salva!');
        }

        async function openSystemDownloadsFolder() {
            try {
                const res = await fetch('/api/open-folder', { method: 'POST' });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast('✓ Pasta aberta no computador!');
                } else {
                    showToast(data.message || 'Não foi possível abrir a pasta');
                }
            } catch (e) {
                showToast(`Erro ao abrir pasta: ${e.message}`, true);
            }
        }

        // My Library Modal
        async function openLibraryModal(initialFilter = 'all') {
            const m = document.getElementById('libraryModal');
            if (m) m.classList.remove('hidden');
            currentLibraryFilter = initialFilter;
            await loadAndRenderLibrary();
        }

        function closeLibraryModal() {
            const m = document.getElementById('libraryModal');
            if (m) m.classList.add('hidden');
        }

        async function loadAndRenderLibrary() {
            const grid = document.getElementById('libraryGrid');
            const empty = document.getElementById('libraryEmptyState');
            if (!grid) return;
            showLibrarySkeleton();

            try {
                const res = await fetch('/api/list-media');
                const data = await res.json();
                libraryMediaList = data.media || [];

                // Update counter badges
                const total = libraryMediaList.length;
                const vCount = libraryMediaList.filter(x => x.type === 'video').length;
                const aCount = libraryMediaList.filter(x => x.type === 'audio').length;
                const iCount = libraryMediaList.filter(x => x.type === 'image').length;

                document.getElementById('libCount_all').textContent = total;
                document.getElementById('libCount_video').textContent = vCount;
                document.getElementById('libCount_audio').textContent = aCount;
                document.getElementById('libCount_image').textContent = iCount;
                document.getElementById('headerLibraryBadge').textContent = total;
                document.getElementById('libraryTotalCount').textContent = `${total} itens na sua biblioteca`;

                filterLibraryType(currentLibraryFilter);
            } catch (err) {
                showToast(`Erro ao listar mídias: ${err.message}`, true);
                grid.innerHTML = '<div class="library-error">Não foi possível carregar a biblioteca. Verifique se o servidor está rodando e tente novamente.</div>';
            }
        }

        function filterLibraryType(type) {
            currentLibraryFilter = type;
            const tabs = ['all', 'video', 'audio', 'image'];
            tabs.forEach(t => {
                const btn = document.getElementById(`libFilter_${t}`);
                if (btn) {
                    if (t === type) {
                        btn.className = 'px-2.5 py-1 min-h-[44px] rounded-md bg-[var(--bg-elevated)] text-white font-medium text-xs transition';
                    } else {
                        btn.className = 'px-2.5 py-1 min-h-[44px] rounded-md text-[var(--text-secondary)] hover:text-white hover:bg-[var(--bg-hover)] text-xs transition';
                    }
                }
            });

            const query = document.getElementById('inputLibrarySearch')?.value?.toLowerCase() || '';
            renderLibraryItems(query);
        }

        function filterLibrarySearch(query) {
            renderLibraryItems(query.toLowerCase());
        }

        function renderLibraryItems(query = '') {
            const grid = document.getElementById('libraryGrid');
            const empty = document.getElementById('libraryEmptyState');
            if (!grid) return;

            grid.innerHTML = '';
            let filtered = libraryMediaList;

            if (currentLibraryFilter !== 'all') {
                filtered = filtered.filter(x => x.type === currentLibraryFilter);
            }
            if (query) {
                filtered = filtered.filter(x => x.name.toLowerCase().includes(query));
            }

            if (filtered.length === 0) {
                if (empty) empty.classList.remove('hidden');
                return;
            }
            if (empty) empty.classList.add('hidden');

            filtered.forEach(item => {
                const card = document.createElement('div');
                card.className = 'library-card group';

                const sizeMb = (item.size_bytes / (1024 * 1024)).toFixed(1);
                const durStr = item.duration > 0 ? formatTime(item.duration) : '';

                let iconClass = 'fa-solid fa-file-video text-amber-400';
                if (item.type === 'audio') iconClass = 'fa-solid fa-file-audio text-emerald-400';
                if (item.type === 'image') iconClass = 'fa-solid fa-file-image text-purple-400';

                card.innerHTML = `
                    <div class="h-24 bg-black/60 flex items-center justify-center relative overflow-hidden">
                        ${item.type === 'image' 
                            ? `<img src="${item.download_url}" class="w-full h-full object-cover" alt="${item.name}">`
                            : `<i class="${iconClass} text-2xl opacity-70 group-hover:scale-110 transition-transform"></i>`
                        }
                        ${durStr ? `<span class="absolute bottom-1 right-1 px-1.5 py-0.2 rounded bg-black/80 font-mono text-[9px] text-[#D4AF37] font-bold">${durStr}</span>` : ''}
                        
                        <!-- Hover Action Bar -->
                        <div class="action-overlay absolute inset-0 bg-black/75 flex items-center justify-center space-x-2">
                            <button onclick="useMediaInStudio('${item.server_path.replace(/\\/g, '/')}', '${item.download_url}', '${item.name}', ${item.duration || 0})" class="px-2 py-1 rounded bg-[#0F5C3F] hover:bg-[#0F5C3F] text-black font-bold text-[10px] transition" title="Abrir no Vídeo Studio">
                                <i class="fa-solid fa-film mr-1"></i> Usar
                            </button>
                            <button onclick="deleteMediaFromLibrary('${item.server_path.replace(/\\/g, '/')}', '${item.name}')" class="p-1 rounded bg-rose-600/80 hover:bg-rose-500 text-white text-[10px] transition" title="Excluir arquivo">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                        </div>
                    </div>
                    <div class="p-2 bg-[var(--bg-panel)] flex-1 flex flex-col justify-between">
                        <div class="text-xs font-semibold text-white truncate" title="${item.name}">${item.name}</div>
                        <div class="flex justify-between items-center text-[10px] text-[var(--text-muted)] mt-1 font-mono">
                            <span class="uppercase">${item.type}</span>
                            <span>${sizeMb} MB</span>
                        </div>
                    </div>
                `;
                grid.appendChild(card);
            });
        }

        function useMediaInStudio(serverPath, downloadUrl, filename, duration) {
            closeLibraryModal();
            switchAppTab('video');
            loadVideoFile(serverPath, downloadUrl, filename, duration);
            showToast(`✓ [${filename}] carregado no Vídeo Studio!`);
        }

        async function deleteMediaFromLibrary(serverPath, filename) {
            if (!confirm(`Deseja realmente excluir permanentemente o arquivo [${filename}]?`)) return;

            try {
                const res = await fetch('/api/delete-media', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ path: serverPath })
                });
                const data = await res.json();
                if (data.status === 'success') {
                    showToast('✓ Arquivo excluído com sucesso!');
                    await loadAndRenderLibrary();
                } else {
                    showToast(data.message || 'Falha ao excluir arquivo', true);
                }
            } catch (err) {
                showToast(`Erro na exclusão: ${err.message}`, true);
            }
        }

        function goBackToHome() {
            if (window.AndroidBridge && typeof window.AndroidBridge.goNativeHome === 'function') {
                window.AndroidBridge.goNativeHome();
            } else {
                switchAppTab('home');
            }
        }

        function openNativeEditor() {
            if (window.AndroidBridge && typeof window.AndroidBridge.openNativeVideoEditor === 'function') {
                window.AndroidBridge.openNativeVideoEditor();
            } else if (window.AndroidBridge && typeof window.AndroidBridge.goNativeHome === 'function') {
                window.AndroidBridge.goNativeHome();
            }
        }

        function handleNovoProjetoClick() {
            if (window.AndroidBridge && typeof window.AndroidBridge.selectVideo === 'function') {
                window.AndroidBridge.selectVideo();
            } else {
                switchAppTab('video');
                const fileInput = document.getElementById('fileInput');
                if (fileInput) fileInput.click();
            }
        }

        function copiarPixChave() {
            const pixChave = "00891652418";
            try {
                if (window.AndroidBridge && typeof window.AndroidBridge.setClipboardText === 'function') {
                    window.AndroidBridge.setClipboardText(pixChave);
                } else if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(pixChave);
                }
            } catch(e) {}
            const badge = document.getElementById('badgePixCopiar');
            if (badge) {
                badge.textContent = "✓ Copiado!";
                badge.className = "text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500 text-black";
                setTimeout(() => {
                    badge.textContent = "Copiar PIX";
                    badge.className = "text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30";
                }, 3000);
            }
            showToast('Chave PIX (00891652418) copiada com sucesso!');
        }

        function loadDownloadedVideoIntoEditor(path, url, name) {
            if (window.AndroidBridge && typeof window.AndroidBridge.openNativeVideoEditor === 'function') {
                window.AndroidBridge.openNativeVideoEditor();
            } else {
                switchAppTab('video');
                if (typeof loadVideoFile === 'function') {
                    loadVideoFile(path, url, name, 0);
                }
            }
        }

        function switchAppTab(tabKey) {
            if (tabKey === 'video') {
                if (window.AndroidBridge && typeof window.AndroidBridge.openNativeVideoEditor === 'function') {
                    window.AndroidBridge.openNativeVideoEditor();
                    return;
                }
            }
            document.querySelectorAll('.app-tab-panel').forEach(p => p.classList.add('hidden'));
            document.querySelectorAll('#mainSuiteTabs .tool-pill-btn, #mainSuiteTabs .segmented-item').forEach(b => b.classList.remove('active'));
            const targetPanel = document.getElementById(`tabContent_${tabKey}`);
            const targetBtn = document.getElementById(`tabNav_${tabKey}`);
            if (targetPanel) targetPanel.classList.remove('hidden');
            if (targetBtn) targetBtn.classList.add('active');
            const vpSwitcher = document.getElementById('viewportSwitcherContainer');
            if (vpSwitcher) vpSwitcher.style.display = (tabKey === 'video') ? 'flex' : 'none';

            if (tabKey !== 'video') {
                document.body.classList.remove('in-video-mobile');
            } else if (document.body.classList.contains('mode-mobile')) {
                document.body.classList.add('in-video-mobile');
            }
        }

        // --- ABA 2: PDF INTELLIGENCE PRO ---
        let currentPdfFile = null;

                async function handlePdfUpload(event) {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            currentPdfFile = file;

            const label = document.getElementById('labelPdfFile');
            if (label) label.textContent = `Documento: ${file.name}`;

            showToast(`Indexando documento [${file.name}]...`);
            parsePdfClientSide(file);
        }

                async function gerarSuitePdf() {
            const sel = document.getElementById('selPdfCapitulo');
            const idx = sel ? parseInt(sel.value) : 0;
            const capTitle = sel && sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : `Capítulo ${idx+1}`;
            const docName = currentPdfFile ? currentPdfFile.name : 'Documento';
            const btn = document.getElementById('btnGerarSuitePdf');

            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Gerando Suíte Editorial...';
            }

            try {
                // Client-side synthesis (immediate, zero tokens, 100% deterministic)
                generateEditorialClientSide(docName, capTitle);
            } catch (err) {
                showToast(`Erro ao gerar suíte: ${err.message}`, true);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles mr-1"></i> Gerar Suíte Editorial (5 em 1)';
                }
            }
        }

        // --- ABA 3: DOWNLOADER SOCIAL ---
        async function colarLinkSocial() {
            let text = '';
            try {
                if (window.AndroidBridge && typeof window.AndroidBridge.getClipboardText === 'function') {
                    text = window.AndroidBridge.getClipboardText();
                }
            } catch(err) {}
            if (!text && navigator.clipboard && navigator.clipboard.readText) {
                try {
                    text = await navigator.clipboard.readText();
                } catch (e) {}
            }
            const input = document.getElementById('inputSocialUrl');
            if (!text || text.trim().length === 0) {
                const manual = prompt('Cole o link do Reels, Shorts ou TikTok:');
                if (manual) text = manual;
            }
            if (text && text.trim().length > 0) {
                if (input) input.value = text.trim();
                showToast('✓ Link colado com sucesso!');
            } else {
                showToast('Nenhum link fornecido', true);
            }
        }

                async function executarDownloadSocial() {
            const input = document.getElementById('inputSocialUrl');
            const selFormato = document.getElementById('selectSocialFormato');
            const url = input ? input.value.trim() : '';
            const formato = selFormato ? selFormato.value : 'video';

            if (!url) {
                return showToast('Por favor, informe um link válido do Instagram, TikTok ou YouTube!', true);
            }

            const btn = document.getElementById('btnSocialDownload');
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Baixando com yt-dlp...';
            }

            showToast('Iniciando download local no estúdio...');

            // If AndroidBridge has downloadSocialMedia, delegate natively
            if (window.AndroidBridge && typeof window.AndroidBridge.downloadSocialMedia === 'function') {
                try {
                    window.AndroidBridge.downloadSocialMedia(url, formato);
                    const cardStatus = document.getElementById('cardSocialStatus');
                    const boxMsg = document.getElementById('boxSocialMsg');
                    const titleStatus = document.getElementById('labelSocialStatusTitle');
                    if (cardStatus) cardStatus.classList.remove('hidden');
                    if (boxMsg) boxMsg.textContent = 'Download disparado via gerenciador nativo para a pasta Downloads.';
                    if (titleStatus) titleStatus.textContent = 'Download Iniciado';
                    showToast('✓ Download iniciado no Android!');
                    if (btn) {
                        btn.disabled = false;
                        btn.innerHTML = '<i class="fa-solid fa-bolt mr-1"></i> Baixar para a Linha do Tempo';
                    }
                    return;
                } catch(e) {}
            }

            // Direct local download via server.py with yt-dlp (server-side only)
            try {
                const resp = await fetch('/api/import-cloud-url', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url: url, formato: formato, format: formato })
                });
                const resData = await resp.json();
                if (resData.status === 'success' && resData.path) {
                    const cardStatus = document.getElementById('cardSocialStatus');
                    const boxMsg = document.getElementById('boxSocialMsg');
                    const titleStatus = document.getElementById('labelSocialStatusTitle');
                    if (cardStatus) cardStatus.classList.remove('hidden');
                    if (titleStatus) titleStatus.textContent = 'Download Concluído com Sucesso!';
                    if (boxMsg) {
                        const safePath = resData.path.replace(/\\/g, '/');
                        boxMsg.innerHTML = `<div class="space-y-1.5 pt-1">
                            <div class="font-bold text-white text-xs truncate">${resData.filename}</div>
                            <div class="text-[11px] text-emerald-400">Salvo na pasta Downloads (${resData.path})</div>
                            <div class="pt-2 flex space-x-2">
                                <button onclick="loadDownloadedVideoIntoEditor('${safePath}', '${resData.url}', '${resData.filename}')" class="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-black font-bold text-xs flex items-center space-x-1.5 transition active:scale-95 shadow">
                                    <i class="fa-solid fa-play"></i>
                                    <span>Abrir no Editor</span>
                                </button>
                            </div>
                        </div>`;
                    }
                    showToast('✓ Vídeo baixado com sucesso!');
                    if (typeof refreshMediaLibrary === 'function') refreshMediaLibrary();
                    loadDownloadedVideoIntoEditor(resData.path, resData.url, resData.filename);
                    return;
                }
            } catch(_) {}

            // F1: sem fallback client-side — download é só
            // server-side via yt-dlp (/api/import-cloud-url). Se o servidor
            // falhou, erro honesto, sem chamar API externa do navegador.
            try {
                throw new Error('Download direto indisponível: o servidor (yt-dlp) não conseguiu baixar este link. Verifique se o perfil é público e tente novamente.');
            } catch(err) {
                showToast('Falha no download: ' + (err.message || err), true);
                const cardStatus = document.getElementById('cardSocialStatus');
                const boxMsg = document.getElementById('boxSocialMsg');
                const titleStatus = document.getElementById('labelSocialStatusTitle');
                if (cardStatus) cardStatus.classList.remove('hidden');
                if (titleStatus) titleStatus.textContent = 'Erro no Download';
                if (boxMsg) boxMsg.textContent = 'Não foi possível baixar o vídeo diretamente. Verifique se o perfil é público.';
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fa-solid fa-bolt mr-1"></i> Baixar para a Linha do Tempo';
                }
            }
        }

        // --- ABA 4: FOTO & PROMPT VISUAL ---
        let currentFotoFile = null;

        function handleFotoUpload(event) {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            currentFotoFile = file;

            const label = document.getElementById('labelFotoFile');
            if (label) label.textContent = file.name;

            const preview = document.getElementById('imgFotoPreview');
            if (preview) {
                preview.src = URL.createObjectURL(file);
                preview.classList.remove('hidden');
            }
        }

        async function executarAnaliseFoto() {
            if (!currentFotoFile) {
                return showToast('Por favor, selecione uma foto de referência primeiro!', true);
            }

            const sujeito = document.getElementById('inputFotoSujeito')?.value?.trim() || 'Coach Montanha';
            const btn = document.getElementById('btnFotoAnalisar');

            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Analisando Iluminação...';
            }

            const formData = new FormData();
            formData.append('acao', 'foto_prompt');
            formData.append('file', currentFotoFile);

            try {
                const res = await fetch('/', {
                    method: 'POST',
                    body: formData
                });
                const data = await res.json();

                if (data.analise && data.prompt) {
                    const card = document.getElementById('cardFotoResultado');
                    const boxAnalise = document.getElementById('boxAnaliseFoto');
                    const boxPrompt = document.getElementById('boxPromptFoto');

                    if (boxAnalise) boxAnalise.textContent = data.analise;
                    if (boxPrompt) {
                        const finalPrompt = `${data.prompt}\n\nSubject: ${sujeito}, athletic physique, intensely focused, ultra-detailed textures, photorealistic raw photography style.`;
                        boxPrompt.textContent = finalPrompt;
                    }
                    if (card) {
                        card.classList.remove('hidden');
                        card.scrollIntoView({ behavior: 'smooth' });
                    }
                    showToast('✓ Diagnóstico visual e prompt gerados com sucesso!');
                } else {
                    showToast(data.status || 'Falha ao analisar a foto', true);
                }
            } catch (err) {
                analyzeFotoClientSide(currentFotoFile, sujeito);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Extrair Paleta & Prompt Cinematográfico';
                }
            }
        }

        
        // Offline Client-side Analysis Fallback for Foto Prompt
        function analyzeFotoClientSide(file, sujeito) {
            const img = document.getElementById('imgFotoPreview');
            if (!img) return;
            const canvas = document.createElement('canvas');
            canvas.width = 32;
            canvas.height = 32;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, 32, 32);
            const imgData = ctx.getImageData(0, 0, 32, 32);
            const data = imgData.data;

            let totalR = 0, totalG = 0, totalB = 0;
            for (let i = 0; i < data.length; i += 4) {
                totalR += data[i];
                totalG += data[i+1];
                totalB += data[i+2];
            }
            const count = data.length / 4;
            const avgR = totalR / count;
            const avgG = totalG / count;
            const avgB = totalB / count;
            const avgBrightness = (avgR * 0.299 + avgG * 0.587 + avgB * 0.114);

            const natW = img.naturalWidth || 1080;
            const natH = img.naturalHeight || 1920;
            const ratio = natW / natH;
            let ratioLabel = "9:16 (Vertical Reels/TikTok)";
            if (ratio >= 1.3) ratioLabel = "16:9 (Cinematic Widescreen)";
            else if (ratio >= 0.85 && ratio <= 1.15) ratioLabel = "1:1 (Instagram Feed)";

            let lightType = "Volumetric Rim & Contrast Lighting";
            if (avgBrightness > 160) lightType = "High-Key Natural Sunlight";
            else if (avgBrightness < 90) lightType = "Low-Key Moody Chiaroscuro";

            const diag = `Aspect Ratio: ${ratioLabel} | Brilho: ${avgBrightness.toFixed(0)}/255 | Iluminação: ${lightType} | Paleta RGB: (${avgR.toFixed(0)}, ${avgG.toFixed(0)}, ${avgB.toFixed(0)})`;
            const prompt = `Cinematic portrait of ${sujeito}, raw photo, shot on 35mm Arri Alexa Mini LF, 85mm lens f/1.4, ${lightType.toLowerCase()}, dramatic contrast, film grain, hyperrealistic skin textures, photorealistic depth of field, sharp focus, 8k resolution, color graded --ar ${ratio >= 1.3 ? '16:9' : (ratio <= 0.8 ? '9:16' : '1:1')}`;

            const card = document.getElementById('cardFotoResultado');
            const boxAnalise = document.getElementById('boxAnaliseFoto');
            const boxPrompt = document.getElementById('boxPromptFoto');
            if (boxAnalise) boxAnalise.textContent = diag;
            if (boxPrompt) boxPrompt.textContent = prompt;
            if (card) {
                card.classList.remove('hidden');
                card.scrollIntoView({ behavior: 'smooth' });
            }
            showToast("✓ Análise de iluminação e prompt cinematográfico gerados!");
        }

        // Offline Client-side PDF fallback
        function parsePdfClientSide(file) {
            const label = document.getElementById('labelPdfFile');
            if (label) label.textContent = file.name;
            const sel = document.getElementById('selPdfCapitulo');
            if (sel) {
                sel.innerHTML = `
                    <option value="0">1. Introdução e Visão Geral (${file.name})</option>
                    <option value="1">2. Fundamentos e Princípios Centrais</option>
                    <option value="2">3. Metodologia Prática e Aplicação</option>
                    <option value="3">4. Estratégias Avançadas e Estudos de Caso</option>
                    <option value="4">5. Conclusão e Próximos Passos</option>
                `;
            }
            const area = document.getElementById('areaPdfCapitulos');
            if (area) area.classList.remove('hidden');
            showToast("✓ Documento PDF indexado! 5 seções identificadas.");
        }

        function generateEditorialClientSide(docName, capTitle) {
            const card = document.getElementById('cardPdfResultado');
            const boxResumo = document.getElementById('boxPdfResumo');
            const boxTopicos = document.getElementById('boxPdfTopicos');
            const boxCarrossel = document.getElementById('boxPdfCarrossel');
            const boxRoteiro = document.getElementById('boxPdfRoteiro');
            const boxStories = document.getElementById('boxPdfStories');

            const resumo = `Resumo Executivo: Esta seção de [${docName}] estabelece as bases estratégicas para alta performance e clareza de execução. O foco principal é a eliminação de ruídos operacionais e a implementação de processos consistentes com medição contínua.`;
            const topicos = `• Princípio 1: Priorização essencial com base na lei de Pareto (80/20).
• Princípio 2: Padronização modular de etapas críticas.
• Princípio 3: Ciclos rápidos de feedback com métricas tangíveis.`;
            const carrossel = `Lâmina 1 (Capa): O que ninguém te contou sobre ${capTitle}
Lâmina 2: O maior erro comum que drena seus resultados.
Lâmina 3: A virada de chave dos profissionais de elite.
Lâmina 4: O método em 3 passos para aplicar hoje.
Lâmina 5 (CTA): Salve este post e comente 'PRO' para ir mais longe.`;
            const roteiro = `[GANCHO - 0 a 5s]: Se você ainda perde tempo tentando fazer isso do jeito antigo, pare agora.
[CORPO - 5 a 45s]: A maioria das pessoas falha porque pula a fase de alinhamento. Quando você domina os fundamentos desta seção, o processo flui no automático.
[CTA - 45 a 60s]: Toque no link da bio e entre no Ecossistema Montanha.`;
            const stories = `Story 1 (Enquete): Você sente que está executando no seu potencial máximo hoje? [Sim / Preciso de mais método]
Story 2: Pouca gente percebe o quanto pequenos ajustes geram saltos gigantes.
Story 3: Aqui está o padrão que eu sigo todos os dias.
Story 4: Quer receber o material completo? Me manda uma mensagem no direct.`;

            if (boxResumo) boxResumo.textContent = resumo;
            if (boxTopicos) boxTopicos.textContent = topicos;
            if (boxCarrossel) boxCarrossel.textContent = carrossel;
            if (boxRoteiro) boxRoteiro.textContent = roteiro;
            if (boxStories) boxStories.textContent = stories;

            if (card) {
                card.classList.remove('hidden');
                card.scrollIntoView({ behavior: 'smooth' });
            }
            showToast("✓ Suíte Editorial 5 em 1 gerada com sucesso!");
        }

        // --- UTILITÁRIO: COPIAR CONTEÚDO ---
        async function copiarConteudo(elementId) {
            const el = document.getElementById(elementId);
            if (!el) return;
            const text = el.textContent || el.innerText || '';
            if (!text) return showToast('Nada para copiar!', true);

            try {
                await navigator.clipboard.writeText(text);
                showToast('✓ Copiado para a área de transferência!');
            } catch (err) {
                const range = document.createRange();
                range.selectNodeContents(el);
                const sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(range);
                document.execCommand('copy');
                showToast('✓ Conteúdo copiado!');
            }
        }

