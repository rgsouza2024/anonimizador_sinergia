/**
 * ==============================================================================
 * ANONIMIZADOR SINERGIA - FRONTEND JAVASCRIPT
 * Entrada Universal Omnimodal (Texto • PDF • DOCX) com Fluxo de Alta Velocidade
 * ==============================================================================
 */

(function () {
  'use strict';

  // ── ESTADO GLOBAL DA APLICAÇÃO ─────────────────────────────────────────────
  const state = {
    theme: localStorage.getItem('sinergia-theme') || 'light',
    activeFile: null, // Objeto File (.pdf ou .docx) se carregado
    resultados: null, // { texto_anonimizado, texto_original, entidades_detectadas, tempo_processamento }
    highlightMode: true,
    filtroEntidadeAtual: 'TARJADOS',
    naoTarjar: [], // trechos que a pessoa mandou não tarjar ("Retirar tarja")
    processando: false, // há um documento sendo anonimizado na tela de um documento
    lote: null, // documentos do lote (2 a 5); null na tela de um documento
    loteRodando: false,
    loteCancelar: false,
    emRevisao: null // item do lote aberto para revisão na tela de um documento
  };

  const LOTE_MAX_ARQUIVOS = 5;
  const LOTE_TEMPO_MAXIMO_MS = 10 * 60 * 1000; // por documento; valor provisório

  // Tipos de entidade que o motor troca ou mascara (os demais só são registrados na auditoria)
  const TIPOS_TARJADOS = new Set(['NOME', 'NOME_PARTE_AUTORA', 'CPF', 'OAB_NUMBER', 'CEP_NUMBER', 'ENDERECO_LOGRADOURO',
    'EMAIL_ADDRESS', 'PHONE_NUMBER', 'PHONE_NUMBER_BR', 'CNH', 'SIAPE', 'NIT', 'RG_NUMBER']);

  // ── ELEMENTOS DO DOM ───────────────────────────────────────────────────────
  const dom = {
    html: document.documentElement,
    appContainer: document.getElementById('app-container'),
    themeToggle: document.getElementById('btn-theme-toggle'),
    iconSun: document.getElementById('icon-sun'),
    iconMoon: document.getElementById('icon-moon'),
    privacyToggle: document.getElementById('privacy-toggle'),
    privacyCard: document.getElementById('privacy-card'),
    statusMotor: document.getElementById('status-motor'),
    statusMotorTexto: document.getElementById('status-motor-texto'),

    // Entrada Universal
    panelInput: document.getElementById('panel-input'),
    dropzoneUniversal: document.getElementById('dropzone-universal'),
    dragOverlay: document.getElementById('drag-overlay'),
    inputTexto: document.getElementById('input-texto'),
    charCounter: document.getElementById('char-counter'),
    btnAnexarArquivo: document.getElementById('btn-anexar-arquivo'),
    fileInputUniversal: document.getElementById('file-input-universal'),
    fileBadge: document.getElementById('file-badge'),
    fileBadgeName: document.getElementById('file-badge-name'),
    fileBadgeSize: document.getElementById('file-badge-size'),
    btnRemoverArquivo: document.getElementById('btn-remover-arquivo'),
    btnAnonimizar: document.getElementById('btn-anonimizar'),
    btnLimpar: document.getElementById('btn-limpar'),

    // Saída Universal
    panelOutput: document.getElementById('panel-output'),
    viewerTexto: document.getElementById('viewer-texto'),
    btnToggleHighlight: document.getElementById('btn-toggle-highlight'),
    btnCopiar: document.getElementById('btn-copiar'),
    btnDownload: document.getElementById('btn-download'),
    btnDownloadPdf: document.getElementById('btn-download-pdf'),

    // Estatísticas & Auditoria (Sem Emojis)
    statsSection: document.getElementById('stats-section'),
    statTempo: document.getElementById('stat-tempo'),
    statTarjados: document.getElementById('stat-tarjados'),
    statMantidos: document.getElementById('stat-mantidos'),
    auditSection: document.getElementById('audit-section'),
    reviewSection: document.getElementById('review-section'),
    reviewNomes: document.getElementById('review-nomes'),
    btnRevisaoNomes: document.getElementById('btn-revisao-nomes'),
    reviewLiberados: document.getElementById('review-liberados'),
    reviewLiberadosChips: document.getElementById('review-liberados-chips'),
    reviewPaginas: document.getElementById('review-paginas'),
    reviewPaginasTexto: document.getElementById('review-paginas-texto'),
    reviewCobrirPaginas: document.getElementById('review-cobrir-paginas'),
    auditFilterChips: document.getElementById('audit-filter-chips'),
    auditTableBody: document.getElementById('audit-table-body'),
    toastContainer: document.getElementById('toast-container'),

    // Lote
    workspaceGrid: document.getElementById('workspace-grid'),
    batchPanel: document.getElementById('batch-panel'),
    batchList: document.getElementById('batch-list'),
    batchAlerta: document.getElementById('batch-alerta'),
    batchCounter: document.getElementById('batch-counter'),
    batchRotulo: document.getElementById('batch-rotulo-anonimizar'),
    fileInputLote: document.getElementById('file-input-lote'),
    btnLoteAdicionar: document.getElementById('btn-lote-adicionar'),
    btnLoteAnonimizar: document.getElementById('btn-lote-anonimizar'),
    btnLoteCancelar: document.getElementById('btn-lote-cancelar'),
    btnLoteLimpar: document.getElementById('btn-lote-limpar'),
    btnLoteBaixar: document.getElementById('btn-lote-baixar'),
    btnVoltarLote: document.getElementById('btn-voltar-lote')
  };

  // ── 1. GERENCIADOR DE TEMA (CLARO / ESCURO) ────────────────────────────────
  function aplicarTema(tema) {
    state.theme = tema;
    dom.html.setAttribute('data-theme', tema);
    localStorage.setItem('sinergia-theme', tema);

    if (tema === 'dark') {
      dom.iconSun.style.display = 'none';
      dom.iconMoon.style.display = 'block';
    } else {
      dom.iconSun.style.display = 'block';
      dom.iconMoon.style.display = 'none';
    }
  }

  function alternarTema() {
    aplicarTema(state.theme === 'light' ? 'dark' : 'light');
  }

  // ── 2. NOTIFICAÇÕES TOAST (SEM EMOJIS, APENAS ÍCONES VETORIAIS) ───────────
  function mostrarToast(mensagem, tipo = 'success', duracaoMs = 3200) {
    const toast = document.createElement('div');
    toast.className = `toast toast-${tipo}`;

    const svgIcon = tipo === 'success'
      ? `<svg class="toast-icon-svg" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg>`
      : `<svg class="toast-icon-svg" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;

    toast.innerHTML = `${svgIcon} <span></span>`;
    toast.querySelector('span').textContent = mensagem; // a mensagem pode trazer o nome de um arquivo
    dom.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 250);
    }, duracaoMs);
  }

  function copiarParaClipboard(texto, mensagemSucesso = 'Texto copiado com sucesso para a Área de Transferência.') {
    if (!texto || !texto.trim()) return;

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(texto).then(() => {
        mostrarToast(mensagemSucesso, 'success');
      }).catch(() => fallbackCopiar(texto, mensagemSucesso));
    } else {
      fallbackCopiar(texto, mensagemSucesso);
    }
  }

  function fallbackCopiar(texto, mensagemSucesso) {
    const textarea = document.createElement('textarea');
    textarea.value = texto;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
      mostrarToast(mensagemSucesso, 'success');
    } catch (err) {
      mostrarToast('Não foi possível copiar o texto automaticamente.', 'error');
    }
    document.body.removeChild(textarea);
  }

  function baixarArquivoTexto(conteudo, nomeArquivo = 'documento_anonimizado.txt', avisar = true) {
    if (!conteudo) return;
    const blob = new Blob([conteudo], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = nomeArquivo;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    if (avisar) mostrarToast('Download do documento iniciado.', 'success');
  }

  // Nome do .txt: o do documento de origem mais "_anonimizado"; texto colado não tem documento
  function nomeDoTxt(original) {
    return original
      ? `${original.replace(/\.(pdf|docx)$/i, '')}_anonimizado.txt`
      : 'documento_anonimizado_sinergia.txt';
  }

  // Números no formato brasileiro: formatarNumero(1234.5, 1) -> "1.234,5"
  function formatarNumero(valor, casas = 0) {
    return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  }

  // ── 3. FORMATAÇÃO E DESTAQUES DE ENTIDADES ─────────────────────────────────
  function classificarTagEntidade(token) {
    const u = (token || '').toUpperCase();
    if (u.includes('NOME')) return 'tag-nome';
    if (u.includes('CPF') || u.includes('CIN') || u.includes('RG') || u.includes('CNH') || u.includes('SIAPE')) return 'tag-doc';
    if (u.includes('OAB')) return 'tag-oab';
    if (u.includes('ENDERECO') || u.includes('CEP') || u.includes('LOCATION')) return 'tag-loc';
    if (u.includes('EMAIL') || u.includes('PHONE') || u.includes('TELEFONE')) return 'tag-contato';
    return 'tag-doc';
  }

  function escaparHtml(texto) {
    if (!texto) return '';
    return texto
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function gerarHtmlComDestaques(textoAnonimizado) {
    if (!textoAnonimizado) return '';
    const textoEscapado = escaparHtml(textoAnonimizado);
    return textoEscapado.replace(/&lt;([A-Z0-9_\/\s-]+)&gt;/g, (match, p1) => {
      const classe = classificarTagEntidade(p1);
      return `<span class="entity-tag ${classe}" title="Dado Anonimizado: ${p1}">&lt;${p1}&gt;</span>`;
    });
  }

  // ── 4. GERENCIAMENTO DE ARQUIVOS (PDF & DOCX) ──────────────────────────────
  function carregarArquivo(file) {
    if (!file) return;

    const nome = file.name.toLowerCase();
    if (!nome.endsWith('.pdf') && !nome.endsWith('.docx')) {
      mostrarToast('Formato não suportado. Envie um arquivo PDF (.pdf) ou Word (.docx).', 'error');
      return;
    }

    const tamanhoMb = file.size / (1024 * 1024);
    if (tamanhoMb > 40) {
      mostrarToast('O arquivo selecionado ultrapassa o limite permitido de 40 MB.', 'error');
      return;
    }

    state.naoTarjar = []; // a revisão anterior era de outro documento
    dom.reviewNomes.value = '';
    dom.reviewCobrirPaginas.checked = true;
    mostrarArquivoAnexado(file);
    mostrarToast(`Arquivo "${file.name}" carregado.`, 'success');
  }

  function mostrarArquivoAnexado(file) {
    state.activeFile = file;
    dom.btnDownloadPdf.style.display = 'none'; // o resultado na tela é de outro arquivo
    dom.fileBadgeName.textContent = file.name;
    dom.fileBadgeSize.textContent = `${formatarNumero(file.size / 1024, 1)} KB · texto somente leitura`;
    dom.fileBadge.style.display = 'flex';
    // Com arquivo anexado, o que se anonimiza é o arquivo: a caixa só mostra o texto extraído dele
    dom.inputTexto.value = '';
    dom.charCounter.textContent = '0 caracteres';
    dom.inputTexto.readOnly = true;
    dom.inputTexto.title = 'Texto extraído do arquivo. Para editá-lo, remova o arquivo.';
    dom.inputTexto.placeholder = `O texto de "${file.name}" aparecerá aqui depois de anonimizar. Para editar o texto, remova o arquivo.`;
    dom.btnAnonimizar.disabled = false;
  }

  function removerArquivo() {
    state.activeFile = null;
    dom.btnDownloadPdf.style.display = 'none';
    dom.fileInputUniversal.value = '';
    dom.fileBadge.style.display = 'none';
    dom.inputTexto.readOnly = false;
    dom.inputTexto.title = '';
    dom.inputTexto.placeholder = 'Cole o texto do documento aqui, ou anexe até 5 arquivos PDF ou Word (.docx)...';
    dom.btnAnonimizar.disabled = dom.inputTexto.value.trim().length === 0;
    if (dom.inputTexto.value.trim()) {
      mostrarToast('Arquivo removido. O texto extraído agora pode ser editado e anonimizado como texto.', 'success');
    }
  }

  // Determina URL base da API (suporta porta 7860 mesmo se aberto por Live Server 5501 ou file://)
  const API_BASE = (window.location.port !== '7860' && (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost' || window.location.protocol === 'file:'))
    ? 'http://127.0.0.1:7860'
    : '';

  // Indicador de status do cabeçalho: reflete o /health do servidor
  const STATUS_MOTOR = {
    verificando: ['Verificando motor...', 'Verificando se o servidor e os motores de NLP estão disponíveis'],
    online: ['Motor NLP Online', 'Motores de NLP (Presidio + spaCy) operando em memória local protegida'],
    offline: ['Motor indisponível', 'O servidor não respondeu ou os motores de NLP não carregaram. Nova verificação a cada 30 segundos.']
  };

  function definirStatusMotor(estado) {
    dom.statusMotor.className = `status-pill status-${estado}`;
    dom.statusMotorTexto.textContent = STATUS_MOTOR[estado][0];
    dom.statusMotor.title = STATUS_MOTOR[estado][1];
  }

  async function verificarMotor() {
    try {
      const response = await fetch(`${API_BASE}/health`, { cache: 'no-store' });
      definirStatusMotor(response.ok ? 'online' : 'offline');
    } catch (err) {
      definirStatusMotor('offline');
    }
  }

  // Revisão humana: nomes escritos à mão e trechos liberados, enviados em toda anonimização
  function parametrosRevisao() {
    return {
      nomes_manuais: dom.reviewNomes.value.split('\n').map(n => n.trim()).filter(Boolean),
      nao_tarjar: state.naoTarjar.slice()
    };
  }

  function anexarRevisao(formData) {
    const revisao = parametrosRevisao();
    revisao.nomes_manuais.forEach(n => formData.append('nomes_manuais', n));
    revisao.nao_tarjar.forEach(t => formData.append('nao_tarjar', t));
  }

  // ── 5. PROCESSAMENTO UNIVERSAL (TEXTO, PDF E DOCX) COM AUTO-COPY ───────────
  async function processarUniversal() {
    const texto = dom.inputTexto.value.trim();
    const arquivo = state.activeFile;

    if (!texto && !arquivo) {
      mostrarToast('Insira um texto ou anexe um arquivo PDF/Word para anonimizar.', 'error');
      return;
    }

    const btnOriginalHtml = dom.btnAnonimizar.innerHTML;
    state.processando = true;
    dom.btnVoltarLote.disabled = true; // o resultado em andamento pertence ao documento aberto
    dom.btnAnonimizar.disabled = true;
    dom.btnAnonimizar.innerHTML = '<span class="spinner"></span> <span>Anonimizando...</span>';

    try {
      let data = null;

      if (arquivo) {
        // Envio via endpoint de arquivo
        const formData = new FormData();
        formData.append('file', arquivo);
        anexarRevisao(formData);

        const response = await fetch(`${API_BASE}/api/v1/anonimizar-arquivo`, {
          method: 'POST',
          body: formData
        });

        try {
          const text = await response.text();
          data = text ? JSON.parse(text) : {};
        } catch (parseErr) {
          throw new Error(`Falha de comunicação com o backend (Código ${response.status}). Certifique-se de que o servidor Python app.py está em execução na porta 7860.`);
        }

        if (!response.ok || !data.sucesso) {
          throw new Error(data.erro || data.detail || `Erro no processamento (${response.status})`);
        }

        // A caixa mostra o texto extraído do arquivo atual (somente leitura)
        dom.inputTexto.value = data.texto_extraido || '';
        dom.charCounter.textContent = `${dom.inputTexto.value.length.toLocaleString('pt-BR')} caracteres`;

      } else {
        // Envio via endpoint de texto puro
        const response = await fetch(`${API_BASE}/api/v1/anonimizar`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texto, nomes_metadados: [], ...parametrosRevisao() })
        });

        try {
          const text = await response.text();
          data = text ? JSON.parse(text) : {};
        } catch (parseErr) {
          throw new Error(`Falha de comunicação com o backend (Código ${response.status}). Certifique-se de que o servidor Python app.py está em execução na porta 7860.`);
        }

        if (!response.ok) {
          throw new Error(data.detail || `Erro no servidor: ${response.status}`);
        }

        data.texto_original = texto;
        data.sucesso = true;
      }

      definirStatusMotor('online');
      state.resultados = data;
      renderizarResultados(data);
      renderizarAuditoriaEEstatisticas(data);

      // Auto-cópia imediata para a área de transferência
      if (data.texto_anonimizado) {
        copiarParaClipboard(data.texto_anonimizado, 'Documento anonimizado e copiado para a Área de Transferência!');
      }

    } catch (err) {
      console.error(err);
      let msg = err.message || 'Erro inesperado.';
      if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('Load failed')) {
        definirStatusMotor('offline');
        msg ='Não foi possível conectar ao servidor backend (http://127.0.0.1:7860). Certifique-se de que o backend Python está em execução.';
      }
      mostrarToast(msg, 'error', 4500);
    } finally {
      state.processando = false;
      dom.btnVoltarLote.disabled = false;
      dom.btnAnonimizar.disabled = false;
      dom.btnAnonimizar.innerHTML = btnOriginalHtml;
    }
  }

  function renderizarResultados(data) {
    if (!data) return;

    if (state.highlightMode) {
      dom.viewerTexto.innerHTML = gerarHtmlComDestaques(data.texto_anonimizado);
    } else {
      dom.viewerTexto.textContent = data.texto_anonimizado;
    }

    dom.btnCopiar.disabled = false;
    dom.btnDownload.disabled = false;
    dom.btnToggleHighlight.style.display = 'inline-flex';
    // PDF tarjado só faz sentido quando o resultado veio de um PDF ainda anexado
    dom.btnDownloadPdf.style.display = (data.tipo_arquivo === 'pdf' && state.activeFile) ? 'inline-flex' : 'none';
  }

  async function baixarPdfTarjado() {
    const arquivo = state.activeFile;
    if (!arquivo) return;

    const htmlOriginal = dom.btnDownloadPdf.innerHTML;
    dom.btnDownloadPdf.disabled = true;
    dom.btnDownloadPdf.textContent = 'Gerando PDF...';

    try {
      const formData = new FormData();
      formData.append('file', arquivo);
      anexarRevisao(formData);
      const paginas = paginasNaoTarjaveis();
      const cobrir = dom.reviewCobrirPaginas.checked;
      formData.append('cobrir_paginas_nao_tarjaveis', cobrir ? 'true' : 'false');
      const response = await fetch(`${API_BASE}/api/v1/pdf-tarjado`, { method: 'POST', body: formData });

      if (!response.ok) {
        let detalhe = `Erro ao gerar o PDF tarjado (${response.status})`;
        try {
          const erro = await response.json();
          if (erro.detail) detalhe = erro.detail;
        } catch (e) { /* resposta sem JSON */ }
        throw new Error(detalhe);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${arquivo.name.replace(/\.pdf$/i, '')}_tarjado.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      if (paginas.length && !cobrir) {
        mostrarToast(
          `PDF tarjado gerado, mas ${paginas.length} página(s) ficaram sem tarja por serem imagem ou texto ilegível ` +
          `(${formatarPaginas(paginas)}). Confira o PDF antes de usá-lo.`,
          'error', 9000);
      } else if (paginas.length) {
        mostrarToast(
          `PDF tarjado gerado. O texto sob as tarjas foi removido do arquivo, e ${paginas.length} página(s) ` +
          'que não podiam ser tarjadas foram cobertas por inteiro.',
          'success', 7000);
      } else {
        mostrarToast(
          'PDF tarjado gerado. O texto sob as tarjas foi removido do arquivo. ' +
          'Texto dentro de imagens (logotipo, marca d\'água, página digitalizada) não é tarjado: confira o PDF.',
          'success', 7000);
      }
    } catch (err) {
      console.error(err);
      let msg = err.message || 'Erro inesperado.';
      if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('Load failed')) {
        definirStatusMotor('offline');
        msg ='Não foi possível conectar ao servidor backend (http://127.0.0.1:7860). Certifique-se de que o backend Python está em execução.';
      }
      mostrarToast(msg, 'error', 4500);
    } finally {
      dom.btnDownloadPdf.disabled = false;
      dom.btnDownloadPdf.innerHTML = htmlOriginal;
    }
  }

  function alternarHighlight() {
    state.highlightMode = !state.highlightMode;
    if (state.resultados) {
      renderizarResultados(state.resultados);
    }
  }

  function limparTudo() {
    dom.inputTexto.value = '';
    dom.charCounter.textContent = '0 caracteres';
    dom.btnAnonimizar.disabled = true;
    dom.btnCopiar.disabled = true;
    dom.btnDownload.disabled = true;
    dom.btnToggleHighlight.style.display = 'none';
    dom.btnDownloadPdf.style.display = 'none';
    removerArquivo();

    dom.viewerTexto.innerHTML = `
      <div class="viewer-empty-state">
        <div class="empty-art-wrapper">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
            <circle cx="12" cy="11" r="2.5"></circle>
            <line x1="12" y1="8.5" x2="12" y2="5"></line>
            <line x1="12" y1="13.5" x2="12" y2="17"></line>
            <line x1="9.5" y1="11" x2="6.5" y2="11"></line>
            <line x1="14.5" y1="11" x2="17.5" y2="11"></line>
          </svg>
        </div>
        <div class="empty-state-title">Proteção Inteligente de Dados</div>
        <div class="empty-state-desc">Cole um texto ou envie um arquivo PDF/Word para mascarar dados sensíveis e copiar o resultado com 1 clique.</div>
      </div>
    `;

    state.resultados = null;
    dom.statsSection.style.display = 'none';
    dom.auditSection.style.display = 'none';
    dom.reviewSection.style.display = 'none';
    dom.reviewNomes.value = '';
    state.naoTarjar = [];
  }

  // ── 6. ESTATÍSTICAS E AUDITORIA (SEM EMOJIS) ───────────────────────────────
  function renderizarAuditoriaEEstatisticas(data) {
    if (!data) return;

    const entidades = data.entidades_detectadas || [];
    const tempo = data.tempo_processamento || 0;

    const totalTarjados = filtrarEntidades(entidades, 'TARJADOS').length;
    dom.statTempo.textContent = `${formatarNumero(tempo, 2)} s`;
    dom.statTarjados.textContent = formatarNumero(totalTarjados);
    dom.statMantidos.textContent = formatarNumero(entidades.length - totalTarjados);

    const contagemPorTipo = {};
    entidades.forEach(e => {
      const tipo = e.Entidade || 'OUTRO';
      contagemPorTipo[tipo] = (contagemPorTipo[tipo] || 0) + 1;
    });

    dom.statsSection.style.display = 'grid';

    const grupos = [
      ['TARJADOS', 'Tarjados', totalTarjados],
      ['MANTIDOS', 'Mantidos', entidades.length - totalTarjados],
      ['ALL', 'Todas', entidades.length]
    ];
    dom.auditFilterChips.innerHTML = grupos.map(([filtro, rotulo, qtd]) =>
      `<button class="filter-chip ${state.filtroEntidadeAtual === filtro ? 'active' : ''}" data-filter="${filtro}">${rotulo} (${formatarNumero(qtd)})</button>`
    ).join('');

    // Tipos tarjados primeiro, depois os mantidos; em cada grupo, do mais frequente ao menos
    Object.entries(contagemPorTipo).sort((a, b) =>
      (TIPOS_TARJADOS.has(b[0]) - TIPOS_TARJADOS.has(a[0])) || (b[1] - a[1])
    ).forEach(([tipo, qtd]) => {
      const chip = document.createElement('button');
      chip.className = `filter-chip ${state.filtroEntidadeAtual === tipo ? 'active' : ''}`;
      chip.dataset.filter = tipo;
      chip.textContent = `${tipo} (${formatarNumero(qtd)})`;
      dom.auditFilterChips.appendChild(chip);
    });

    renderizarLinhasTabela(entidades, state.filtroEntidadeAtual);
    dom.auditSection.style.display = 'block';
    renderizarRevisao();
  }

  // Páginas de PDF que o motor não lê (imagem ou texto ilegível), informadas pelo backend
  function paginasNaoTarjaveis() {
    const info = (state.resultados && state.activeFile && state.resultados.paginas_nao_tarjaveis) || {};
    return [...new Set([...(info.texto_ilegivel || []), ...(info.imagem || [])])].sort((a, b) => a - b);
  }

  // [16, 17, 19, 20, 21] -> "16–17, 19–21"
  function formatarPaginas(paginas) {
    const faixas = [];
    paginas.forEach(p => {
      const ultima = faixas[faixas.length - 1];
      if (ultima && p === ultima[1] + 1) ultima[1] = p;
      else faixas.push([p, p]);
    });
    return faixas.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');
  }

  function renderizarAvisoPaginas() {
    const info = (state.resultados && state.activeFile && state.resultados.paginas_nao_tarjaveis) || {};
    const partes = [];
    if ((info.texto_ilegivel || []).length) {
      partes.push(`Texto ilegível para o anonimizador (a fonte não informa as letras): páginas ${formatarPaginas(info.texto_ilegivel)}.`);
    }
    if ((info.imagem || []).length) {
      partes.push(`Imagem ou documento digitalizado: páginas ${formatarPaginas(info.imagem)}.`);
    }
    dom.reviewPaginasTexto.textContent = partes.length
      ? `${partes.join(' ')} Nada nessas páginas foi lido nem tarjado.`
      : '';
    dom.reviewPaginas.style.display = partes.length ? 'flex' : 'none';
  }

  function renderizarRevisao() {
    dom.reviewSection.style.display = 'block';
    renderizarAvisoPaginas();
    dom.reviewLiberadosChips.innerHTML = '';
    state.naoTarjar.forEach((trecho, indice) => {
      const chip = document.createElement('button');
      chip.className = 'filter-chip';
      chip.dataset.indice = indice;
      chip.title = 'Voltar a tarjar este trecho';
      chip.textContent = `${trecho}  ×`;
      dom.reviewLiberadosChips.appendChild(chip);
    });
    dom.reviewLiberados.style.display = state.naoTarjar.length ? 'flex' : 'none';
  }

  function retirarTarja(trecho) {
    const normalizado = (trecho || '').replace(/\s+/g, ' ').trim();
    if (!normalizado) return;
    if (!state.naoTarjar.some(t => t.toLowerCase() === normalizado.toLowerCase())) state.naoTarjar.push(normalizado);
    // o trecho liberado sai também da caixa de nomes, se estiver lá
    dom.reviewNomes.value = dom.reviewNomes.value.split('\n')
      .filter(n => n.trim().toLowerCase() !== normalizado.toLowerCase()).join('\n');
    processarUniversal();
  }

  // Filtros da auditoria: grupo (tarjados, mantidos, todas) ou um tipo de entidade
  function filtrarEntidades(entidades, filtro) {
    if (filtro === 'ALL') return entidades;
    if (filtro === 'TARJADOS') return entidades.filter(e => TIPOS_TARJADOS.has(e.Entidade));
    if (filtro === 'MANTIDOS') return entidades.filter(e => !TIPOS_TARJADOS.has(e.Entidade));
    return entidades.filter(e => e.Entidade === filtro);
  }

  function renderizarLinhasTabela(entidades, filtro) {
    dom.auditTableBody.innerHTML = '';

    const filtradas = filtrarEntidades(entidades, filtro);

    if (filtradas.length === 0) {
      dom.auditTableBody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--color-text-muted); padding: 24px;">Nenhuma entidade encontrada para este filtro.</td></tr>';
      return;
    }

    filtradas.forEach(e => {
      const tr = document.createElement('tr');
      const classe = classificarTagEntidade(e.Entidade || '');
      tr.innerHTML = `
        <td><span class="entity-tag ${classe}">${e.Entidade}</span></td>
        <td><strong>${escaparHtml(e['Texto Detectado'] || '-')}</strong></td>
        <td>${e['Início'] !== undefined ? e['Início'] : '-'}</td>
        <td>${e['Fim'] !== undefined ? e['Fim'] : '-'}</td>
        <td>${formatarNumero(e['Score'] || 1, 2)}</td>
        <td></td>
      `;
      if (TIPOS_TARJADOS.has(e.Entidade) && e['Texto Detectado']) {
        const botao = document.createElement('button');
        botao.className = 'btn-secondary btn-row-action';
        botao.title = 'Tira a tarja deste trecho em todo o documento';
        botao.textContent = 'Retirar tarja';
        botao.dataset.trecho = e['Texto Detectado'];
        tr.lastElementChild.appendChild(botao);
      } else if (!TIPOS_TARJADOS.has(e.Entidade)) {
        tr.lastElementChild.innerHTML = '<span class="audit-mantido" title="Reconhecido pelo motor e mantido visível no texto">Mantido</span>';
      }
      dom.auditTableBody.appendChild(tr);
    });
  }

  // ── 7. ROLAGEM SINCRONIZADA (SYNC SCROLL) ──────────────────────────────────
  function inicializarRolagemSincronizada() {
    let bloqueioScroll = false;

    function sincronizar(origem, destino) {
      if (bloqueioScroll) return;
      bloqueioScroll = true;

      const maxOrigem = origem.scrollHeight - origem.clientHeight;
      const maxDestino = destino.scrollHeight - destino.clientHeight;

      if (maxOrigem > 0 && maxDestino > 0) {
        const proporcao = origem.scrollTop / maxOrigem;
        destino.scrollTop = proporcao * maxDestino;
      }

      requestAnimationFrame(() => {
        bloqueioScroll = false;
      });
    }

    dom.inputTexto.addEventListener('scroll', () => sincronizar(dom.inputTexto, dom.viewerTexto));
    dom.viewerTexto.addEventListener('scroll', () => sincronizar(dom.viewerTexto, dom.inputTexto));
  }

  // ── 7b. LOTE DE DOCUMENTOS ─────────────────────────────────────────────────
  const ICONES_LOTE = {
    aguardando: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
    processando: '<span class="spinner"></span>',
    pronto: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    falhou: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>',
    ressalva: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>'
  };

  function motivoDeRecusa(file) {
    const nome = file.name.toLowerCase();
    if (!nome.endsWith('.pdf') && !nome.endsWith('.docx')) return 'formato não suportado';
    if (file.size / (1024 * 1024) > 40) return 'mais de 40 MB';
    return null;
  }

  // Um arquivo segue o fluxo de sempre; dois ou mais abrem o lote
  function receberArquivos(lista) {
    const arquivos = Array.from(lista);
    if (!arquivos.length) return;
    if (state.emRevisao) {
      mostrarToast('Volte ao lote para acrescentar arquivos.', 'error');
    } else if (state.lote) {
      acrescentarAoLote(arquivos);
    } else if (arquivos.length === 1) {
      carregarArquivo(arquivos[0]);
    } else if (state.processando) {
      mostrarToast('Aguarde o documento atual terminar antes de abrir um lote.', 'error');
    } else {
      acrescentarAoLote(arquivos);
    }
  }

  function acrescentarAoLote(arquivos) {
    if (state.loteRodando) {
      mostrarToast('Aguarde o lote terminar para acrescentar arquivos.', 'error');
      return;
    }
    const chave = f => `${f.name}|${f.size}|${f.lastModified}`;
    const presentes = new Set((state.lote || []).map(item => chave(item.file)));
    const novos = arquivos.filter(f => !presentes.has(chave(f)) && presentes.add(chave(f)));
    const total = (state.lote || []).length + novos.length;
    if (total > LOTE_MAX_ARQUIVOS) {
      mostrarToast(`O lote aceita até ${LOTE_MAX_ARQUIVOS} arquivos, e a seleção somaria ${total}. Nenhum foi acrescentado.`, 'error', 6000);
      return;
    }

    const recusados = novos.filter(motivoDeRecusa);
    if (recusados.length) {
      mostrarToast(`Não entraram: ${recusados.map(f => `${f.name} (${motivoDeRecusa(f)})`).join(', ')}.`, 'error', 7000);
    }
    const aceitos = novos.filter(f => !motivoDeRecusa(f));
    if (!aceitos.length) return;
    if (!state.lote) {
      if (aceitos.length === 1) {
        carregarArquivo(aceitos[0]);
        return;
      }
      limparTudo();
      state.lote = [];
      mostrarTela('lote');
    }
    aceitos.forEach(file => state.lote.push({
      file, status: 'aguardando', data: null, erro: '', nomesManuais: '', naoTarjar: [], cobrirPaginas: true
    }));
    renderizarLote();
  }

  // 'lote' mostra a lista; 'documento' mostra a tela de um documento
  function mostrarTela(tela) {
    const lote = tela === 'lote';
    dom.batchPanel.style.display = lote ? '' : 'none';
    dom.workspaceGrid.style.display = lote ? 'none' : '';
    if (lote) {
      dom.statsSection.style.display = 'none';
      dom.reviewSection.style.display = 'none';
      dom.auditSection.style.display = 'none';
    }
  }

  function sairDoLote() {
    state.lote = null;
    mostrarTela('documento');
    limparTudo();
  }

  function removerDoLote(item) {
    state.lote.splice(state.lote.indexOf(item), 1);
    if (state.lote.length === 0) {
      sairDoLote();
    } else if (state.lote.length === 1 && state.lote[0].status === 'aguardando') {
      const restante = state.lote[0].file; // um só documento volta para a tela de sempre
      sairDoLote();
      carregarArquivo(restante);
    } else {
      renderizarLote();
    }
  }

  function textoPaginasNaoLidas(data) {
    const info = data.paginas_nao_tarjaveis || {};
    const paginas = [...new Set([...(info.texto_ilegivel || []), ...(info.imagem || [])])].sort((a, b) => a - b);
    if (!paginas.length) return '';
    return paginas.length === 1
      ? ` · página ${paginas[0]} não lida (imagem ou texto ilegível)`
      : ` · páginas ${formatarPaginas(paginas)} não lidas (imagem ou texto ilegível)`;
  }

  function botaoDeLinha(rotulo, acao, desabilitado = false, dica = '') {
    const botao = document.createElement('button');
    botao.className = 'btn-secondary btn-row-action';
    botao.textContent = rotulo;
    botao.disabled = desabilitado;
    if (dica) botao.title = dica;
    botao.addEventListener('click', acao);
    return botao;
  }

  function linhaDoLote(item) {
    const linha = document.createElement('li');
    linha.className = 'batch-item';
    // Pronto com páginas não lidas: o .txt sai incompleto, e a linha precisa mostrar isso
    const naoLidas = item.status === 'pronto' ? textoPaginasNaoLidas(item.data) : '';
    const situacao = naoLidas ? 'ressalva' : item.status;
    linha.innerHTML = '<div class="batch-item-doc"><strong></strong><span></span></div>' +
      `<div class="batch-status batch-status-${situacao}">${ICONES_LOTE[situacao]}<span></span></div>` +
      '<div class="batch-item-acoes"></div>';
    linha.querySelector('.batch-item-doc strong').textContent = item.file.name;
    linha.querySelector('.batch-item-doc span').textContent = `${formatarNumero(item.file.size / 1024, 1)} KB`;
    linha.querySelector('.batch-status > span:last-child').textContent = {
      aguardando: () => 'Aguardando',
      processando: () => 'Processando…',
      pronto: () => naoLidas ? `Pronto com ressalva${naoLidas}` : 'Pronto',
      falhou: () => `Falhou: ${item.erro}`
    }[item.status]();

    const acoes = linha.querySelector('.batch-item-acoes');
    const depois = state.loteRodando ? 'Disponível quando o lote terminar' : '';
    if (item.status === 'pronto') {
      acoes.append(
        botaoDeLinha('Revisar', () => abrirRevisao(item), state.loteRodando, depois),
        botaoDeLinha('Baixar', () => baixarArquivoTexto(item.data.texto_anonimizado, nomeDoTxt(item.data.nome_arquivo)))
      );
    } else if (item.status === 'falhou' && !item.definitivo) {
      acoes.append(botaoDeLinha('Tentar novamente', () => {
        item.status = 'aguardando';
        processarLote();
      }, state.loteRodando, depois));
    }
    if (item.status === 'aguardando' || item.status === 'falhou') {
      acoes.append(botaoDeLinha('Remover', () => removerDoLote(item), state.loteRodando, depois));
    }
    return linha;
  }

  function renderizarLote() {
    if (!state.lote) return;
    const total = state.lote.length;
    const prontos = state.lote.filter(i => i.status === 'pronto').length;
    const pendentes = state.lote.filter(i => i.status === 'aguardando').length;
    const rodando = state.loteRodando;
    const comRessalva = state.lote.filter(i => i.status === 'pronto' && textoPaginasNaoLidas(i.data)).length;

    dom.batchList.replaceChildren(...state.lote.map(linhaDoLote));
    dom.batchCounter.textContent = !rodando && pendentes === total
      ? `${total} de ${LOTE_MAX_ARQUIVOS} arquivos`
      : `${prontos} de ${total} prontos${comRessalva ? ` · ${comRessalva} com ressalva` : ''}`;
    dom.batchAlerta.style.display = prontos ? 'flex' : 'none';
    dom.batchRotulo.textContent = `Anonimizar ${pendentes} ${pendentes === 1 ? 'documento' : 'documentos'} (Ctrl+Enter)`;
    dom.btnLoteAnonimizar.style.display = !rodando && pendentes ? '' : 'none';
    dom.btnLoteCancelar.style.display = rodando ? '' : 'none';
    dom.btnLoteCancelar.disabled = state.loteCancelar;
    dom.btnLoteCancelar.textContent = state.loteCancelar ? 'Cancelando após este documento...' : 'Cancelar';
    dom.btnLoteLimpar.style.display = rodando ? 'none' : '';
    dom.btnLoteAdicionar.style.display = rodando || total >= LOTE_MAX_ARQUIVOS ? 'none' : '';
    dom.btnLoteBaixar.style.display = prontos ? '' : 'none';
  }

  // Devolve false quando não se sabe se o servidor terminou (tempo esgotado ou conexão perdida)
  async function processarItemDoLote(item) {
    const formData = new FormData();
    formData.append('file', item.file);
    formData.append('lote', 'true');
    item.nomesManuais.split('\n').map(n => n.trim()).filter(Boolean).forEach(n => formData.append('nomes_manuais', n));
    item.naoTarjar.forEach(t => formData.append('nao_tarjar', t));

    const controle = new AbortController();
    const relogio = setTimeout(() => controle.abort(), LOTE_TEMPO_MAXIMO_MS);
    try {
      const response = await fetch(`${API_BASE}/api/v1/anonimizar-arquivo`, { method: 'POST', body: formData, signal: controle.signal });
      const data = JSON.parse(await response.text());
      if (!response.ok || !data.sucesso) {
        item.status = 'falhou';
        item.erro = data.erro || data.detail || `erro no processamento (${response.status})`;
        // recusa do próprio documento (tamanho, sem texto, corrompido): repetir daria o mesmo resultado
        item.definitivo = response.ok;
      } else {
        item.status = 'pronto';
        item.data = data;
        definirStatusMotor('online');
      }
      return true;
    } catch (err) {
      console.error(err);
      item.status = 'falhou';
      item.erro = controle.signal.aborted ? 'tempo esgotado' : 'o servidor não respondeu como esperado';
      return false;
    } finally {
      clearTimeout(relogio);
    }
  }

  // Sem isso, o próximo documento entraria na fila atrás do que ainda está no servidor
  async function aguardarServidorLivre() {
    const limite = Date.now() + LOTE_TEMPO_MAXIMO_MS;
    while (Date.now() < limite && !state.loteCancelar) {
      try {
        const response = await fetch(`${API_BASE}/health`, { cache: 'no-store' });
        if (response.ok && !(await response.json()).em_andamento) return true;
      } catch (err) { /* tenta de novo */ }
      await new Promise(resolver => setTimeout(resolver, 5000));
    }
    return false;
  }

  async function processarLote() {
    if (!state.lote || state.loteRodando) return;
    state.loteRodando = true;
    state.loteCancelar = false;
    let item;
    while (!state.loteCancelar && (item = state.lote.find(i => i.status === 'aguardando'))) {
      item.status = 'processando';
      renderizarLote();
      const respondeu = await processarItemDoLote(item);
      renderizarLote();
      if (!respondeu && state.lote.some(i => i.status === 'aguardando') && !(await aguardarServidorLivre())) {
        if (!state.loteCancelar) {
          mostrarToast('O servidor continua ocupado. Tente os documentos restantes daqui a alguns minutos.', 'error', 7000);
        }
        break;
      }
    }
    state.loteRodando = false;
    state.loteCancelar = false;
    renderizarLote();
    const prontos = state.lote.filter(i => i.status === 'pronto').length;
    const falhas = state.lote.filter(i => i.status === 'falhou').length;
    mostrarToast(`Lote: ${prontos} pronto(s), ${falhas} com falha.`, falhas ? 'error' : 'success', 6000);
  }

  async function baixarTodosDoLote() {
    const prontos = state.lote.filter(i => i.status === 'pronto');
    for (const item of prontos) {
      baixarArquivoTexto(item.data.texto_anonimizado, nomeDoTxt(item.data.nome_arquivo), false);
      await new Promise(resolver => setTimeout(resolver, 300)); // em rajada, o navegador descarta downloads
    }
    mostrarToast(`${prontos.length} download(s) iniciado(s). Se o navegador pedir permissão para vários arquivos, autorize.`, 'success', 6000);
  }

  function alternarBotoesDeRevisao(emRevisao) {
    dom.btnVoltarLote.style.display = emRevisao ? '' : 'none';
    [dom.btnAnexarArquivo, dom.btnRemoverArquivo, dom.btnLimpar]
      .forEach(botao => { botao.style.display = emRevisao ? 'none' : ''; });
  }

  // Abre um documento do lote na tela de sempre, com o resultado e a revisão dele
  function abrirRevisao(item) {
    if (state.loteRodando) return;
    mostrarTela('documento');
    limparTudo();
    state.emRevisao = item;
    alternarBotoesDeRevisao(true);
    state.naoTarjar = item.naoTarjar.slice();
    dom.reviewNomes.value = item.nomesManuais;
    dom.reviewCobrirPaginas.checked = item.cobrirPaginas;
    mostrarArquivoAnexado(item.file);
    dom.inputTexto.value = item.data.texto_extraido || '';
    dom.charCounter.textContent = `${dom.inputTexto.value.length.toLocaleString('pt-BR')} caracteres`;
    state.resultados = item.data;
    renderizarResultados(item.data);
    renderizarAuditoriaEEstatisticas(item.data);
    window.scrollTo(0, 0);
  }

  function voltarAoLote() {
    const item = state.emRevisao;
    if (!item || state.processando) return;
    item.data = state.resultados;
    item.naoTarjar = state.naoTarjar.slice();
    item.nomesManuais = dom.reviewNomes.value;
    item.cobrirPaginas = dom.reviewCobrirPaginas.checked;
    state.emRevisao = null;
    limparTudo();
    alternarBotoesDeRevisao(false);
    mostrarTela('lote');
    renderizarLote();
  }

  // ── 8. INICIALIZAÇÃO E EVENT LISTENERS ─────────────────────────────────────
  function inicializarEventos() {
    // Tema
    aplicarTema(state.theme);
    dom.themeToggle.addEventListener('click', alternarTema);

    // Banner de Privacidade
    dom.privacyToggle.addEventListener('click', () => {
      dom.privacyCard.classList.toggle('open');
    });

    // Entrada de Texto
    dom.inputTexto.addEventListener('input', () => {
      const len = dom.inputTexto.value.length;
      dom.charCounter.textContent = `${len.toLocaleString('pt-BR')} caracteres`;
      dom.btnAnonimizar.disabled = len === 0 && !state.activeFile;
    });

    dom.inputTexto.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!dom.btnAnonimizar.disabled) {
          processarUniversal();
        }
      }
    });

    // Botões de Ação
    dom.btnAnonimizar.addEventListener('click', processarUniversal);
    dom.btnLimpar.addEventListener('click', limparTudo);
    dom.btnToggleHighlight.addEventListener('click', alternarHighlight);

    dom.btnCopiar.addEventListener('click', () => {
      if (state.resultados) {
        copiarParaClipboard(state.resultados.texto_anonimizado, 'Texto copiado com sucesso para a Área de Transferência.');
      }
    });

    dom.btnDownload.addEventListener('click', () => {
      if (state.resultados) {
        // Nome do documento de onde veio o resultado (não o anexado agora)
        baixarArquivoTexto(state.resultados.texto_anonimizado, nomeDoTxt(state.resultados.nome_arquivo));
      }
    });

    dom.btnDownloadPdf.addEventListener('click', baixarPdfTarjado);

    // Revisão humana
    dom.btnRevisaoNomes.addEventListener('click', processarUniversal);
    dom.auditTableBody.addEventListener('click', (e) => {
      const botao = e.target.closest('.btn-row-action');
      if (botao) retirarTarja(botao.dataset.trecho);
    });
    dom.reviewLiberadosChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.filter-chip');
      if (!chip) return;
      state.naoTarjar.splice(Number(chip.dataset.indice), 1);
      processarUniversal();
    });

    // Anexar Arquivo via Botão
    dom.btnAnexarArquivo.addEventListener('click', () => dom.fileInputUniversal.click());
    dom.fileInputUniversal.addEventListener('change', (e) => {
      const quantos = (e.target.files || []).length;
      if (quantos) receberArquivos(e.target.files);
      if (quantos > 1) e.target.value = '';
    });

    dom.btnRemoverArquivo.addEventListener('click', removerArquivo);

    // Drag & Drop sobre o painel de entrada e sobre o painel do lote
    [dom.panelInput, dom.batchPanel].forEach(painel => {
      ['dragenter', 'dragover'].forEach(eventName => {
        painel.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          painel.classList.add('dragover');
        });
      });

      ['dragleave', 'drop'].forEach(eventName => {
        painel.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          painel.classList.remove('dragover');
        });
      });

      painel.addEventListener('drop', (e) => {
        if (e.dataTransfer.files) receberArquivos(e.dataTransfer.files);
      });
    });

    // Suporte a colar arquivos diretamente do Windows Explorer (Ctrl+V)
    window.addEventListener('paste', (e) => {
      const arquivos = Array.from((e.clipboardData && e.clipboardData.files) || []);
      if (arquivos.some(f => /\.(pdf|docx)$/i.test(f.name))) {
        e.preventDefault();
        receberArquivos(arquivos);
      }
    });

    // Lote
    dom.btnLoteAdicionar.addEventListener('click', () => dom.fileInputLote.click());
    dom.fileInputLote.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length) acrescentarAoLote(Array.from(e.target.files));
      e.target.value = '';
    });
    dom.btnLoteAnonimizar.addEventListener('click', processarLote);
    dom.btnLoteCancelar.addEventListener('click', () => {
      state.loteCancelar = true;
      renderizarLote();
    });
    dom.btnLoteLimpar.addEventListener('click', sairDoLote);
    dom.btnLoteBaixar.addEventListener('click', baixarTodosDoLote);
    dom.btnVoltarLote.addEventListener('click', voltarAoLote);
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && state.lote && !state.emRevisao) {
        e.preventDefault();
        processarLote();
      }
    });
    window.addEventListener('beforeunload', (e) => {
      if (state.lote && (state.loteRodando || state.lote.some(i => i.status === 'pronto'))) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    // Filtros de Auditoria
    dom.auditFilterChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.filter-chip');
      if (!chip) return;

      dom.auditFilterChips.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');

      state.filtroEntidadeAtual = chip.dataset.filter;
      if (state.resultados) {
        renderizarLinhasTabela(state.resultados.entidades_detectadas || [], state.filtroEntidadeAtual);
      }
    });

    // Rolagem Sincronizada
    inicializarRolagemSincronizada();

    // Status do motor: ao abrir e a cada 30 segundos
    verificarMotor();
    setInterval(verificarMotor, 30000);
  }

  document.addEventListener('DOMContentLoaded', inicializarEventos);

})();
