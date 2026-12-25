# Anonimizador Sinergia: versão para o navegador

Porte para JavaScript do motor do Anonimizador Sinergia, que roda inteiro no navegador, sem servidor, sem IA e sem internet. O arquivo `anonimizador_portatil.html` traz tudo embutido e abre com clique duplo. A pasta `src/` tem o mesmo código separado, para leitura e revisão.

## Origem e licença

O motor segue o pipeline do Sinergia (commit 3165437, 22/08/2026), da autoria de Rodrigo Gonçalves de Souza, sob licença MIT. As listas (`sinergia_listas.js`) são as do original, sem alteração. Bibliotecas embutidas: pdf.js 3.11.174 (Apache 2.0), JSZip 3.10.1 (MIT ou GPLv3) e jsPDF 2.5.1 (MIT).

Conferência contra o Sinergia em Python, com Presidio e spaCy: os 15 casos de `tests/regression` deram o mesmo resultado. Em 400 textos sintéticos, 307 saíram iguais. Nos outros 93, a diferença vem do modelo do spaCy, que não foi trazido, e do reconhecedor genérico de telefone. Sem o spaCy, a versão web tarja a mais, nunca a menos.

## O que a versão web acrescenta

- **Ajustes para o processo penal** (opção ligada por padrão; desligada, o motor é o do Sinergia sem alteração). Inclui os papéis do processo penal (paciente, agravante, acusado, vítima, testemunha), a exigência de maiúscula no nome achado pelo contexto ("o réu foi condenado a pena" não vira nome) e a tarja do nome inteiro, com o sobrenome raro entre dois nomes da lista. Nome de autoridade citada pelo cargo e de autor de doutrina fica; empresa privada e CNPJ saem.
- **Mais prenomes e variações de grafia:** os 5 mil prenomes mais frequentes do IBGE, cerca de 400 nomes bíblicos e clássicos e as equivalências Y/I, PH/F, TH/T, W/V, K/C, letra dobrada e -US/-OS. Ficam de fora os prenomes que também são palavra comum (Paz, Graça, Data, Sete).
- **Verbo no início da frase não entra no nome** ("Declarou Epaminondas", "Segundo Matusalém").
- **Tela:** original e resultado lado a lado. Há a caixa "Faltou algum nome?", o botão "Tarjar o trecho selecionado" e a opção de retirar a tarja de qualquer item da lista do que foi tarjado.
- **PDF tarjado:** a página vira imagem, para que nada fique escondido sob a tarja, com uma camada de texto invisível só com o que ficou à mostra, para que o PDF continue pesquisável. Fotos e digitalizações também são cobertas, e a página só de imagem, sem OCR, sai toda tarjada.
- **Lote:** recebe quantos arquivos se quiser e grava, na pasta escolhida, as subpastas Texto e PDF tarjado, com uma planilha do que foi tarjado em cada arquivo.

## Limitação conhecida

O sobrenome raro que aparece sozinho em frase corrida ("A testemunha Kowalczyk depôs") ainda não é tarjado.

Ajustes de Rafael Costa.
