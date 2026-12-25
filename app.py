# Nome do arquivo: app.py (anonimizador_sinergia)
# Versão 0.97 - Versão Beta

import asyncio
import os
import tempfile
import time
import gradio as gr
from dotenv import load_dotenv
from fastapi import FastAPI, Request, File, Form, UploadFile, HTTPException
from fastapi.responses import RedirectResponse, FileResponse, JSONResponse, Response
from urllib.parse import quote
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from fastapi.staticfiles import StaticFiles
from typing import List, Optional
from pydantic import BaseModel
import uvicorn
from core.config import (
    COLUNAS_ENTIDADES_DETECTADAS,
    ESTADO_VAZIO_PDF_ANONIMIZADO,
    ESTADO_VAZIO_PDF_ORIGINAL,
    ESTADO_VAZIO_TEXTO_ANONIMIZADO,
    LIMITE_LOTE_CARACTERES,
    LOGO_FILE_PATH,
    PLACEHOLDER_NOME_PARTE_INTERNO,
    RESUMO_VAZIO_PDF,
    RESUMO_VAZIO_TEXTO,
)
from core.operators import obter_operadores_anonimizacao
from core.app_services import (
    dataframe_entidades_vazio as service_dataframe_entidades_vazio,
    extrair_texto_de_pdf as service_extrair_texto_de_pdf,
    gerar_resumo_processamento as service_gerar_resumo_processamento,
)
from core.engine_setup import carregar_analyzer_engine, carregar_anonymizer_engine
from core.pdf_tarjado import gerar_pdf_tarjado
from core.pdf_texto import paginas_nao_tarjaveis
import fitz  # PyMuPDF
from core.pipeline import executar_pipeline_anonimizacao
from core.resources import (
    LISTA_ESTADO_CIVIL,
    LISTA_ESTADOS_CAPITAIS_BR,
    LISTA_NOMES_COMUNS,
    LISTA_ORGANIZACOES_CONHECIDAS,
    LISTA_TERMOS_COMUNS,
    LISTA_TITULOS_LEGAIS,
    TERMOS_CABECALHO_LEGAL_NAO_ANONIMIZAR,
)
from core.text_filters import (
    anonimizar_nomes_pf_metadados,
    anonimizar_por_lista_nomes_comuns,
    anonimizar_nomes_extraidos,
    extrair_nomes_parte_alvo,
    extrair_nomes_pessoais_contextuais,
    filtrar_resultados_analise,
    normalizar_placeholders_nome_parte,
)
from core.interface_builder import criar_interface_gradio
from core.ui_handlers import (
    atualizar_estado_botao_pdf as ui_atualizar_estado_botao_pdf,
    atualizar_estado_botao_texto as ui_atualizar_estado_botao_texto,
    desativar_botao as ui_desativar_botao,
    limpar_texto_area as ui_limpar_texto_area,
    processar_arquivo_pdf as ui_processar_arquivo_pdf,
    processar_texto_area as ui_processar_texto_area,
)

# Carrega as variáveis de ambiente do arquivo .env (opcional, mas bom manter)
load_dotenv()

from core.anonymizer_service import (
    analyzer_engine,
    anonymizer_engine,
    executar_anonimizacao as _anonimizar_logica,
    operadores,
)

def dataframe_entidades_vazio():
    return service_dataframe_entidades_vazio(COLUNAS_ENTIDADES_DETECTADAS)


def gerar_resumo_processamento(df_resultados, origem, tempo_segundos=None, info_metadado_pdf=None):
    return service_gerar_resumo_processamento(df_resultados, origem, tempo_segundos, info_metadado_pdf)

def extrair_texto_de_pdf(caminho_arquivo_pdf):
    return service_extrair_texto_de_pdf(caminho_arquivo_pdf)

def atualizar_estado_botao_texto(texto_original):
    return ui_atualizar_estado_botao_texto(texto_original)


def atualizar_estado_botao_pdf(arquivo_temp):
    return ui_atualizar_estado_botao_pdf(arquivo_temp)


def desativar_botao():
    return ui_desativar_botao()


def processar_texto_area(texto_original):
    return ui_processar_texto_area(
        texto_original=texto_original,
        anonimizar_logica_fn=_anonimizar_logica,
        dataframe_entidades_vazio_fn=dataframe_entidades_vazio,
        gerar_resumo_processamento_fn=gerar_resumo_processamento,
        estado_vazio_texto_anonimizado=ESTADO_VAZIO_TEXTO_ANONIMIZADO,
        resumo_vazio_texto=RESUMO_VAZIO_TEXTO,
    )


def limpar_texto_area():
    return ui_limpar_texto_area(
        dataframe_entidades_vazio_fn=dataframe_entidades_vazio,
        estado_vazio_texto_anonimizado=ESTADO_VAZIO_TEXTO_ANONIMIZADO,
        resumo_vazio_texto=RESUMO_VAZIO_TEXTO,
    )


def processar_arquivo_pdf(arquivo_temp, progress=gr.Progress()):
    return ui_processar_arquivo_pdf(
        arquivo_temp=arquivo_temp,
        anonimizar_logica_fn=_anonimizar_logica,
        extrair_texto_de_pdf_fn=extrair_texto_de_pdf,
        gerar_resumo_processamento_fn=gerar_resumo_processamento,
        dataframe_entidades_vazio_fn=dataframe_entidades_vazio,
        estado_vazio_pdf_original=ESTADO_VAZIO_PDF_ORIGINAL,
        estado_vazio_pdf_anonimizado=ESTADO_VAZIO_PDF_ANONIMIZADO,
        resumo_vazio_pdf=RESUMO_VAZIO_PDF,
        progress=progress,
    )

import docx
import io

def extrair_texto_de_docx(arquivo_bytes: bytes):
    """Extrai texto e tabelas de um arquivo Word (.docx). Retorna (texto, erro)."""
    try:
        doc = docx.Document(io.BytesIO(arquivo_bytes))
        paragrafos = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                linha = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if linha:
                    paragrafos.append(linha)
        texto = "\n\n".join(paragrafos)
        if not texto.strip():
            return "", "O documento DOCX está vazio ou não contém texto legível."
        return texto, None
    except Exception as e:
        return "", f"Erro ao processar arquivo Word (.docx): {str(e)}"

# ── REST API ──────────────────────────────────────────────────────────────────
from fastapi.middleware.cors import CORSMiddleware

fastapi_app = FastAPI(title="Anonimizador Sinergia API")

# Habilita CORS para testes locais em qualquer porta (incluindo Live Server 5501)
fastapi_app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# O processamento roda fora do laço que atende as conexões, para o servidor continuar respondendo.
# Uma única thread: um pedido por vez, como antes, porque o PyMuPDF não admite uso simultâneo em várias.
_fila_de_processamento = ThreadPoolExecutor(max_workers=1)
_pedidos_em_andamento = 0  # informado pelo /health; o lote espera zerar antes de enviar o próximo


async def _processar_em_segundo_plano(funcao, *args, **kwargs):
    global _pedidos_em_andamento
    _pedidos_em_andamento += 1
    futuro = _fila_de_processamento.submit(partial(funcao, *args, **kwargs))

    def concluido(_):
        global _pedidos_em_andamento
        _pedidos_em_andamento -= 1

    # Descontado quando o trabalho termina, mesmo que o navegador já tenha desistido da resposta
    laco = asyncio.get_running_loop()
    futuro.add_done_callback(lambda f: laco.call_soon_threadsafe(concluido, f))
    return await asyncio.wrap_future(futuro)


class AnonimizarRequest(BaseModel):
    texto: str
    nomes_metadados: List[str] = []
    nomes_manuais: List[str] = []  # nomes a tarjar além do que o motor encontra
    nao_tarjar: List[str] = []  # trechos que não devem ser tarjados (valem mais que nomes_manuais)

@fastapi_app.post("/api/v1/anonimizar")
async def anonimizar_endpoint(req: AnonimizarRequest):
    inicio = time.time()
    texto_anon, df_entidades = await _processar_em_segundo_plano(
        _anonimizar_logica,
        req.texto,
        nomes_pf_metadados=set(req.nomes_metadados),
        nomes_manuais=req.nomes_manuais,
        nao_tarjar=req.nao_tarjar,
    )
    entidades = df_entidades.to_dict(orient="records") if not df_entidades.empty else []
    return {
        "texto_anonimizado": texto_anon,
        "entidades_detectadas": entidades,
        "tempo_processamento": round(time.time() - inicio, 3)
    }

def _paginas_nao_tarjaveis(conteudo_pdf):
    with fitz.open(stream=conteudo_pdf, filetype="pdf") as documento:
        return paginas_nao_tarjaveis(documento)


@fastapi_app.post("/api/v1/anonimizar-arquivo")
async def anonimizar_arquivo_endpoint(
    file: UploadFile = File(...),
    nomes_manuais: List[str] = Form([]),
    nao_tarjar: List[str] = Form([]),
    lote: bool = Form(False),  # arquivo de um lote: recusa texto acima de LIMITE_LOTE_CARACTERES
):
    """Endpoint Universal para processamento de arquivos PDF e Word (.docx)."""
    conteudo = await file.read()
    return await _processar_em_segundo_plano(
        _anonimizar_arquivo, file.filename, conteudo, nomes_manuais, nao_tarjar, lote
    )


def _anonimizar_arquivo(nome_arquivo, conteudo, nomes_manuais, nao_tarjar, lote):
    inicio = time.time()
    nome_lower = nome_arquivo.lower()

    if nome_lower.endswith(".docx"):
        texto_extraido, erro = extrair_texto_de_docx(conteudo)
        nomes_pf_metadados = set()
        info_metadado = {}
    elif nome_lower.endswith(".pdf"):
        with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
            tmp.write(conteudo)
            tmp_path = tmp.name
        try:
            texto_extraido, erro, nomes_pf_metadados = extrair_texto_de_pdf(tmp_path)
            info_metadado = {}
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
    else:
        raise HTTPException(
            status_code=400, 
            detail="Formato não suportado. Por favor, envie um arquivo PDF (.pdf) ou Word (.docx)."
        )

    if not erro and lote and len(texto_extraido) > LIMITE_LOTE_CARACTERES:
        erro = (
            f"Documento grande demais para o lote ({len(texto_extraido):,} caracteres; "
            f"o limite é {LIMITE_LOTE_CARACTERES:,}). Envie-o sozinho."
        ).replace(",", ".")

    if erro:
        return {
            "sucesso": False,
            "erro": erro,
            "nome_arquivo": nome_arquivo,
            "texto_extraido": "",
            "texto_anonimizado": "",
            "entidades_detectadas": [],
            "tempo_processamento": round(time.time() - inicio, 3)
        }

    texto_anon, df_entidades, metricas = _anonimizar_logica(
        texto_extraido,
        nomes_pf_metadados=nomes_pf_metadados,
        retornar_metricas=True,
        nomes_manuais=nomes_manuais,
        nao_tarjar=nao_tarjar,
    )
    entidades = df_entidades.to_dict(orient="records") if not df_entidades.empty else []
    if isinstance(metricas, dict) and "metadado" in metricas:
        info_metadado = metricas["metadado"]

    return {
        "sucesso": True,
        "erro": None,
        "nome_arquivo": nome_arquivo,
        "tipo_arquivo": "docx" if nome_lower.endswith(".docx") else "pdf",
        "texto_extraido": texto_extraido,
        "texto_anonimizado": texto_anon,
        "entidades_detectadas": entidades,
        "metadados_pdf": info_metadado,
        "paginas_nao_tarjaveis": _paginas_nao_tarjaveis(conteudo) if nome_lower.endswith(".pdf") else None,
        "tempo_processamento": round(time.time() - inicio, 3)
    }

@fastapi_app.post("/api/v1/anonimizar-pdf")
async def anonimizar_pdf_endpoint(
    file: UploadFile = File(...),
    nomes_manuais: List[str] = Form([]),
    nao_tarjar: List[str] = Form([]),
):
    return await anonimizar_arquivo_endpoint(file, nomes_manuais, nao_tarjar, False)

@fastapi_app.post("/api/v1/pdf-tarjado")
async def pdf_tarjado_endpoint(
    file: UploadFile = File(...),
    nomes_manuais: List[str] = Form([]),
    nao_tarjar: List[str] = Form([]),
    cobrir_paginas_nao_tarjaveis: bool = Form(False),
):
    """Devolve o PDF com tarja preta sobre os dados retirados (o texto sob a tarja é removido).

    Páginas que não podem ser tarjadas trecho a trecho (imagem, texto ilegível) são cobertas por
    inteiro se cobrir_paginas_nao_tarjaveis for verdadeiro; as que ficarem sem tarja vão no
    cabeçalho X-Paginas-Nao-Tarjadas.
    """
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="O PDF tarjado só pode ser gerado a partir de um arquivo PDF (.pdf).")
    conteudo = await file.read()
    return await _processar_em_segundo_plano(
        _tarjar_pdf, file.filename, conteudo, nomes_manuais, nao_tarjar, cobrir_paginas_nao_tarjaveis
    )


def _tarjar_pdf(nome_arquivo, conteudo, nomes_manuais, nao_tarjar, cobrir_paginas_nao_tarjaveis):
    with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
        tmp.write(conteudo)
        tmp_path = tmp.name
    try:
        texto_extraido, erro, nomes_pf_metadados = extrair_texto_de_pdf(tmp_path)
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
    if erro:
        raise HTTPException(status_code=422, detail=erro)

    _, _, metricas = _anonimizar_logica(
        texto_extraido,
        nomes_pf_metadados=nomes_pf_metadados,
        retornar_metricas=True,
        nomes_manuais=nomes_manuais,
        nao_tarjar=nao_tarjar,
    )
    nao_tarjaveis = _paginas_nao_tarjaveis(conteudo)
    paginas = sorted(set(nao_tarjaveis["texto_ilegivel"]) | set(nao_tarjaveis["imagem"]))
    pdf_bytes = gerar_pdf_tarjado(
        conteudo, metricas.get("trechos_tarjados", []), nao_tarjaveis if cobrir_paginas_nao_tarjaveis else None
    )
    nome_base = os.path.splitext(os.path.basename(nome_arquivo))[0]
    nome_saida = quote(f"{nome_base}_tarjado.pdf")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{nome_saida}",
            "X-Paginas-Nao-Tarjadas": "" if cobrir_paginas_nao_tarjaveis else ",".join(map(str, paginas)),
        },
    )

# Rota de compatibilidade para clientes legados
@fastapi_app.post("/anonimizar")
async def handle_compatibility_request(req: AnonimizarRequest):
    return await anonimizar_endpoint(req)


@fastapi_app.get("/health")
async def health():
    """Estado dos motores, consultado pelo indicador de status da interface (503 se algum falhou)."""
    analyzer_ok = analyzer_engine is not None
    anonymizer_ok = anonymizer_engine is not None
    motores_ok = analyzer_ok and anonymizer_ok
    return JSONResponse(
        status_code=200 if motores_ok else 503,
        content={
            "status": "ok" if motores_ok else "erro",
            "analyzer_carregado": analyzer_ok,
            "anonymizer_carregado": anonymizer_ok,
            "em_andamento": _pedidos_em_andamento,
        },
    )

# ── fim REST API ──────────────────────────────────────────────────────────────

# Monta arquivos estáticos do frontend nativo
if os.path.exists("static"):
    fastapi_app.mount("/static", StaticFiles(directory="static"), name="static")

@fastapi_app.get("/")
async def root_page():
    if os.path.exists("static/index.html"):
        return FileResponse("static/index.html")
    return RedirectResponse(url="/ui/?__theme=light")

demo = criar_interface_gradio(
    logo_file_path=LOGO_FILE_PATH,
    estado_vazio_texto_anonimizado=ESTADO_VAZIO_TEXTO_ANONIMIZADO,
    estado_vazio_pdf_original=ESTADO_VAZIO_PDF_ORIGINAL,
    estado_vazio_pdf_anonimizado=ESTADO_VAZIO_PDF_ANONIMIZADO,
    resumo_vazio_texto=RESUMO_VAZIO_TEXTO,
    resumo_vazio_pdf=RESUMO_VAZIO_PDF,
    dataframe_entidades_vazio_fn=dataframe_entidades_vazio,
    atualizar_estado_botao_texto_fn=atualizar_estado_botao_texto,
    atualizar_estado_botao_pdf_fn=atualizar_estado_botao_pdf,
    desativar_botao_fn=desativar_botao,
    processar_texto_area_fn=processar_texto_area,
    limpar_texto_area_fn=limpar_texto_area,
    processar_arquivo_pdf_fn=processar_arquivo_pdf,
)

# Monta a UI Gradio em /ui e /gradio para compatibilidade retroativa
app = gr.mount_gradio_app(
    fastapi_app, 
    demo, 
    path="/ui",
)

if __name__ == "__main__":
    if analyzer_engine and anonymizer_engine:
        print("Motores de anonimização carregados com sucesso. Iniciando servidor (Gradio + REST API)...")
        uvicorn.run(app, host="0.0.0.0", port=7860)
    else:
        print("ERRO CRÍTICO: Não foi possível iniciar a aplicação pois os motores de anonimização falharam ao carregar.")
