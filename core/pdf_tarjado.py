"""Gera o PDF tarjado a partir do PDF original e dos trechos trocados pelo motor.

Usa a redacao do PyMuPDF: o texto debaixo da tarja e removido do arquivo (nao fica escondido sob um
retangulo), e o restante do PDF continua pesquisavel. Os metadados sao apagados.

Campos e anotacoes visiveis sao incorporados a pagina antes da tarja. Links externos, marcadores,
anexos, miniaturas, formulario e texto alternativo sao apagados, porque a tarja nao os alcanca.

As posicoes dos trechos referem-se ao texto extraido por extrair_texto_de_pdf (core/app_services.py),
que concatena texto_da_pagina() de cada pagina (core/pdf_texto.py).
"""

import fitz  # PyMuPDF

from core.pdf_texto import FLAGS_RAWDICT_SO_TEXTO, texto_da_pagina

# A caixa de cada caractere vai do topo das maiusculas ao fim das descendentes e pode invadir a linha
# vizinha. Por isso a REMOCAO usa uma faixa estreita no meio da letra (so toca a propria linha), e a
# tarja PINTADA, desenhada depois, tem a altura visual da letra.
_FAIXA_REMOCAO = (0.55, 0.05)  # acima e abaixo da linha de base, em fracao do tamanho da fonte
_FAIXA_TARJA = (0.80, 0.22)
_SEM_IMAGENS = getattr(fitz, "PDF_REDACT_IMAGE_NONE", 0)
_SEM_TRACOS = getattr(fitz, "PDF_REDACT_LINE_ART_NONE", 0)


def _caracteres_da_pagina(pagina):
    """Texto da pagina reconstruido caractere a caractere, com (x0, x1, linha de base, tamanho) de cada um.

    Caractere de linha que nao corre da esquerda para a direita (texto girado, como no extrato do CNIS
    impresso de lado) recebe ja o par (retangulo de remocao, retangulo pintado). Quebra de linha recebe None.
    """
    texto, caixas = [], []
    for bloco in pagina.get_text("rawdict", flags=FLAGS_RAWDICT_SO_TEXTO)["blocks"]:
        if bloco.get("type") != 0:
            continue
        for linha in bloco["lines"]:
            direcao = linha["dir"]
            horizontal = abs(direcao[1]) < 1e-3 and direcao[0] > 0
            for span in linha["spans"]:
                for caractere in span["chars"]:
                    texto.append(caractere["c"])
                    if horizontal:
                        x0, _, x1, _ = caractere["bbox"]
                        caixas.append((x0, x1, caractere["origin"][1], span["size"]))
                    else:
                        caixas.append(tuple(
                            _faixa_girada(caractere, span["size"], direcao, faixa)
                            for faixa in (_FAIXA_REMOCAO, _FAIXA_TARJA)
                        ))
            texto.append("\n")
            caixas.append(None)
    return "".join(texto), caixas


def _faixa(x0, x1, base, tamanho, faixa):
    acima, abaixo = faixa
    return fitz.Rect(x0, base - acima * tamanho, x1, base + abaixo * tamanho)


def _faixa_girada(caractere, tamanho, direcao, faixa):
    """A mesma faixa de _faixa para um caractere de linha com outra direcao.

    Ao longo da linha, cobre a caixa do caractere; na perpendicular, vai de 'abaixo' a 'acima' da linha
    de base, no sentido em que a letra "sobe" (a esquerda da direcao da linha).
    """
    acima, abaixo = faixa
    dx, dy = direcao
    sobe = (dy, -dx)
    ox, oy = caractere["origin"]
    x0, y0, x1, y1 = caractere["bbox"]
    ao_longo = [(x - ox) * dx + (y - oy) * dy for x in (x0, x1) for y in (y0, y1)]
    pontos = [
        fitz.Point(ox + dx * a + sobe[0] * t, oy + dy * a + sobe[1] * t)
        for a in (min(ao_longo), max(ao_longo))
        for t in (-abaixo * tamanho, acima * tamanho)
    ]
    retangulo = fitz.Rect(pontos[0], pontos[0])
    for ponto in pontos[1:]:
        retangulo |= ponto
    return retangulo


def _tarjas(pagina, texto_pagina, trechos, caixas=None):
    """Lista de (retangulo de remocao, retangulo pintado) para os trechos da pagina.

    caixas vem de texto_da_pagina() quando a pagina foi remontada; senao, e reconstruida aqui.
    """
    texto_reconstruido = texto_pagina
    if caixas is None:
        texto_reconstruido, caixas = _caracteres_da_pagina(pagina)
    tarjas = []
    if texto_reconstruido == texto_pagina:
        for inicio, fim in trechos:
            atual = None  # [x0, x1, base, tamanho] da tarja em montagem nesta linha
            girada = None  # (remocao, pintada) da tarja em montagem numa linha de texto girado
            for caixa in caixas[inicio:fim] + [None]:
                if caixa is None:  # quebra de linha (ou fim do trecho): fecha a tarja desta linha
                    if atual is not None:
                        tarjas.append((_faixa(*atual, _FAIXA_REMOCAO), _faixa(*atual, _FAIXA_TARJA)))
                    if girada is not None:
                        tarjas.append(girada)
                    atual = girada = None
                    continue
                if len(caixa) == 2:
                    girada = caixa if girada is None else (girada[0] | caixa[0], girada[1] | caixa[1])
                    continue
                x0, x1, base, tamanho = caixa
                if atual is None:
                    atual = [x0, x1, base, tamanho]
                else:
                    atual = [min(atual[0], x0), max(atual[1], x1), max(atual[2], base), max(atual[3], tamanho)]
        return tarjas
    # Plano B (texto da pagina nao reconstruido): procura o trecho na pagina; pode tarjar a mais.
    for inicio, fim in trechos:
        for pedaco in texto_pagina[inicio:fim].split("\n"):
            if pedaco.strip():
                tarjas.extend((r, r) for r in pagina.search_for(pedaco.strip()))
    return tarjas


# Aviso escrito na pagina coberta: o que foi feito, por que, e o que fazer.
_AVISO_TITULO = "Página ocultada para proteger dados pessoais."
_AVISO_MOTIVO = {
    "imagem": (
        "Esta página é uma imagem (foto ou documento digitalizado), e o anonimizador não consegue "
        "tarjar só os dados que estão dentro dela."
    ),
    "texto_ilegivel": (
        "O texto desta página usa uma fonte que o anonimizador não consegue ler, por isso ele não "
        "consegue tarjar só os dados pessoais."
    ),
}
_AVISO_CONSULTA = "Consulte o documento original, se necessário."


def _cobrir_pagina(pagina, motivo):
    """Remove texto, imagens e desenhos da pagina inteira e a pinta de preto, com um aviso."""
    pagina.add_redact_annot(pagina.rect, fill=(0, 0, 0))
    pagina.apply_redactions(
        images=getattr(fitz, "PDF_REDACT_IMAGE_REMOVE", 2),
        graphics=getattr(fitz, "PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED", 2),
    )
    margem = 0.1 * pagina.rect.width
    caixa = fitz.Rect(margem, pagina.rect.height / 2 - 80, pagina.rect.width - margem, pagina.rect.height / 2 + 80)
    aviso = f"{_AVISO_TITULO}\n\n{_AVISO_MOTIVO[motivo]} {_AVISO_CONSULTA}"
    pagina.insert_textbox(caixa, aviso, fontsize=12, color=(1, 1, 1), align=fitz.TEXT_ALIGN_CENTER)


_NAO_EXIBIDA = fitz.PDF_ANNOT_IS_HIDDEN | fitz.PDF_ANNOT_IS_NO_VIEW


def _oculta(documento, xref):
    tipo, valor = documento.xref_get_key(xref, "F")
    return tipo == "int" and bool(int(valor) & _NAO_EXIBIDA)


def _abrir_incorporando_anotacoes(conteudo_pdf):
    """Abre o PDF com os campos e as anotacoes visiveis desenhados no conteudo das paginas, onde a tarja os
    alcanca.

    As posicoes dos trechos foram calculadas sobre o texto do PDF original. Se a incorporacao mudar esse
    texto, devolve o original: os campos e anotacoes sao entao apagados inteiros ao final, o que perde
    conteudo visivel, mas nao vaza nem desloca tarja.
    """
    documento = fitz.open(stream=conteudo_pdf, filetype="pdf")
    if not any(pagina.first_annot or pagina.first_widget for pagina in documento):
        return documento
    textos = [texto_da_pagina(pagina)[0] for pagina in documento]
    for pagina in documento:
        # bake() desenharia tambem o que esta oculto.
        for campo in list(pagina.widgets()):
            if _oculta(documento, campo.xref):
                pagina.delete_widget(campo)
        for anotacao in list(pagina.annots()):
            if _oculta(documento, anotacao.xref):
                pagina.delete_annot(anotacao)
    # Anotacoes antes dos campos: e a ordem em que a extracao de texto os le.
    documento.bake(annots=True, widgets=False)
    documento.bake(annots=False, widgets=True)
    # Reaberto, porque uma pagina ainda em memoria mostraria o texto de antes do bake.
    incorporado = fitz.open(stream=documento.tobytes(), filetype="pdf")
    documento.close()
    if [texto_da_pagina(pagina)[0] for pagina in incorporado] == textos:
        return incorporado
    print("AVISO: campos e anotações do PDF não puderam ser incorporados e serão apagados inteiros.")
    incorporado.close()
    return fitz.open(stream=conteudo_pdf, filetype="pdf")


def _remover_conteudo_fora_da_pagina(documento):
    """Apaga o que guarda dados fora do conteudo das paginas e, por isso, escapa da tarja."""
    for pagina in documento:
        for campo in list(pagina.widgets()):
            pagina.delete_widget(campo)
        for anotacao in list(pagina.annots()):
            pagina.delete_annot(anotacao)
        for link in pagina.get_links():
            if link["kind"] != fitz.LINK_GOTO:  # salto para outra pagina do PDF nao leva texto
                pagina.delete_link(link)
        if documento.xref_get_key(pagina.xref, "Thumb")[0] != "null":  # miniatura da pagina sem tarja
            documento.xref_set_key(pagina.xref, "Thumb", "null")
    documento.set_toc([])
    for nome in documento.embfile_names():
        documento.embfile_del(nome)
    catalogo = documento.pdf_catalog()
    # AcroForm guarda o formulario XFA; StructTreeRoot, o texto alternativo de PDF marcado.
    for chave in ("AcroForm", "StructTreeRoot", "MarkInfo"):
        if documento.xref_get_key(catalogo, chave)[0] != "null":
            documento.xref_set_key(catalogo, chave, "null")


def gerar_pdf_tarjado(conteudo_pdf, trechos_tarjados, paginas_cobrir=None):
    """Devolve os bytes do PDF com tarja preta sobre cada trecho (inicio, fim) do texto extraido.

    paginas_cobrir: paginas cobertas por inteiro, por nao poderem ser tarjadas trecho a trecho, no
    formato de paginas_nao_tarjaveis (core/pdf_texto.py): {"texto_ilegivel": [...], "imagem": [...]},
    com numeros a partir de 1. O motivo escolhe o texto do aviso.
    """
    motivo_por_pagina = {
        numero: motivo for motivo, numeros in (paginas_cobrir or {}).items() for numero in numeros
    }
    with _abrir_incorporando_anotacoes(conteudo_pdf) as documento:
        deslocamento = 0
        for numero, pagina in enumerate(documento, start=1):
            texto_pagina, caixas = texto_da_pagina(pagina)
            fim_pagina = deslocamento + len(texto_pagina)
            if numero in motivo_por_pagina:
                _cobrir_pagina(pagina, motivo_por_pagina[numero])
                deslocamento = fim_pagina
                continue
            trechos_pagina = [
                (max(inicio, deslocamento) - deslocamento, min(fim, fim_pagina) - deslocamento)
                for inicio, fim in trechos_tarjados
                if inicio < fim_pagina and fim > deslocamento
            ]
            tarjas = _tarjas(pagina, texto_pagina, trechos_pagina, caixas) if trechos_pagina else []
            if tarjas:
                for remocao, _ in tarjas:
                    pagina.add_redact_annot(remocao, fill=False)
                pagina.apply_redactions(images=_SEM_IMAGENS, graphics=_SEM_TRACOS)
                for _, pintada in tarjas:
                    pagina.draw_rect(pintada, color=None, fill=(0, 0, 0))
            deslocamento = fim_pagina
        _remover_conteudo_fora_da_pagina(documento)
        documento.set_metadata({})
        documento.del_xml_metadata()
        return documento.tobytes(garbage=4, deflate=True)
