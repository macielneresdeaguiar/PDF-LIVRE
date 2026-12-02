# PDF para Markdown — guia de uso

O novo módulo converte o conteúdo textual de todas as páginas de um PDF em **um arquivo `.md` em UTF-8**. A conversão, o OCR, o editor e a prévia funcionam no navegador. O PDF e seu texto não são enviados a uma API ou servidor de conversão.

## Converter um arquivo

1. Abra **Markdown** no menu ou **PDF para Markdown** na tela inicial.
2. Clique em **Selecionar PDF**. Também pode soltar um PDF em qualquer lugar da página ou colar um arquivo PDF com **Ctrl+V**. A ferramenta abre um PDF por vez.
3. Confira o modo de leitura e as opções de formatação.
4. Clique em **Converter para Markdown** e acompanhe o progresso.
5. Revise o **Markdown editável** e a **Prévia formatada**. Suas alterações no editor atualizam a prévia.
6. Clique em **Copiar Markdown** ou **Baixar .md**. As duas ações usam o texto atual do editor, incluindo suas edições. O nome do arquivo original é mantido, trocando `.pdf` por `.md`.

O arquivo original não é alterado. Todas as páginas são processadas na ordem atual do PDF. Se precisar reorganizá-las, use Organizar, baixe o PDF organizado e abra esse arquivo no conversor.

## Escolher o modo de leitura

- **Automático:** extrai a camada de texto quando ela é legível. Páginas sem texto legível são renderizadas e passam por OCR local. Páginas em branco são ignoradas pelo OCR.
- **Somente texto selecionável:** mais rápido e geralmente mais fiel para PDFs digitais. Não reconhece palavras que existam somente em imagens; a ferramenta avisa se não encontrar texto.
- **Forçar OCR:** reconhece visualmente todas as páginas com conteúdo, mesmo que o PDF já possua texto. É útil para uma camada de texto ilegível ou incompleta. Pode corrigir alguns casos de extração ruim, mas também pode introduzir erros de reconhecimento: revise.

O OCR oferece **português e inglês**, juntos ou separadamente. Os modelos e o motor estão em `vendor/tesseract/`, incluídos no pacote; não há CDN nem chave de API. Documentos extensos, páginas com imagens grandes e celulares com poucos recursos podem demorar mais. Use **Cancelar conversão** para interromper; o último resultado concluído do mesmo documento é mantido.

O modo automático pode não reconhecer uma página que misture um pequeno texto selecionável com uma grande imagem de texto. Nesse caso, use **Forçar OCR**. Para imagens muito giradas ou de baixa qualidade, corrija a orientação antes e confira o resultado com cuidado.

## Títulos, listas, tabelas e colunas

A formatação é reconhecida por **regras de tamanho de fonte e posição do texto**, não por um modelo de IA externo:

- Títulos maiores podem virar `#`, `##` ou `###`.
- Linhas próximas do mesmo parágrafo são reunidas.
- Marcadores e listas numeradas podem virar listas Markdown.
- Tabelas simples com colunas alinhadas podem virar tabelas com `|`.
- A leitura em duas colunas pode seguir toda a esquerda e depois toda a direita.

Você pode desligar o reconhecimento de títulos, listas ou tabelas. Em **Ordem de leitura**, mantenha a detecção automática ou escolha explicitamente uma/duas colunas se a ordem não ficar correta.

**Identificar e separar as páginas** inclui comentários como `<!-- Página 1 -->` no código e `---` entre páginas. Os comentários não aparecem na prévia; a separação visual aparece. Desmarque a opção para gerar um texto contínuo sem essas marcações.

PDF não armazena necessariamente a estrutura semântica de um documento. Por isso, tabelas complexas, células mescladas, colunas irregulares, legendas, fontes incomuns, palavras hifenizadas e OCR podem exigir edição manual. A ferramenta não promete reproduzir exatamente o layout visual nem preservar negrito/itálico do original.

## O que não vira uma imagem Markdown

Fotos, gráficos, assinaturas e demais elementos visuais não são exportados como arquivos de imagem e não são anexados ao `.md`. Se houver palavras numa página em imagem, o OCR poderá reconhecer essas palavras. O resultado é textual, não uma cópia visual do PDF.

Links podem precisar de revisão ou edição; o conversor não garante extrair os destinos de todas as anotações clicáveis do PDF. O editor permite escrever links Markdown normalmente.

## Revisão, segurança e arquivos grandes

- A prévia não executa HTML, scripts ou links JavaScript.
- Imagens inseridas manualmente no Markdown aparecem como um aviso textual na prévia, sem carregar URLs externas automaticamente. O código escrito no editor continua no arquivo baixado.
- Links permitidos só abrem quando você clica neles; são abertos em outra aba, sem acesso à janela de origem.
- A prévia é limitada aos primeiros **180.000 caracteres** para evitar uma página muito pesada. O editor, a cópia e o download continuam com o conteúdo completo.
- Ao reconverter ou trocar o PDF depois de editar o texto, aparece uma confirmação para não descartar alterações acidentalmente.
- Se a cópia automática estiver bloqueada, o editor seleciona o texto para você usar **Ctrl+C**.
- PDFs corrompidos ou com senha de abertura podem não ser lidos. Use um arquivo válido, acessível e que você tenha autorização para processar.

## Publicar sem misturar versões antigas

Publique o conteúdo completo do ZIP, seguindo `COMO-PUBLICAR.md`. Os novos arquivos incluem:

```text
assets/pdf-to-markdown.js
vendor/markdown-it.min.js
vendor/markdown-it-LICENSE.txt
vendor/markdown-it-NOTICE.md
GUIA-MARKDOWN.md
```

Também é necessário substituir o `index.html` e o `assets/tools.css` atualizados. As outras pastas e dependências continuam necessárias.

Depois do deploy, recarregue com **Ctrl+Shift+R**. No rodapé deve aparecer **Versão com PDF → Markdown**; no menu deve aparecer **Markdown**. Os arquivos próprios têm um identificador de versão nas URLs para reduzir a mistura de estilos/scripts em cache.

Não apague os dados do site para atualizar: isso pode remover sua biblioteca de assinaturas. O banco de assinaturas e as demais ferramentas permanecem com os mesmos nomes e funcionamento. A entrega do ZIP não publica automaticamente o site hospedado.
